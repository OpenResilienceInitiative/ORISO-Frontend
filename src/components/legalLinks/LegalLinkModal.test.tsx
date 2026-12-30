// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LegalLinkModal, getInternalPath } from './LegalLinkModal';
import { useLegalLinkContent } from './useLegalLinkContent';
import { useDepartmentLegal } from '../../api/useDepartmentLegal';
import { apiGetPlatformLegalNote } from '../../api/apiGetPlatformLegalNote';

vi.mock('../../api/apiGetPlatformLegalNote', () => ({
	apiGetPlatformLegalNote: vi.fn(() => Promise.resolve({}))
}));

vi.mock('./useLegalLinkContent', async () => ({
	...(await vi.importActual<typeof import('./useLegalLinkContent')>(
		'./useLegalLinkContent'
	)),
	useLegalLinkContent: vi.fn()
}));

vi.mock('../../api/useDepartmentLegal', () => ({
	useDepartmentLegal: vi.fn(() => ({
		data: null,
		loading: false,
		error: null
	}))
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, fallback?: string) =>
			key === 'legal.modal.missing.text' ? (fallback ?? key) : key,
		i18n: { language: 'de' }
	})
}));

const mockedContent = vi.mocked(useLegalLinkContent);

const renderModal = () =>
	render(
		<LegalLinkModal
			title="Datenschutz"
			rawLabel="privacy"
			url="https://traeger.example/datenschutz"
			onClose={() => undefined}
		/>
	);

describe('LegalLinkModal', () => {
	// Kein automatisches Aufräumen in dieser Suite-Konfiguration — sonst finden die
	// Abfragen die Knoten der vorherigen Darstellung mit.
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('shows the text the operator authored', () => {
		mockedContent.mockReturnValue({
			kind: 'privacy',
			content: '<p>Vom Träger gepflegter Datenschutztext.</p>'
		});

		renderModal();

		expect(
			screen.getByText('Vom Träger gepflegter Datenschutztext.')
		).toBeTruthy();
	});

	/**
	 * The regression this file exists for: the modal used to carry a hardcoded English
	 * consent agreement naming an operator that does not exist, shown to help-seekers in
	 * the session views whenever no legal text was configured. A legal text must never be
	 * invented by the client — it comes from the tenant's legal text objects (ADR-014,
	 * ADR-021) or it is absent, and then we say so.
	 */
	it('never invents a legal text when none is configured', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });

		const { container } = renderModal();
		const text = container.textContent ?? '';

		expect(text).not.toMatch(/CONSENT AGREEMENT/i);
		expect(text).not.toMatch(/Sunflower/i);
		expect(text).not.toMatch(/WeCare Remote/i);
		// Unsubstituted template markers must never reach a reader either.
		expect(text).not.toMatch(/\{\{[A-Z ]+\}\}/);
	});

	it('says that no text is configured and offers the configured address instead', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });

		renderModal();

		expect(screen.getByTestId('legal-missing')).toBeTruthy();
		const link = screen.getByRole('link');
		expect(link.getAttribute('href')).toBe(
			'https://traeger.example/datenschutz'
		);
		expect(link.getAttribute('rel')).toContain('noopener');
	});

	it('omits the address when the deployment configured none', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });

		render(
			<LegalLinkModal
				title="Datenschutz"
				rawLabel="privacy"
				url=""
				onClose={() => undefined}
			/>
		);

		expect(screen.getByTestId('legal-missing')).toBeTruthy();
		expect(screen.queryByRole('link')).toBeNull();
	});

	/**
	 * Platform scope: the login screen has no tenant yet, so the modal must
	 * ignore any carrier-authored text a tenant later configures and render the
	 * translated platform note instead — and nothing under it: no "open full
	 * text" link (Frank, 2026-12-01).
	 */
	it('renders only the platform note when scope is platform', async () => {
		mockedContent.mockReturnValue({
			kind: 'privacy',
			content: '<p>Vom Träger gepflegter Datenschutztext.</p>'
		});

		render(
			<LegalLinkModal
				title="Datenschutz"
				rawLabel="privacy"
				url="https://platform.example/datenschutz"
				scope="platform"
				onClose={() => undefined}
			/>
		);

		expect(await screen.findByTestId('legal-platform')).toBeTruthy();
		expect(screen.queryByTestId('legal-missing')).toBeNull();
		expect(
			screen.queryByText('Vom Träger gepflegter Datenschutztext.')
		).toBeNull();

		expect(
			screen.getByText('login.legal.platform.dataprotection')
		).toBeTruthy();

		expect(screen.queryByRole('link')).toBeNull();
	});

	const renderPlatform = () =>
		render(
			<LegalLinkModal
				title="Datenschutz"
				rawLabel="privacy"
				url="https://platform.example/datenschutz"
				scope="platform"
				onClose={() => undefined}
			/>
		);

	it('shows the note the operator maintains instead of the shipped default', async () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });
		vi.mocked(apiGetPlatformLegalNote).mockResolvedValueOnce({
			imprint: { de: 'Nur Impressum' },
			dataProtection: { de: 'Erster Absatz\n\nZweiter Absatz' }
		});

		renderPlatform();

		expect(await screen.findByText('Erster Absatz')).toBeTruthy();
		expect(screen.getByText('Zweiter Absatz')).toBeTruthy();
		expect(screen.queryByText('Nur Impressum')).toBeNull();
		expect(
			screen.queryByText('login.legal.platform.dataprotection')
		).toBeNull();
	});

	it.each([
		['nothing in this language', { dataProtection: { fr: 'Texte' } }],
		['a blank text', { dataProtection: { de: '  ' } }]
	])('keeps the shipped default for %s', async (_name, note) => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });
		vi.mocked(apiGetPlatformLegalNote).mockResolvedValueOnce(note);

		renderPlatform();

		expect(
			await screen.findByText('login.legal.platform.dataprotection')
		).toBeTruthy();
	});

	it('keeps the shipped default when the note cannot be loaded', async () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });
		vi.mocked(apiGetPlatformLegalNote).mockRejectedValueOnce(new Error());

		renderPlatform();

		expect(
			await screen.findByText('login.legal.platform.dataprotection')
		).toBeTruthy();
	});

	/**
	 * The complaint this dialog exists for: `/impressum` and `/datenschutz` are
	 * routes of THIS app, and the configured legal URL points at them by default.
	 * Opening them with `target="_blank"` boots the whole SPA a second time in a
	 * new tab — "something completely new gets loaded" — which is precisely what
	 * moving the text into a dialog was meant to stop. A same-origin target must
	 * therefore be a router navigation, not a new tab. The way out is offered
	 * where no text is configured.
	 */
	it('navigates in-app instead of opening a tab when the full text is a route of this app', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });

		render(
			<MemoryRouter>
				<LegalLinkModal
					title="Datenschutz"
					rawLabel="privacy"
					url={`${window.location.origin}/datenschutz`}
					onClose={() => undefined}
				/>
			</MemoryRouter>
		);

		const link = screen.getByRole('link');
		expect(link.getAttribute('href')).toBe('/datenschutz');
		expect(link.getAttribute('target')).toBeNull();
	});

	it('closes the dialog when the in-app navigation is taken', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });
		const onClose = vi.fn();

		render(
			<MemoryRouter>
				<LegalLinkModal
					title="Datenschutz"
					rawLabel="privacy"
					url={`${window.location.origin}/datenschutz`}
					onClose={onClose}
				/>
			</MemoryRouter>
		);

		fireEvent.click(screen.getByRole('link'));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('offers both the dismissing and the confirming action', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });

		renderModal();

		expect(screen.getByTestId('legal-modal-back')).toBeTruthy();
		expect(screen.getByTestId('legal-modal-confirm')).toBeTruthy();
	});
});

