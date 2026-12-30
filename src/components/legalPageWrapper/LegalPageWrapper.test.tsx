// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { LegalPageWrapper } from './LegalPageWrapper';

// The platform notes come back in their real shape: paragraphs separated by
// a blank line, the first one the "not signed in yet" opening.
const NOTES: Record<string, string> = {
	'login.legal.platform.impressum':
		'Noch keine Stelle.\n\nImpressum Betreiber.\n\nBeratung leisten Träger.\n\nSehen Sie, sobald gewählt.',
	'login.legal.platform.dataprotection':
		'Noch keine Stelle.\n\nDatenschutz Verantwortlich.\n\nIhre Rechte.'
};

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => NOTES[key] ?? key,
		i18n: { language: 'en' }
	})
}));

// Stage pulls svgr logo imports that the unit-test pipeline cannot transform.
vi.mock('../stage/stage', () => ({
	Stage: () => null
}));

vi.mock('./legalPageWrapper.styles.scss', () => ({}));
vi.mock('../legalContent/legalContent.styles.scss', () => ({}));

const PLACEHOLDER_NOTICE = 'legal.notice.placeholder';
const MT_NOTICE = 'legal.notice.machineTranslated';

describe('LegalPageWrapper', () => {
	afterEach(() => {
		cleanup();
	});

	it('renders a server-resolved string unchanged with no notices (old backend, graceful degradation)', () => {
		render(<LegalPageWrapper content="<p>Impressum der Trägerin</p>" />);

		expect(screen.getByText('Impressum der Trägerin')).toBeDefined();
		expect(screen.queryByText(MT_NOTICE)).toBeNull();
		expect(screen.queryByText(PLACEHOLDER_NOTICE)).toBeNull();
	});

	it('prefers the raw language map and shows the machine-translation notice (new backend)', () => {
		// Object shape exactly as delivered by the TenantService contract
		// (content.impressumLanguages / content.privacyLanguages): the raw
		// stored map incl. `<lang>__meta` keys with JSON string values.
		const rawContent = {
			de: '<p>Deutsche Fassung</p>',
			en: '<p>English machine translation</p>',
			en__meta: JSON.stringify({
				mt: true,
				src: 'de',
				at: '2026-07-04T10:00:00Z'
			})
		};

		render(
			<LegalPageWrapper
				content="<p>Server resolved without meta</p>"
				rawContent={rawContent}
			/>
		);

		// UI language is en -> the machine-translated text plus the notice
		expect(screen.getByText('English machine translation')).toBeDefined();
		expect(screen.getByText(MT_NOTICE)).toBeDefined();
		expect(screen.queryByText('Server resolved without meta')).toBeNull();
		expect(screen.queryByText(PLACEHOLDER_NOTICE)).toBeNull();
	});

	it('shows the original-language fallback notice when the UI language is missing in the map', () => {
		render(
			<LegalPageWrapper
				rawContent={{ de: '<p>Nur Deutsch vorhanden</p>' }}
			/>
		);

		expect(screen.getByText('Nur Deutsch vorhanden')).toBeDefined();
		expect(screen.getByText('legal.notice.fallbackLanguage')).toBeDefined();
	});

	it('falls back to the resolved string when the raw map has no renderable content', () => {
		render(
			<LegalPageWrapper
				content="<p>Alte Server-Auflösung</p>"
				rawContent={{ de: '', en: '   ' }}
			/>
		);

		expect(screen.getByText('Alte Server-Auflösung')).toBeDefined();
		expect(screen.queryByText(PLACEHOLDER_NOTICE)).toBeNull();
	});

	it('falls back to the resolved string when the raw map is empty (tenant without stored content)', () => {
		render(
			<LegalPageWrapper
				content="<p>Alte Server-Auflösung</p>"
				rawContent={{}}
			/>
		);

		expect(screen.getByText('Alte Server-Auflösung')).toBeDefined();
		expect(screen.queryByText(PLACEHOLDER_NOTICE)).toBeNull();
	});

	it('shows the placeholder warning when the tenant legal text is absent', () => {
		render(<LegalPageWrapper />);

		expect(screen.getByText(PLACEHOLDER_NOTICE)).toBeDefined();
	});

	it('does not flash the placeholder warning while the tenant data is still loading', () => {
		render(<LegalPageWrapper loading />);

		expect(screen.queryByText(PLACEHOLDER_NOTICE)).toBeNull();
	});

	it('shows the placeholder warning when the tenant legal text is empty', () => {
		render(<LegalPageWrapper content="   " rawContent={undefined} />);

		expect(screen.getByText(PLACEHOLDER_NOTICE)).toBeDefined();
	});

	it('shows the placeholder warning when raw map and resolved string are both empty', () => {
		render(<LegalPageWrapper content="" rawContent={{ de: '' }} />);

		expect(screen.getByText(PLACEHOLDER_NOTICE)).toBeDefined();
	});
});

