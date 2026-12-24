// Runs your local build inside the real Dev app: HTML and assets come from
// ./build, /config.js and every backend call stay on Dev. Nothing is deployed.
// Usage: node .claude/skills/verify/dev-overlay.mjs <path> <out.png> [options]
//   --live           skip the overlay: what Dev really serves (before picture, QA check)
//   --state <file>   sign in with a `test-access session open` state file
//   --expect <text>  fail unless this text is visible on the final page
//   --phone          phone viewport
// Exit code is not 0 for a stale build, a page that is not yours, page errors,
// server errors or a missing --expect text.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, devices } from 'playwright';

const ORIGIN = 'https://dev.oriso.org';
const BUILD_VARIABLE = 'REACT_APP_BUILD_COMMIT';
const ENTRY = 'beratung-hilfe.html';
const BASE = '/';
// Paths that are never taken from the local build.
const REMOTE = /^\/(service|auth|_matrix|_synapse|livekit|room|assets\/element|admin|config\.js|\.well-known|storybook-[a-z]+|signoz|sessions\/.+\/room)(\/|$)/;

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		live: { type: 'boolean' },
		phone: { type: 'boolean' },
		state: { type: 'string' },
		expect: { type: 'string' }
	}
});
const [route, shot] = positionals;
if (!route || !shot) throw new Error('Usage: dev-overlay.mjs <path> <out.png> [options]');
if (values.state !== undefined && !(existsSync(values.state) && statSync(values.state).size)) {
	throw new Error('--state file is missing or empty: open a new session (it expires after 15 minutes).');
}

const build = path.resolve('build');
const entry = path.join(build, ENTRY);
const files = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]
	);
if (!values.live) {
	const hint = `Run: ${BUILD_VARIABLE}=$(git rev-parse HEAD) npm run build`;
	if (!existsSync(entry)) throw new Error(`No build/${ENTRY}. ${hint}`);
	const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
	if (!files(build).some((f) => f.endsWith('.js') && readFileSync(f, 'utf8').includes(head))) {
		throw new Error(`build/ is not from commit ${head.slice(0, 7)}. ${hint}`);
	}
	const built = statSync(entry).mtimeMs;
	const newer = files(path.resolve('src')).find((f) => statSync(f).mtimeMs > built);
	if (newer) throw new Error(`build/ is older than ${path.relative('.', newer)}. ${hint}`);
}

// Claude cloud sessions ship Chromium here; elsewhere Playwright's own is used.
const preinstalled = '/opt/pw-browsers/chromium';
const browser = await chromium.launch({
	executablePath: existsSync(preinstalled) ? preinstalled : undefined,
	proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined
});
const context = await browser.newContext({
	...(values.phone ? devices['iPhone 13'] : { viewport: { width: 1440, height: 900 } }),
	storageState: values.state,
	serviceWorkers: 'block'
});
let served = 0;
const marker = '<script>window.__verifyOverlay = true;</script>';
if (!values.live) {
	await context.route(`${ORIGIN}/**`, (r) => {
		const { pathname } = new URL(r.request().url());
		const inside = pathname === BASE || pathname.startsWith(BASE.replace(/\/?$/, '/'));
		if (!inside || REMOTE.test(pathname)) return r.continue();
		const file = path.join(build, decodeURIComponent(pathname.slice(BASE.replace(/\/$/, '').length)));
		if (r.request().resourceType() === 'document') {
			served++;
			const body = readFileSync(entry, 'utf8').replace('<head>', `<head>${marker}`);
			return r.fulfill({ contentType: 'text/html; charset=utf-8', body });
		}
		if (file.startsWith(build + path.sep) && existsSync(file) && statSync(file).isFile()) {
			served++;
			return r.fulfill({ path: file });
		}
		return r.continue();
	});
}

// Invite, reset and signing links carry secrets in the path.
const redact = (url) => new URL(url, ORIGIN).pathname.replace(/[A-Za-z0-9._~-]{24,}/g, '<redacted>');
const page = await context.newPage();
const failures = [];
const notes = new Set();
page.on('pageerror', (e) => failures.push(`pageerror: ${e.message.slice(0, 200)}`));
page.on('console', (m) => m.type() === 'error' && notes.add(`console: ${m.text().slice(0, 160)}`));
page.on('response', (r) => {
	if (r.status() >= 500) failures.push(`${r.status()} ${redact(r.url())}`);
	else if (r.status() >= 400) notes.add(`${r.status()} ${redact(r.url())}`);
});
await page.goto(ORIGIN + route, { waitUntil: 'domcontentloaded' });
await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
// Entry animations run after the network is quiet.
await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 9000));
await page.screenshot({ path: shot });
if (!values.live && !(await page.evaluate(() => window.__verifyOverlay === true))) {
	failures.push('The pictured page was served by Dev, not by your build.');
}
if (values.expect && !(await page.getByText(values.expect).first().isVisible())) {
	failures.push(`Expected text is not visible: ${values.expect}`);
}
const commit = await page
	.locator('[data-build-commit]')
	.first()
	.getAttribute('data-build-commit', { timeout: 1000 })
	.catch(() => null);
console.log(
	JSON.stringify(
		{
			page: redact(page.url()),
			shot,
			signedIn: Boolean(values.state),
			fromLocalBuild: served,
			buildCommit: commit,
			failures,
			notes: [...notes].slice(0, 15)
		},
		null,
		2
	)
);
await browser.close();
if (failures.length) process.exit(1);