describe('getInternalPath', () => {
	it('keeps path, query and hash of a same-origin URL', () => {
		expect(
			getInternalPath(`${window.location.origin}/impressum?a=1#top`)
		).toBe('/impressum?a=1#top');
	});

	it('returns null for a different origin', () => {
		expect(getInternalPath('https://traeger.example/impressum')).toBeNull();
	});

	/**
	 * Same-origin is not enough. A deployment may point the legal URL at a
	 * same-origin document that is not a route — the router has none for it and
	 * would funnel the reader into the authenticated catch-all instead of the
	 * document.
	 */
	it('returns null for a same-origin path that is not a legal route', () => {
		expect(
			getInternalPath(`${window.location.origin}/documents/privacy.pdf`)
		).toBeNull();
		expect(
			getInternalPath(`${window.location.origin}/impressum/extra`)
		).toBeNull();
	});

	/**
	 * `routePathNames` records intent; the router records reality. The terms
	 * route is commented out in `startApp.tsx`, so `/nutzungsbedingungen` is an
	 * unknown path and routing to it would land the reader on the authenticated
	 * catch-all. Flip this test in the same change that re-enables the route.
	 */
	it('returns null for a legal path whose route is not registered', () => {
		expect(
			getInternalPath(`${window.location.origin}/nutzungsbedingungen`)
		).toBeNull();
	});

	it('tolerates a trailing slash on a legal route', () => {
		expect(getInternalPath(`${window.location.origin}/impressum/`)).toBe(
			'/impressum'
		);
	});

	/** A protocol-relative or userinfo-disguised host is a foreign origin. */
	it('returns null for a URL that only looks same-origin', () => {
		expect(getInternalPath('//evil.example/impressum')).toBeNull();
		expect(
			getInternalPath(
				`https://${window.location.host}@evil.example/impressum`
			)
		).toBeNull();
	});

	/** A malformed address is handed to the browser, never fed to the router. */
	it('returns null for a URL it cannot parse', () => {
		expect(getInternalPath('http://[::1')).toBeNull();
	});
});