/* Mail footers link to /impressum and /datenschutz. The page must read like
   the login popup — the platform's own note — and never fall back to the bare
   yellow placeholder box (Frank, Staging, 2026-12-04). A deep link with the
   Beratungsstelle shows its text first, the platform below. */
describe('LegalPageWrapper as the public imprint / privacy page', () => {
	afterEach(() => {
		cleanup();
	});

	it('titles the page with the document name', () => {
		render(<LegalPageWrapper kind="imprint" />);

		expect(
			screen.getByRole('heading', {
				level: 1,
				name: 'legal.modal.imprint.title'
			})
		).toBeDefined();
	});

	it('shows the platform note of the login popup instead of the placeholder box when no tenant text exists', () => {
		render(<LegalPageWrapper kind="imprint" />);

		expect(screen.getByText('Impressum Betreiber.')).toBeDefined();
		expect(screen.queryByText(PLACEHOLDER_NOTICE)).toBeNull();
	});

	it('uses the privacy note for the privacy page', () => {
		render(<LegalPageWrapper kind="privacy" />);

		expect(screen.getByText('Datenschutz Verantwortlich.')).toBeDefined();
	});

	it('renders the tenant text in the legal reader with chapter chips', () => {
		render(
			<LegalPageWrapper
				kind="privacy"
				content="<h2>Verantwortliche Stelle</h2><p>A</p><h2>Ihre Rechte</h2><p>B</p>"
			/>
		);

		expect(
			screen.getByRole('navigation', { name: 'legal.reader.chapters' })
		).toBeDefined();
		expect(
			screen.getByText('Ihre Rechte', { selector: 'h2' })
		).toBeDefined();
	});

	it('shows no agency section without a deep link', () => {
		render(<LegalPageWrapper kind="imprint" />);

		expect(screen.queryByTestId('legal-page-agency')).toBeNull();
		expect(screen.queryByText('legal.page.platformSection')).toBeNull();
	});

	it('shows the Beratungsstelle text first and the platform below on a deep link', () => {
		render(
			<LegalPageWrapper
				kind="imprint"
				agency={{
					content: JSON.stringify({
						de: '<p>Impressum der Beratungsstelle 42</p>'
					}),
					loading: false,
					unavailable: false
				}}
			/>
		);

		const agency = screen.getByTestId('legal-page-agency');
		const platform = screen.getByTestId('legal-page-platform');
		expect(
			agency.compareDocumentPosition(platform) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		expect(agency.textContent).toContain(
			'Impressum der Beratungsstelle 42'
		);
		expect(agency.textContent).toContain('legal.page.agencySection');
		expect(platform.textContent).toContain('legal.page.platformSection');
	});

	it.each([
		['without', null],
		['with', { content: null, loading: false, unavailable: false }]
	])(
		'drops the "not signed in yet" opening and the "once you have chosen one" closing of the imprint note %s a Beratungsstelle — mail readers are registered',
		(_label, agency) => {
			render(<LegalPageWrapper kind="imprint" agency={agency} />);
			const platform = screen.getByTestId(
				'legal-page-platform'
			).textContent;

			expect(platform).toContain('Impressum Betreiber.');
			expect(platform).toContain('Beratung leisten Träger.');
			expect(platform).not.toContain('Noch keine Stelle.');
			expect(platform).not.toContain('Sehen Sie, sobald gewählt.');
		}
	);

	it('keeps every privacy paragraph but the opening', () => {
		render(<LegalPageWrapper kind="privacy" />);
		const platform = screen.getByTestId('legal-page-platform').textContent;

		expect(platform).not.toContain('Noch keine Stelle.');
		expect(platform).toContain('Ihre Rechte.');
	});

	it('treats a published but empty Beratungsstelle map as nothing published', () => {
		render(
			<LegalPageWrapper
				kind="imprint"
				agency={{
					content: JSON.stringify({ de: '  ' }),
					loading: false,
					unavailable: false
				}}
			/>
		);

		expect(screen.getByTestId('legal-page-agency').textContent).toContain(
			'legal.modal.missing.text'
		);
	});

	it('says so when the Beratungsstelle has no published text', () => {
		render(
			<LegalPageWrapper
				kind="imprint"
				agency={{ content: null, loading: false, unavailable: false }}
			/>
		);

		expect(screen.getByTestId('legal-page-agency').textContent).toContain(
			'legal.modal.missing.text'
		);
	});

	it('says so when the Beratungsstelle text cannot be loaded', () => {
		render(
			<LegalPageWrapper
				kind="privacy"
				agency={{ content: null, loading: false, unavailable: true }}
			/>
		);

		expect(screen.getByTestId('legal-page-agency').textContent).toContain(
			'legal.modal.loadError.text'
		);
	});
});
