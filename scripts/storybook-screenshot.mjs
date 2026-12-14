#!/usr/bin/env node
// The one way to screenshot a Storybook story for evidence (PRs, issues, chat).
//
// It refuses to write a file when Storybook shows its error page, the
// "no preview" page or an empty root, or when the story's play function fails,
// and exits non-zero with the error text. That stops the red
// "The requested module … does not provide an export named …" page from ending
// up in front of reviewers. Typical causes: a screenshot taken while Vite HMR
// serves a half-edited module, a Foo.ts next to Foo.tsx (Vite resolves .ts
// first; see scripts/ts-tsx-pair-guard.node-test.mjs), or a missing provider.
//
// Usage:
//   node scripts/storybook-screenshot.mjs <story-id> <out.png> [options]
//     --viewport phone|tablet|desktop|<W>x<H>   default desktop (1280x800)
//     --globals scheme:dark;textSize:large       Storybook globals
//     --base http://localhost:6006               Storybook URL (also STORYBOOK_URL)
//     --retry N                                  reload up to N times on failure (HMR), default 2
//     --full-page                                capture the whole page
//     --scale 2                                  deviceScaleFactor, default 2
//     --touch                                    emulate a touch phone, so
//                                                `(pointer: coarse)` styles apply
//
// Story ids are the `?path=/story/<id>` part of a Storybook URL.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VIEWPORTS = {
	phone: { width: 390, height: 844 },
	tablet: { width: 768, height: 1024 },
	desktop: { width: 1280, height: 800 }
};

const TERMINAL_PHASES = new Set([
	'finished',
	'completed',
	'errored',
	'aborted'
]);