/** The approved profile contract preserves the shared registration dialog. */
describe('LegalLinkModal agency hierarchy (#1213)', () => {
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	const renderAgency = (url = '') =>
		render(
			<LegalLinkModal
				title="Datenschutz"
				rawLabel="login.legal.infoText.dataprotection"
				url={url}
				scope="agency"
				agencyId={7}
				topicId={3}
				onClose={() => undefined}
			/>
		);

	it.each(['privacy', 'imprint'] as const)(
		'prefers the own agency %s over the carrier text',
		(kind) => {
			mockedContent.mockReturnValue({
				kind,
				content: '<p>Trägertext</p>'
			});
			vi.mocked(useDepartmentLegal).mockReturnValue({
				data: {
					dpp: {
						content: '{"de":"<p>Eigener Datenschutz</p>"}',
						consentText: null
					},
					imprint: {
						content: '{"de":"<p>Eigenes Impressum</p>"}',
						consentText: null
					}
				},
				loading: false,
				error: null
			});
			renderAgency();
			expect(
				screen.getByText(
					kind === 'privacy'
						? 'Eigener Datenschutz'
						: 'Eigenes Impressum'
				)
			).toBeTruthy();
			expect(screen.queryByText('Trägertext')).toBeNull();
			expect(useDepartmentLegal).toHaveBeenCalledWith(7, 3, {
				enabled: true
			});
		}
	);

	it('shows a load error instead of the carrier text or the "no legal text" note when the agency fetch fails', () => {
		mockedContent.mockReturnValue({
			kind: 'privacy',
			content: '<p>Trägertext</p>'
		});
		vi.mocked(useDepartmentLegal).mockReturnValue({
			data: null,
			loading: false,
			error: new Error('boom')
		});
		renderAgency();
		expect(screen.getByTestId('legal-load-error')).toBeTruthy();
		expect(screen.queryByTestId('legal-missing')).toBeNull();
		expect(screen.queryByText('Trägertext')).toBeNull();
	});

	it.each(['privacy', 'imprint'] as const)(
		'never shows the carrier %s in place of a missing one of the agency (#3068)',
		(kind) => {
			mockedContent.mockReturnValue({
				kind,
				content: '<p>Trägertext</p>'
			});
			vi.mocked(useDepartmentLegal).mockReturnValue({
				data: null,
				loading: false,
				error: null
			});
			renderAgency();
			expect(screen.queryByText('Trägertext')).toBeNull();
			expect(screen.getByTestId('legal-missing')).toBeTruthy();
		}
	);

	it('keeps the exact approved missing-text notice and configured address when neither text exists', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });
		vi.mocked(useDepartmentLegal).mockReturnValue({
			data: null,
			loading: false,
			error: null
		});
		renderAgency('https://traeger.example/datenschutz');
		expect(
			screen.getByText(
				'Für dieses Angebot ist hier kein Rechtstext hinterlegt.'
			)
		).toBeTruthy();
		expect(screen.getByRole('link').getAttribute('href')).toBe(
			'https://traeger.example/datenschutz'
		);
		expect(screen.getByRole('link').getAttribute('rel')).toContain(
			'noopener'
		);
	});

	it('keeps the notice without inventing an address when none is configured', () => {
		mockedContent.mockReturnValue({ kind: 'privacy', content: null });
		vi.mocked(useDepartmentLegal).mockReturnValue({
			data: null,
			loading: false,
			error: null
		});
		renderAgency();
		expect(
			screen.getByText(
				'Für dieses Angebot ist hier kein Rechtstext hinterlegt.'
			)
		).toBeTruthy();
		expect(screen.queryByRole('link')).toBeNull();
	});

	it('waits for the selected agency before displaying a fallback', () => {
		mockedContent.mockReturnValue({
			kind: 'privacy',
			content: '<p>Trägertext</p>'
		});
		vi.mocked(useDepartmentLegal).mockReturnValue({
			data: null,
			loading: true,
			error: null
		});
		renderAgency();
		expect(screen.getByTestId('legal-loading')).toBeTruthy();
		expect(screen.queryByText('Trägertext')).toBeNull();
		expect(screen.queryByTestId('legal-missing')).toBeNull();
	});
});
