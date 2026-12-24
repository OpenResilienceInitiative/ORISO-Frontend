import assert from 'node:assert/strict';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const webpack = require('webpack');
const {
	budgetWarning,
	measureStart,
	packageOf,
	reportBundle
} = require('./bundleReport.js');

const filler = (name, length) =>
	`module.exports = ${JSON.stringify(name + 'x'.repeat(length))};`;

/** Builds a tiny app shaped like ours: entry → import('./startApp') → lazy call. */
async function withBuild(check, entry = "import('./startApp');") {
	const root = mkdtempSync(path.join(os.tmpdir(), 'bundle-report-'));
	const write = (file, content) => {
		mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		writeFileSync(path.join(root, file), content);
	};
	write('src/initApp.js', entry);
	write('src/initError.js', 'console.log("error page");');
	write(
		'src/startApp.js',
		"import big from '@scope/big'; import './components/login/form/Form'; console.log(big); import('./components/call/Call');"
	);
	write('src/components/login/form/Form.js', 'console.log("form");');
	write('src/components/call/Call.js', filler('call', 50_000));
	write('node_modules/@scope/big/index.js', filler('big', 20_000));

	const compiler = webpack({
		mode: 'production',
		context: root,
		devtool: false,
		entry: { app: './src/initApp.js', error: './src/initError.js' },
		output: {
			path: path.join(root, 'build'),
			chunkFilename: '[id].chunk.js'
		}
	});
	try {
		const stats = await new Promise((resolve, reject) =>
			compiler.run((error, result) =>
				error ? reject(error) : resolve(result)
			)
		);
		assert.equal(stats.hasErrors(), false, stats.toString());
		await check(stats.compilation, root);
	} finally {
		await new Promise((resolve) => compiler.close(resolve));
		rmSync(root, { recursive: true, force: true });
	}
}

test('the start counts the entry and startApp, not what loads later', () =>
	withBuild((compilation, root) => {
		const start = measureStart(compilation, 'app', root);

		assert.equal(start.foundStart, true);
		assert.equal(start.files.length, 2);
		assert.ok(start.total > 20_000, 'the big package is part of the start');
		assert.ok(start.total < 50_000, 'the lazy call is not');
		const names = start.packages.map(({ name }) => name);
		assert.equal(names[0], '@scope/big');
		assert.ok(names.includes('src/components/login'));
		assert.ok(!names.includes('src/components/call'));
	}));

test('the report reaches the job summary and a big start only warns', () =>
	withBuild((compilation, root) => {
		const summary = path.join(root, 'summary.md');
		reportBundle(compilation, root, { GITHUB_STEP_SUMMARY: summary });
		const report = readFileSync(summary, 'utf8');
		assert.match(report, /JavaScript at the start: app/);
		assert.match(report, /JavaScript at the start: error/);
		assert.match(report, /`@scope\/big` \| 20 kB/);
	}));

test('the budget warns above the limit only', () => {
	assert.equal(budgetWarning({ foundStart: true, total: 100 }, 100), null);
	assert.match(
		budgetWarning({ foundStart: true, total: 2_000 }, 1_000),
		/2 kB of JavaScript; the budget is 1 kB/
	);
});

test('losing startApp is reported instead of passing as a small start', () =>
	withBuild((compilation, root) => {
		const start = measureStart(compilation, 'app', root);
		assert.match(budgetWarning(start), /no longer finds/);
	}, 'console.log("no app");'));

test('files are grouped by package or source folder', () => {
	const root = '/app';
	assert.equal(packageOf('/app/node_modules/lodash/a/b.js', root), 'lodash');
	assert.equal(
		packageOf('/app/node_modules/a/node_modules/@mui/material/x.js', root),
		'@mui/material'
	);
	assert.equal(
		packageOf('/app/src/components/call/deep/X.tsx', root),
		'src/components/call'
	);
	assert.equal(packageOf('/app/src/initApp.tsx', root), 'src');
});
