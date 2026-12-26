'use strict';

/**
 * How much JavaScript a page has to parse before it shows anything (#2779).
 *
 * `src/initApp` is a small entry that loads the real app with
 * `import('./startApp')`, so the start of the login page is the entry plus that
 * chunk group. The budget only warns; it never fails a build.
 */

const fs = require('fs');
const path = require('path');

const START_REQUEST = './startApp';

// Minified bytes. Lower it after each step of #2779; the goal is 1 MB.
const LOGIN_START_BUDGET = 8_600_000;

const TOP_PACKAGES = 15;

const isStartScript = (file) => /\.m?js$/.test(file);

/** `node_modules/@mui/material/x.js` → `@mui/material`; `src/components/call/x` → `src/components/call`. */
function packageOf(resource, root) {
	const file = resource.replace(/\\/g, '/').replace(/[?#].*$/, '');
	const inModules = file.split('/node_modules/').pop();
	if (inModules !== file) {
		const [scope, name] = inModules.split('/');
		return scope.startsWith('@') ? `${scope}/${name}` : scope;
	}
	const parts = path.posix
		.relative(root.replace(/\\/g, '/'), file)
		.split('/')
		.slice(0, -1);
	return parts.slice(0, 3).join('/') || '(root)';
}

function chunksOfStart(entrypoint) {
	const startGroups = [...entrypoint.childrenIterable].filter((group) =>
		group.origins.some(({ request }) => request === START_REQUEST)
	);
	return {
		foundStart: startGroups.length > 0,
		chunks: new Set(
			[entrypoint, ...startGroups].flatMap((group) => group.chunks)
		)
	};
}

/** Minified size per file and source size per package of one entry's start. */
function measureStart(compilation, entryName, root) {
	const { chunks, foundStart } = chunksOfStart(
		compilation.entrypoints.get(entryName)
	);
	const modules = new Set();
	const files = new Set();
	for (const chunk of chunks) {
		for (const file of chunk.files) {
			if (isStartScript(file)) files.add(file);
		}
		for (const module of compilation.chunkGraph.getChunkModulesIterable(
			chunk
		)) {
			// A concatenated module hides the files it was built from.
			for (const part of module.modules ?? [module]) modules.add(part);
		}
	}

	const packages = new Map();
	for (const module of modules) {
		const resource = module.nameForCondition?.();
		if (!resource || !module.getSourceTypes().has('javascript')) continue;
		const name = packageOf(resource, root);
		packages.set(
			name,
			(packages.get(name) ?? 0) + module.size('javascript')
		);
	}

	const bySize = (a, b) => b.size - a.size;
	const fileSizes = [...files]
		.map((name) => ({
			name,
			size: compilation.getAsset(name).source.size()
		}))
		.sort(bySize);
	return {
		entryName,
		foundStart,
		files: fileSizes,
		packages: [...packages]
			.map(([name, size]) => ({ name, size }))
			.sort(bySize),
		total: fileSizes.reduce((sum, { size }) => sum + size, 0)
	};
}

const kilobytes = (bytes) => `${(bytes / 1000).toFixed(0)} kB`;

const table = (heading, rows) => [
	`| ${heading} | Size |`,
	'|---|---:|',
	...rows.map(({ name, size }) => `| \`${name}\` | ${kilobytes(size)} |`)
];

/** One sentence when the login start needs attention, otherwise null. */
function budgetWarning({ foundStart, total }, budget = LOGIN_START_BUDGET) {
	if (!foundStart) {
		return `The size report no longer finds import('${START_REQUEST}') in the app entry, so the login start is not measured. Update scripts/bundleReport.js.`;
	}
	if (total <= budget) return null;
	return `The login page now starts with ${kilobytes(total)} of JavaScript; the budget is ${kilobytes(budget)}. Load the new code later, or raise the budget in scripts/bundleReport.js on purpose.`;
}

function renderReport(measurements, budget = LOGIN_START_BUDGET) {
	return measurements
		.flatMap((start) => [
			`### JavaScript at the start: ${start.entryName}`,
			'',
			start.entryName === 'app'
				? `${kilobytes(start.total)} minified, budget ${kilobytes(budget)}`
				: `${kilobytes(start.total)} minified`,
			'',
			...table('File (minified)', start.files),
			'',
			...table(
				'Biggest parts (source size, before minifying)',
				start.packages.slice(0, TOP_PACKAGES)
			),
			''
		])
		.join('\n');
}

/** Prints the report; on GitHub also as job summary and warning. */
function reportBundle(compilation, root, env = process.env) {
	const measurements = [...compilation.entrypoints.keys()].map((name) =>
		measureStart(compilation, name, root)
	);
	const report = renderReport(measurements);
	const warning = budgetWarning(
		measurements.find(({ entryName }) => entryName === 'app')
	);

	console.log(report);
	if (warning) {
		console.log(env.GITHUB_ACTIONS ? `::warning::${warning}` : warning);
	}
	if (env.GITHUB_STEP_SUMMARY) {
		fs.appendFileSync(
			env.GITHUB_STEP_SUMMARY,
			`${report}\n${warning ?? ''}\n`
		);
	}
}

module.exports = { budgetWarning, measureStart, packageOf, reportBundle };