/**
 * Decide from a snapshot of the preview iframe whether it shows a usable story.
 * Pure, so it is unit-tested without a browser.
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function classifyStoryState({
	bodyClasses = [],
	phase,
	rootChildCount = 0,
	portalDialogCount = 0,
	errorMessage = '',
	errorStack = '',
	pageErrors = []
}) {
	const detail = [errorMessage, errorStack]
		.map((s) => s.trim())
		.filter(Boolean)
		.join('\n');
	if (bodyClasses.includes('sb-show-errordisplay'))
		return {
			ok: false,
			reason: `Storybook error page:\n${detail || pageErrors.join('\n') || '(no message)'}`
		};
	if (bodyClasses.includes('sb-show-nopreview'))
		return {
			ok: false,
			reason: 'Storybook shows "No Preview" — unknown story id or no stories loaded.'
		};
	if (phase === 'errored' || phase === 'aborted')
		return {
			ok: false,
			reason: `Story render ${phase}${detail ? `:\n${detail}` : ''}`
		};
	if (bodyClasses.some((c) => c.startsWith('sb-show-preparing')))
		return { ok: false, reason: 'Story is still loading.' };
	if (phase && !TERMINAL_PHASES.has(phase))
		return {
			ok: false,
			reason: `Story not finished yet (phase "${phase}").`
		};
	if (!bodyClasses.includes('sb-show-main'))
		return {
			ok: false,
			reason: 'Storybook did not show the story canvas.'
		};
	// A dialog story (MUI `Dialog`) portals into <body> and leaves the root
	// empty: an open dialog is content too.
	if (rootChildCount === 0 && portalDialogCount === 0)
		return {
			ok: false,
			reason: '#storybook-root is empty — the story rendered nothing.'
		};
	return { ok: true };
}

export function parseArgs(argv) {
	const opts = {
		base: process.env.STORYBOOK_URL || 'http://localhost:6006',
		viewport: 'desktop',
		globals: '',
		retry: 2,
		fullPage: false,
		touch: false,
		scale: 2,
		timeout: 30000
	};
	const positional = [];
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const next = () => {
			if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
			return argv[++i];
		};
		if (a === '--viewport') opts.viewport = next();
		else if (a === '--globals') opts.globals = next();
		else if (a === '--base') opts.base = next();
		else if (a === '--retry') opts.retry = Number(next());
		else if (a === '--scale') opts.scale = Number(next());
		else if (a === '--timeout') opts.timeout = Number(next());
		else if (a === '--full-page') opts.fullPage = true;
		else if (a === '--touch') opts.touch = true;
		else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
		else positional.push(a);
	}
	if (positional.length !== 2)
		throw new Error(
			'Usage: storybook-screenshot.mjs <story-id> <out.png> [options]'
		);
	[opts.storyId, opts.out] = positional;
	opts.size = resolveViewport(opts.viewport);
	return opts;
}

export function resolveViewport(v) {
	if (VIEWPORTS[v]) return VIEWPORTS[v];
	const m = /^(\d+)x(\d+)$/.exec(v);
	if (!m)
		throw new Error(
			`Bad --viewport "${v}" (phone, tablet, desktop or WxH)`
		);
	return { width: Number(m[1]), height: Number(m[2]) };
}

export function storyUrl({ base, storyId, globals }) {
	const url = new URL('iframe.html', base.endsWith('/') ? base : `${base}/`);
	url.searchParams.set('id', storyId);
	url.searchParams.set('viewMode', 'story');
	if (globals) url.searchParams.set('globals', globals);
	// Storybook expects literal ':' and ';' in globals.
	return url.toString().replace(/%3A/gi, ':').replace(/%3B/gi, ';');
}

async function launchBrowser() {
	const { chromium } = await import('playwright');
	try {
		return await chromium.launch();
	} catch (bundledError) {
		try {
			return await chromium.launch({ channel: 'chrome' });
		} catch {
			throw bundledError;
		}
	}
}

const snapshot = (page, pageErrors) =>
	page.evaluate((errors) => {
		const text = (id) => document.getElementById(id)?.textContent ?? '';
		return {
			bodyClasses: [...document.body.classList],
			phase: window.__STORYBOOK_PREVIEW__?.currentRender?.phase,
			rootChildCount:
				document.getElementById('storybook-root')?.childElementCount ??
				0,
			portalDialogCount: document.querySelectorAll(
				'body > .MuiDialog-root [role="dialog"]'
			).length,
			errorMessage: text('error-message'),
			errorStack: text('error-stack'),
			pageErrors: errors
		};
	}, pageErrors);

async function attempt(page, opts) {
	const pageErrors = [];
	const onError = (e) =>
		pageErrors.push(String(e?.message ?? e).split('\n')[0]);
	page.on('pageerror', onError);
	try {
		await page.goto(storyUrl(opts), {
			waitUntil: 'load',
			timeout: opts.timeout
		});
		// Wait until Storybook settles: error/no-preview page, or the render
		// (including the play function) reaches a terminal phase.
		await page
			.waitForFunction(
				(terminal) => {
					const cl = document.body.classList;
					if (
						cl.contains('sb-show-errordisplay') ||
						cl.contains('sb-show-nopreview')
					)
						return true;
					const phase =
						window.__STORYBOOK_PREVIEW__?.currentRender?.phase;
					return (
						cl.contains('sb-show-main') && terminal.includes(phase)
					);
				},
				[...TERMINAL_PHASES],
				{ timeout: opts.timeout }
			)
			.catch(() => {});
		await page.evaluate(() => document.fonts?.ready);
		await page.waitForTimeout(300);
		let state = classifyStoryState(await snapshot(page, pageErrors));
		if (!state.ok) return state;
		const png = await page.screenshot({ fullPage: opts.fullPage });
		// Check again: HMR may have swapped the module while we were shooting.
		state = classifyStoryState(await snapshot(page, pageErrors));
		return state.ok ? { ok: true, png } : state;
	} finally {
		page.off('pageerror', onError);
	}
}

export async function main(argv = process.argv.slice(2)) {
	let opts;
	try {
		opts = parseArgs(argv);
	} catch (e) {
		console.error(e.message);
		return 2;
	}
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage({
			viewport: opts.size,
			deviceScaleFactor: opts.scale,
			...(opts.touch ? { hasTouch: true, isMobile: true } : {})
		});
		let result;
		for (let i = 0; i <= opts.retry; i++) {
			if (i > 0) {
				console.error(
					`Retry ${i}/${opts.retry} after: ${result.reason.replace(/\s+/g, ' ').slice(0, 160)}`
				);
				await page.waitForTimeout(1500);
			}
			result = await attempt(page, opts);
			if (result.ok) break;
		}
		if (!result.ok) {
			console.error(
				`NO SCREENSHOT for ${opts.storyId}: ${result.reason}`
			);
			return 1;
		}
		fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
		fs.writeFileSync(opts.out, result.png);
		console.log(
			`OK ${opts.storyId} → ${opts.out} (${opts.size.width}x${opts.size.height})`
		);
		return 0;
	} finally {
		await browser.close();
	}
}

if (
	process.argv[1] &&
	fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
	process.exitCode = await main();
}
