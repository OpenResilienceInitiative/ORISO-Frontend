// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import {
	persistRegistrationHandoverStill,
	removeRegistrationHandoverStill,
	REGISTRATION_STILL_ID,
	REGISTRATION_STILL_STORAGE_KEY
} from './registrationHandoverStill';

/* #3017: between the two "Almost there." screens the page load showed an
   empty page for seconds. The registration hands a still of its waiting room
   to the next page, which paints it before any script runs. */
const appHtml = readFileSync(
	resolve(__dirname, '../../../pages/app.html'),
	'utf8'
);
const paintStill = [...appHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)]
	.map(([, script]) => script)
	.find((script) => script.includes('oriso.registrationStill'));

const runAppHtmlScript = () => {
	const script = document.createElement('script');
	script.textContent = paintStill ?? '';
	document.body.append(script);
	script.remove();
};

const registrationPage = () => {
	document.body.setAttribute('data-oriso-login-dark', '');
	document.body.style.setProperty('--m3-background', '#111');
	document.documentElement.style.setProperty('--m3-primary', '#a5000a');
	document.body.innerHTML = `
		<style>
			*,:after,:before { box-sizing: inherit; }
			.room { color: red; }
			.unused { color: blue; }
			[data-cy=registration-handover] h1 { margin: 0; }
			[data-cy-progress] h1 { padding: 0; }
			body[data-oriso-login-dark] .room h1::before { content: ''; }
			@media (min-width: 1px) { .room { margin: 0; } .unused { margin: 0; } }
		</style>
		<div class="app__container">
			<div id="banner" class="banner"></div>
			<main class="app" id="appRoot">
				<section class="room" data-cy="registration-handover" data-cy-progress="29">
					<h1 id="headline">Almost there.</h1>
					<input value="typed secret" />
				</section>
			</main>
		</div>`;
};

/** What the next document has before its scripts run. */
const nextPage = () => {
	document.body.removeAttribute('data-oriso-login-dark');
	document.body.removeAttribute('style');
	document.documentElement.removeAttribute('style');
	document.body.innerHTML =
		'<div class="app__container"><main class="app" id="appRoot"></main></div>';
};

const still = () => document.getElementById(REGISTRATION_STILL_ID);
const stillCss = () =>
	document.getElementById(`${REGISTRATION_STILL_ID}Style`)?.textContent ?? '';

afterEach(() => {
	removeRegistrationHandoverStill();
	sessionStorage.clear();
	nextPage();
});

it('paints the waiting room on the next page until the app takes over', () => {
	registrationPage();
	persistRegistrationHandoverStill();
	// Nothing typed into a field ends up in storage.
	expect(
		sessionStorage.getItem(REGISTRATION_STILL_STORAGE_KEY)
	).not.toContain('typed secret');
	nextPage();
	runAppHtmlScript();

	expect(still()?.textContent).toContain('Almost there.');
	expect(still()?.getAttribute('aria-hidden')).toBe('true');
	expect(still()?.hasAttribute('inert')).toBe(true);
	// The app's own elements keep their ids and test hooks to themselves.
	expect(still()?.querySelector('[id], [data-cy]')).toBeNull();
	// It stands in for the dark registration page's body.
	expect(still()?.hasAttribute('data-oriso-login-dark')).toBe(true);
	expect(still()?.style.getPropertyValue('--m3-background')).toBe('#111');
	expect(still()?.style.getPropertyValue('--m3-primary')).toBe('#a5000a');
	expect(stillCss()).toContain('.room');
	// The base rule as the build writes it: bare pseudo-elements.
	expect(stillCss()).toMatch(
		/\*, ?::?after, ?::?before ?\{ ?box-sizing: inherit/
	);
	// Animations the page already played do not start over.
	expect(stillCss()).toContain(
		`#${REGISTRATION_STILL_ID} *,#${REGISTRATION_STILL_ID} ::before,#${REGISTRATION_STILL_ID} ::after{animation-delay:-60s!important}`
	);
	expect(stillCss()).toContain(
		`#${REGISTRATION_STILL_ID}[data-oriso-login-dark] .room h1::before`
	);
	// CSS that selects by a test hook still finds it, under the still's name.
	expect(stillCss()).toMatch(
		/\[data-still-cy="?registration-handover"?\] h1/
	);
	expect(
		still()?.querySelector('[data-still-cy="registration-handover"] h1')
	).not.toBeNull();
	// Other hooks keep their name, and so do the rules that select by them.
	expect(stillCss()).toContain('[data-cy-progress] h1');
	expect(stillCss()).toMatch(/@media[^{]*\{\.room/);
	expect(stillCss()).not.toContain('.unused');
	// One load only: a reload does not bring it back.
	expect(sessionStorage.getItem(REGISTRATION_STILL_STORAGE_KEY)).toBeNull();

	removeRegistrationHandoverStill();
	expect(still()).toBeNull();
	expect(stillCss()).toBe('');
});

it('paints nothing from a still older than a page load', () => {
	registrationPage();
	persistRegistrationHandoverStill();
	const stored = JSON.parse(
		sessionStorage.getItem(REGISTRATION_STILL_STORAGE_KEY) ?? '{}'
	);
	sessionStorage.setItem(
		REGISTRATION_STILL_STORAGE_KEY,
		JSON.stringify({ ...stored, at: Date.now() - 60_000 })
	);
	nextPage();
	runAppHtmlScript();

	expect(still()).toBeNull();
});

it("lets the app's waiting room skip the entrance the still already showed", () => {
	registrationPage();
	persistRegistrationHandoverStill();
	nextPage();
	runAppHtmlScript();
	const animation = (endTime: number) => ({
		effect: { getComputedTiming: () => ({ endTime }) },
		finish: vi.fn()
	});
	const entrance = animation(240);
	const spinner = animation(Infinity);
	const page = document.querySelector('.app__container') as Element;
	page.getAnimations = () => [entrance, spinner] as unknown as Animation[];

	removeRegistrationHandoverStill();

	expect(entrance.finish).toHaveBeenCalledTimes(1);
	expect(spinner.finish).not.toHaveBeenCalled();
	// Without a still there is nothing to skip.
	removeRegistrationHandoverStill();
	expect(entrance.finish).toHaveBeenCalledTimes(1);
});
