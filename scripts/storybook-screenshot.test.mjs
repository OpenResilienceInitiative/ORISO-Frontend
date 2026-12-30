// Run: npm run test:storybook-screenshot (node:test, outside vitest on purpose).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
	classifyStoryState,
	main,
	parseArgs,
	storyUrl
} from './storybook-screenshot.mjs';

const good = {
	bodyClasses: ['sb-show-main'],
	phase: 'finished',
	rootChildCount: 1
};

describe('classifyStoryState', () => {
	it('accepts a finished story with content', () => {
		assert.deepEqual(classifyStoryState(good), { ok: true });
	});

	it('accepts a dialog story that portals into <body>', () => {
		assert.deepEqual(
			classifyStoryState({
				...good,
				rootChildCount: 0,
				portalDialogCount: 1
			}),
			{ ok: true }
		);
	});

	it('rejects the error page and returns its text', () => {
		const r = classifyStoryState({
			...good,
			bodyClasses: ['sb-show-errordisplay'],
			errorMessage:
				"The requested module '/src/components/calendar/CalendarPhoneSearch.ts' does not provide an export named 'CalendarPhoneSearch'"
		});
		assert.equal(r.ok, false);
		assert.match(
			r.reason,
			/does not provide an export named 'CalendarPhoneSearch'/
		);
	});

	it('rejects "No Preview", an empty root, a failed play function and a story still loading', () => {
		for (const state of [
			{ ...good, bodyClasses: ['sb-show-nopreview'] },
			{ ...good, rootChildCount: 0 },
			{ ...good, phase: 'errored', errorMessage: 'expect(...) failed' },
			{ ...good, phase: 'playing' },
			{ bodyClasses: ['sb-show-preparing-story'], rootChildCount: 0 },
			{ bodyClasses: [], phase: 'finished', rootChildCount: 1 }
		])
			assert.equal(
				classifyStoryState(state).ok,
				false,
				JSON.stringify(state)
			);
	});
});

describe('arguments', () => {
	it('parses viewport presets, sizes and globals', () => {
		const o = parseArgs([
			'a--b',
			'out.png',
			'--viewport',
			'phone',
			'--globals',
			'scheme:dark'
		]);
		assert.deepEqual(o.size, { width: 390, height: 844 });
		assert.equal(
			parseArgs(['a', 'b', '--viewport', '500x600']).size.width,
			500
		);
		assert.throws(() => parseArgs(['a']), /Usage/);
		assert.throws(
			() => parseArgs(['a', 'b', '--viewport', 'huge']),
			/Bad --viewport/
		);
	});

	it('emulates a touch phone only when asked', () => {
		assert.equal(parseArgs(['a', 'b']).touch, false);
		assert.equal(parseArgs(['a', 'b', '--touch']).touch, true);
	});

	it('builds the iframe URL with literal globals', () => {
		assert.equal(
			storyUrl({
				base: 'http://localhost:6006',
				storyId: 'x--y',
				globals: 'scheme:dark;textSize:large'
			}),
			'http://localhost:6006/iframe.html?id=x--y&viewMode=story&globals=scheme:dark;textSize:large'
		);
	});
});

// End to end against a fake Storybook iframe: one story renders, one shows the
// error page exactly like Storybook does. Skipped when no browser is installed.
const page = (
	bodyClass,
	root,
	message = ''
) => `<!doctype html><html><body class="${bodyClass}">
<div id="storybook-root">${root}</div>
<div class="sb-errordisplay"><h1 id="error-message">${message}</h1><code id="error-stack"></code></div>
<script>window.__STORYBOOK_PREVIEW__ = { currentRender: { phase: ${bodyClass === 'sb-show-main' ? "'finished'" : "'errored'"} } };</script>
</body></html>`;

const canLaunch = await (async () => {
	try {
		const { chromium } = await import('playwright');
		const b = await chromium
			.launch()
			.catch(() => chromium.launch({ channel: 'chrome' }));
		await b.close();
		return true;
	} catch {
		return false;
	}
})();

describe('end to end', { skip: !canLaunch && 'no Chromium available' }, () => {
	const serve = async () => {
		const server = http.createServer((req, res) => {
			const id = new URL(req.url, 'http://x').searchParams.get('id');
			res.setHeader('content-type', 'text/html');
			res.end(
				id === 'good--story'
					? page('sb-show-main', '<p>Hello</p>')
					: page(
							'sb-show-errordisplay',
							'',
							"The requested module '/src/X.ts' does not provide an export named 'X'"
						)
			);
		});
		await new Promise((r) => server.listen(0, '127.0.0.1', r));
		return { server, base: `http://127.0.0.1:${server.address().port}` };
	};

	it('writes a PNG for a good story and refuses the error page', async () => {
		const { server, base } = await serve();
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-shot-'));
		const errors = [];
		const origError = console.error;
		console.error = (...a) => errors.push(a.join(' '));
		try {
			const ok = path.join(dir, 'ok.png');
			assert.equal(
				await main([
					'good--story',
					ok,
					'--base',
					base,
					'--retry',
					'0',
					'--scale',
					'1'
				]),
				0
			);
			assert.ok(fs.statSync(ok).size > 0);

			const bad = path.join(dir, 'bad.png');
			assert.equal(
				await main([
					'broken--story',
					bad,
					'--base',
					base,
					'--retry',
					'1',
					'--scale',
					'1'
				]),
				1
			);
			assert.equal(fs.existsSync(bad), false);
			assert.match(
				errors.join('\n'),
				/NO SCREENSHOT.*\n?.*does not provide an export named 'X'/s
			);
			assert.match(errors.join('\n'), /Retry 1\/1/);
		} finally {
			console.error = origError;
			server.close();
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});
