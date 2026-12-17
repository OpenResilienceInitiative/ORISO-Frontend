import { expect, Page, test } from '@playwright/test';
import settings from '../cypress/fixtures/service.settings.json';
import topics from '../cypress/fixtures/service.topics.json';

/**
 * Fold contract for the asker login screen on phones.
 *
 * Owner requirement: a new asker must see the registration entry — the
 * "New here?" line with the "to the consulting topics" link — without
 * scrolling, even with Chrome's browser chrome eating the viewport
 * (390x664). Registration is the primary path for a new asker; password
 * recovery is the exception and moves below it.
 *
 * Also covered: the login layout centered its content with
 * `justify-content: center`, and a flex container that centers overflowing
 * content clips the overflow at BOTH ends — the top part above the
 * scrollport is unreachable by scrolling. On short viewports the whole card
 * must stay reachable.
 *
 * Measured at rest (FE#2620): the card enters with `fadeIn`, a 20 px slide
 * over 0.5 s. `toBeVisible()` passes on the first frame of that slide, so a
 * box read right after it can sit up to 20 px too low — CI's fonts leave
 * under 1 px to the 664 px fold, and the read crossed it (664.09, locally
 * 665.59). Every measurement waits for the card's animations to finish.
 */

const FORGOT_PASSWORD = '.loginForm .button-as-link:not(.consulting-topics)';
const TOPICS_LINK = '.loginForm .consulting-topics';
const REGISTER_BLOCK = '.loginForm__register';
const CARD = '.loginForm';

// The first page the dev server sends after it started takes about as long
// as a test's whole wait in CI (9–12 s, later pages 2–3 s). Pay it once here
// instead of inside whichever test happens to run first.
const COLD_START_MS = 120_000;

// A failure on the first attempt left no trace before (trace only on retry).
test.use({ trace: 'retain-on-failure' });

// The login screen boots from the settings and topic services. Serve them from
// the shared synthetic fixtures so the fold contract runs without a reachable
// backend (CI runners cannot reach the dev cluster).
async function serveSyntheticShell(page: Page) {
	await page.addInitScript(() => {
		localStorage.setItem('localeChoice', 'de');
		localStorage.setItem('showDevTools', '0');
		const base = window.location.origin;
		Object.assign(window, {
			__ORISO_RUNTIME_CONFIG__: {
				REACT_APP_API_URL: base,
				REACT_APP_KEYCLOAK_ORIGIN: base,
				REACT_APP_KEYCLOAK_REALM: 'local',
				REACT_APP_MATRIX_HOMESERVER_URL: base,
				REACT_APP_ELEMENT_CALL_BASE_URL: base,
				REACT_APP_LIVEKIT_WS_URL: base.replace('http', 'ws')
			}
		});
	});
	// Taken from the configured base URL: before the first navigation
	// commits, page.url() is about:blank and has no usable origin.
	const appOrigin = new URL(
		test.info().project.use.baseURL || 'http://localhost:9001'
	).origin;
	await page.route('**/*', async (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== appOrigin) return route.abort();
		const path = url.pathname;
		if (path === '/service/topic/public')
			return route.fulfill({ json: topics });
		if (path === '/service/settings')
			return route.fulfill({ json: settings });
		if (path === '/service/consultingtypes/basic')
			return route.fulfill({ json: [] });
		if (path === '/p/api/settings' || path.startsWith('/service/'))
			return route.fulfill({ json: {} });
		return route.continue();
	});
}

/** Resolves once the card and everything in it stopped moving. */
async function cardAtRest(page: Page) {
	await page.locator(CARD).evaluate(async (card) => {
		await document.fonts.ready;
		await Promise.all(
			card
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined))
		);
	});
	// The regression guard: nothing may still move when we measure.
	const moving = await page
		.locator(CARD)
		.evaluate(
			(card) =>
				card
					.getAnimations({ subtree: true })
					.filter((animation) => animation.playState === 'running')
					.length
		);
	expect(moving, 'login card still animating while measured').toBe(0);
}

async function openLogin(page: Page) {
	await serveSyntheticShell(page);
	await page.goto('/login');
	await expect(page.locator('input[type="password"]')).toBeVisible();
	await expect(page.locator(REGISTER_BLOCK)).toBeVisible();
	await cardAtRest(page);
}

test.beforeAll(async ({ browser }) => {
	test.setTimeout(COLD_START_MS + 30_000);
	const page = await browser.newPage({
		baseURL: test.info().project.use.baseURL
	});
	try {
		await serveSyntheticShell(page);
		await page.goto('/login', { timeout: COLD_START_MS });
		await expect(page.locator('input[type="password"]')).toBeVisible({
			timeout: COLD_START_MS
		});
	} finally {
		await page.close();
	}
});

