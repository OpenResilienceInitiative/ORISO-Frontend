// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { LocaleProvider } from './LocaleProvider';
import { LocaleContext } from '../context/LocaleContext';

// `../../globalState` is a barrel that drags in the animated illustration,
// whose lottie player touches a canvas 2d context at module load.
vi.mock('lottie-react', () => ({ default: () => null }));

const mocks = vi.hoisted(() => ({
	init: vi.fn(),
	changeLanguage: vi.fn(),
	tenant: {
		settings: { activeLanguages: ['de'] }
	} as { settings: { activeLanguages: string[] } } | null,
	isLoadingTenant: false,
	configured: ['de']
}));

vi.mock('../../i18n', () => ({
	default: { language: 'de', changeLanguage: mocks.changeLanguage },
	init: mocks.init,
	FALLBACK_LNG: 'de'
}));

// The tenant the provider reads; the theming hook itself is inert here.
vi.mock('./TenantProvider', () => ({
	useTenant: () => mocks.tenant
}));
vi.mock('../../utils/useTenantTheming', () => ({
	default: () => mocks.isLoadingTenant
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({
		useTenantService: true,
		i18n: { supportedLngs: mocks.configured },
		translation: {}
	})
}));

const Probe = () => {
	const context = React.useContext(LocaleContext);
	return (
		<span data-testid="locales">{(context?.locales ?? []).join(',')}</span>
	);
};

const renderProvider = () =>
	render(
		<LocaleProvider>
			<Probe />
		</LocaleProvider>
	);

describe('LocaleProvider – tenant switch', () => {
	beforeEach(() => {
		cleanup();
		vi.clearAllMocks();
		localStorage.clear();
		mocks.tenant = { settings: { activeLanguages: ['de'] } };
		mocks.isLoadingTenant = false;
		mocks.configured = ['de'];
		// i18next reports the supported languages it settled on, deduplicated
		// and without the informal variants the picker never offers.
		mocks.init.mockImplementation(async (options: any) => [
			...new Set(
				((options.supportedLngs ?? ['de']) as string[]).filter(
					(lng) => !lng.includes('@informal')
				)
			)
		]);
	});

	// Signing in switches the tenant inside this provider. A counsellor whose
	// Träger offers Russian must get Russian — the language list was built on
	// the login screen, for the subdomain tenant.
	it('rebuilds the language list when the tenant changes', async () => {
		const view = renderProvider();

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de')
		);

		mocks.tenant = { settings: { activeLanguages: ['de', 'ru'] } };
		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de,ru')
		);
	});

	// #1257: the app's own six languages were appended whenever German was
	// active, so a Träger's restriction had no effect.
	it('offers only the languages of the tenant', async () => {
		mocks.configured = ['en', 'de', 'fr', 'ru', 'ti', 'tr'];
		mocks.tenant = { settings: { activeLanguages: ['de', 'en', 'ru'] } };
		renderProvider();

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de,en,ru')
		);
	});

	it('keeps a language Weblate adds away from a tenant without it', async () => {
		mocks.init.mockResolvedValue(['fr', 'en', 'ru']);
		mocks.tenant = { settings: { activeLanguages: ['en', 'ru'] } };
		renderProvider();

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('en,ru')
		);
		// German stays available to i18next for missing keys.
		expect(mocks.init.mock.lastCall![0].supportedLngs).toContain('de');
		// Without German the screen shows the tenant's first language.
		await waitFor(() =>
			expect(mocks.changeLanguage).toHaveBeenLastCalledWith('en')
		);
	});

	it('applies an empty list that follows no list at all', async () => {
		mocks.configured = ['de', 'en'];
		mocks.tenant = null;
		const view = renderProvider();
		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de,en')
		);

		mocks.tenant = { settings: { activeLanguages: [] } };
		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de')
		);
	});

	it('does not re-initialise while the tenant languages stay the same', async () => {
		const view = renderProvider();

		await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));

		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de')
		);
		expect(mocks.init).toHaveBeenCalledTimes(1);
	});

	// A tenant switch while an initialisation is pending: the superseded answer
	// describes the previous Träger and must not reach the provider, and the
	// shared i18n singleton must end up configured by the newer call.
	it('discards an initialisation that a tenant switch superseded', async () => {
		const pending: Array<{
			languages: string[];
			resolve: (value: string[]) => void;
		}> = [];
		mocks.init.mockImplementation(
			(options: any) =>
				new Promise<string[]>((resolve) => {
					pending.push({
						languages: options.supportedLngs ?? [],
						resolve
					});
				})
		);

		const view = renderProvider();
		await waitFor(() => expect(pending.length).toBe(1));

		mocks.tenant = { settings: { activeLanguages: ['de', 'ru'] } };
		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);

		// The superseded call answers with the previous Träger's languages.
		await act(async () => {
			pending[0].resolve(['de']);
		});
		expect(screen.queryByTestId('locales')?.textContent ?? '').not.toBe(
			'de'
		);

		// Only now does the newer initialisation reach the shared singleton.
		await waitFor(() => expect(pending.length).toBe(2));
		await act(async () => {
			pending[1].resolve(['de', 'ru']);
		});

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de,ru')
		);
		expect(mocks.init).toHaveBeenCalledTimes(2);
	});

	// A rejected initialisation used to leave the previous Träger's language
	// list standing — and the rejection itself unhandled.
	it('falls back to the configured languages when an initialisation fails', async () => {
		const view = renderProvider();
		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de')
		);

		mocks.tenant = { settings: { activeLanguages: ['de', 'ru'] } };
		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);
		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de,ru')
		);

		// Now a third Träger, whose initialisation fails.
		mocks.init.mockRejectedValueOnce(new Error('i18n backend unavailable'));
		mocks.tenant = { settings: { activeLanguages: ['de', 'ru', 'en'] } };
		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);

		await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(3));
		// The previous Träger's list must not survive: fall back to what the
		// app itself is configured for.
		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de')
		);
	});

	// `initialized` used to survive a tenant switch: the effect bails out
	// early while the new tenant is loading, so a counsellor kept seeing the
	// previous Träger's language list for the duration of the switch.
	it('withholds the previous language list while a tenant switch is loading', async () => {
		const view = renderProvider();
		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de')
		);

		mocks.isLoadingTenant = true;
		mocks.tenant = null;
		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);

		// Consumers survive the switch without receiving stale languages.
		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('')
		);

		mocks.isLoadingTenant = false;
		mocks.tenant = { settings: { activeLanguages: ['de', 'ru'] } };
		view.rerender(
			<LocaleProvider>
				<Probe />
			</LocaleProvider>
		);

		await waitFor(() =>
			expect(screen.getByTestId('locales').textContent).toBe('de,ru')
		);
	});
});
