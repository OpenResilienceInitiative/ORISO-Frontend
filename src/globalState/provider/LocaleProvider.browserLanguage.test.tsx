// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	LocaleProvider,
	markLocaleChosen,
	STORAGE_KEY_LOCALE
} from './LocaleProvider';
import { LocaleContext } from '../context/LocaleContext';

// `../../globalState` is a barrel that drags in the animated illustration,
// whose lottie player touches a canvas 2d context at module load.
vi.mock('lottie-react', () => ({ default: () => null }));

const mocks = vi.hoisted(() => ({
	init: vi.fn(),
	changeLanguage: vi.fn(),
	// What i18next's navigator detection settled on for this browser.
	detected: 'de'
}));

vi.mock('../../i18n', () => ({
	default: {
		get language() {
			return mocks.detected;
		},
		changeLanguage: mocks.changeLanguage
	},
	init: mocks.init,
	FALLBACK_LNG: 'de'
}));
vi.mock('./TenantProvider', () => ({
	useTenant: () => ({ settings: { activeLanguages: ['de', 'en', 'ru'] } })
}));
vi.mock('../../utils/useTenantTheming', () => ({ default: () => false }));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({
		useTenantService: true,
		i18n: { supportedLngs: ['de'] },
		translation: {}
	})
}));

const Probe = () => {
	const context = React.useContext(LocaleContext);
	return <span data-testid="locale">{context?.locale ?? ''}</span>;
};

const load = async () => {
	render(
		<LocaleProvider>
			<Probe />
		</LocaleProvider>
	);
	await waitFor(() =>
		expect(screen.getByTestId('locale').textContent).not.toBe('')
	);
	return screen.getByTestId('locale').textContent;
};

const langCookie = () =>
	document.cookie
		.split('; ')
		.find((c) => c.startsWith('lang='))
		?.split('=')[1];

// #2654: a language that was once active in a browser must not override the
// browser language forever; only an explicit pick is remembered.
describe('LocaleProvider – browser language vs. remembered choice', () => {
	let browserLanguages: ReturnType<typeof vi.spyOn>;
	afterEach(() => browserLanguages.mockRestore());
	beforeEach(() => {
		browserLanguages = vi
			.spyOn(window.navigator, 'languages', 'get')
			.mockReturnValue(['de-DE']);
		cleanup();
		vi.clearAllMocks();
		localStorage.clear();
		sessionStorage.clear();
		document.cookie = 'lang=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT';
		mocks.detected = 'de';
		mocks.init.mockImplementation(async (options: any) => [
			...new Set(
				((options.supportedLngs ?? ['de']) as string[]).filter(
					(lng) => !lng.includes('@informal')
				)
			)
		]);
	});

	it('ignores a stale stored locale that was never picked explicitly', async () => {
		localStorage.setItem(STORAGE_KEY_LOCALE, 'ru');
		document.cookie = 'lang=ru;path=/';

		expect(await load()).toBe('de');
		await waitFor(() => expect(langCookie()).toBe('de'));
		expect(mocks.changeLanguage).not.toHaveBeenCalledWith('ru');
	});

	it('uses the first supported browser language on a fresh profile', async () => {
		browserLanguages.mockReturnValue(['en-US']);
		mocks.detected = 'en';

		expect(await load()).toBe('en');
		await waitFor(() => expect(langCookie()).toBe('en'));
	});

	// i18next prefers an exact code match anywhere in the list over a
	// language-only match, so for de-DE, en-US, ru it settles on "ru".
	it('takes the first browser language in order, not the first exact code match', async () => {
		browserLanguages.mockReturnValue(['de-DE', 'en-US', 'ru']);
		mocks.detected = 'ru';

		expect(await load()).toBe('de');
		await waitFor(() => expect(langCookie()).toBe('de'));
	});

	it('skips browser languages the tenant does not offer', async () => {
		browserLanguages.mockReturnValue(['fr-FR', 'en-GB', 'de']);

		expect(await load()).toBe('en');
	});

	it('does not persist anything on a plain load', async () => {
		await load();

		expect(localStorage.getItem(STORAGE_KEY_LOCALE)).toBeNull();
		expect(
			Object.keys(localStorage).filter((key) => /locale/i.test(key))
		).toEqual([]);
	});

	it('keeps an explicit pick across a reload', async () => {
		markLocaleChosen('en');
		// A reload starts a new tab session.
		sessionStorage.clear();

		expect(await load()).toBe('en');
		await waitFor(() => expect(langCookie()).toBe('en'));
	});

	it('ignores a remembered pick the tenant no longer offers', async () => {
		markLocaleChosen('tr');
		sessionStorage.clear();

		expect(await load()).toBe('de');
	});
});