for (const viewport of [
	{ width: 390, height: 664 },
	{ width: 390, height: 844 }
]) {
	test(`registration entry is fully visible without scrolling at ${viewport.width}x${viewport.height}`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await openLogin(page);

		const topics = page.locator(TOPICS_LINK);
		const box = await topics.boundingBox();
		expect(box, 'consulting-topics link renders').toBeTruthy();
		// Fully inside the viewport without any scrolling.
		expect(box!.y).toBeGreaterThanOrEqual(0);
		expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);

		const register = await page.locator(REGISTER_BLOCK).boundingBox();
		expect(register!.y + register!.height).toBeLessThanOrEqual(
			viewport.height
		);
	});
}

test('password recovery sits below the registration entry, in DOM and on screen', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openLogin(page);

	const forgot = page.locator(FORGOT_PASSWORD);
	const topics = page.locator(TOPICS_LINK);
	await expect(forgot).toBeVisible();

	// Visual order: recovery below the registration entry.
	const forgotBox = await forgot.boundingBox();
	const topicsBox = await topics.boundingBox();
	expect(forgotBox!.y).toBeGreaterThan(topicsBox!.y + topicsBox!.height - 1);

	// DOM order matches the visual order, so tab order and screen-reader
	// sequence follow the screen (no CSS-order divergence).
	const domOrderMatches = await page.evaluate(
		([forgotSelector, topicsSelector]) => {
			const forgotEl = document.querySelector(forgotSelector);
			const topicsEl = document.querySelector(topicsSelector);
			if (!forgotEl || !topicsEl) return false;
			return Boolean(
				topicsEl.compareDocumentPosition(forgotEl) &
					Node.DOCUMENT_POSITION_FOLLOWING
			);
		},
		[FORGOT_PASSWORD, TOPICS_LINK] as const
	);
	expect(domOrderMatches).toBe(true);
});

test('the whole login card stays reachable by scrolling on very short viewports', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 500 });
	await openLogin(page);

	const scroll = async (top: number) =>
		page.evaluate((value) => {
			// The app scrolls inside .stageLayout, not the document.
			const scroller = document.querySelector('.stageLayout');
			if (scroller) scroller.scrollTop = value;
			window.scrollTo(0, value);
		}, top);

	// Scrolled to the very top, the top of the card must be inside the
	// viewport — not clipped above it where no scrollbar can reach.
	await scroll(0);
	const headline = await page.locator('.loginForm__headline').boundingBox();
	expect(headline!.y).toBeGreaterThanOrEqual(0);

	// Scrolled to the bottom, the registration entry must be reachable.
	await scroll(100000);
	const topics = await page.locator(TOPICS_LINK).boundingBox();
	expect(topics!.y + topics!.height).toBeLessThanOrEqual(500 + 1);
});

test('keyboard focus returns to the login teaser after reading the security panel', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openLogin(page);

	const teaser = page.locator('[data-cy="login-security-teaser"]');
	page.on('pageerror', (error) => console.error(error.name, error.message));
	await page.evaluate(() => {
		for (const type of ['focusin', 'focusout']) {
			document.addEventListener(type, (event) => {
				const target = event.target as HTMLElement;
				console.info(type, target.tagName, target.className);
			});
		}
	});
	page.on('console', (message) => {
		if (/^focus(in|out) /.test(message.text())) console.log(message.text());
	});
	await teaser.press('Enter');
	const panel = page.locator('[data-cy="login-security-explainer"]');
	await expect(panel.getByRole('link')).toBeFocused();
	// Returning before the outgoing transition finishes can mask lost focus.
	await expect(teaser).toBeHidden();
	await page.keyboard.press('Tab');
	await expect(page.locator('[data-cy="login-security-back"]')).toBeFocused();
	await page.keyboard.press('Space');
	await expect(teaser).toBeFocused();
	await expect(panel).toBeHidden();
});

test('mobile password reset accepts an address after whitespace without sending mail', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openLogin(page);
	await page.locator('.loginForm__passwordReset button').click();
	await expect(page).toHaveURL(/\/password-reset(\?|$)/);
	const address = page.locator('#username');
	const submit = page.locator(
		'.loginForm__actions button:not(.button-as-link)'
	);
	await address.fill('   ');
	await expect(submit).toBeDisabled();
	await address.fill('oriso-smoke@example.org');
	await expect(address).toHaveValue('oriso-smoke@example.org');
	await expect(submit).toBeEnabled();
});
