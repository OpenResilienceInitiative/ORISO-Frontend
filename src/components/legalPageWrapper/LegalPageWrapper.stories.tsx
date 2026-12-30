import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { LegalPageWrapper } from './LegalPageWrapper';
// In the app StageLayout has loaded these by the time a legal route renders;
// the page reuses its `.stageLayout` classes.
import '../stageLayout/StageLayout.styles.scss';

/**
 * The public imprint and privacy pages (`/impressum`, `/datenschutz`) — where
 * the footer links of every notification mail land.
 *
 * Same words as the login popup ("Impressum" in the stage footer): while the
 * operator has not published a text, the page shows the platform note, not a
 * bare placeholder box. A published text gets the legal reader (chapter chips,
 * fullscreen). A deep link that names the Beratungsstelle
 * (`?agencyId=…&topicId=…`) puts its text first and the platform below; whose
 * text a mail must link to is with legal (Daniel Legrum).
 */
const meta = {
	title: 'Templates/Legal page',
	component: LegalPageWrapper,
	parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof LegalPageWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

const chapter = (heading: string, ...paragraphs: string[]) =>
	`<h2>${heading}</h2>${paragraphs.map((p) => `<p>${p}</p>`).join('')}`;

const PUBLISHED_PRIVACY = JSON.stringify({
	de: [
		chapter(
			'1. Verantwortliche Stelle',
			'Verantwortlich für den Betrieb der Plattform ist [Name, Rechtsform, Anschrift].',
			'Die datenschutzbeauftragte Stelle erreichen Sie unter [Kontakt].'
		),
		chapter(
			'2. Beratungsstellen und Träger',
			'Die Beratung leisten eigenständige Träger und deren Beratungsstellen. Die Daten Ihrer Beratung verarbeiten sie überwiegend selbst und in eigener Verantwortung.'
		),
		chapter(
			'3. Anmeldung',
			'Zum Anmelden verarbeiten wir nur, was dafür nötig ist: den gewählten Namen, ein Passwort und — falls hinterlegt — eine E-Mail-Adresse.'
		),
		chapter(
			'4. Benachrichtigungen per E-Mail',
			'Haben Sie eine E-Mail-Adresse hinterlegt, informieren wir Sie über neue Nachrichten und Änderungen an Ihrem Zugang. Inhalte Ihrer Beratung stehen nie in einer E-Mail.'
		),
		chapter(
			'5. Ihre Rechte',
			'Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit, Widerspruch und Beschwerde bei der Aufsichtsbehörde.'
		)
	].join('')
});

const AGENCY_IMPRINT = JSON.stringify({
	de: [
		chapter(
			'Beratungsstelle',
			'Caritas-Beratungsstelle Musterstadt, Musterstraße 1, 12345 Musterstadt.'
		),
		chapter(
			'Träger',
			'Caritasverband Musterstadt e. V., vertreten durch den Vorstand. Vereinsregister Musterstadt VR 1234.'
		),
		chapter('Kontakt', 'beratung@caritas-musterstadt.example, 01234 56789')
	].join('')
});

/** Staging today: no operator text published — the popup's note, no yellow box. */
export const ImprintPlatformNote: Story = {
	name: 'Impressum — platform note (no text published)',
	args: { kind: 'imprint' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('heading', { level: 1, name: 'Impressum' })
		).toBeVisible();
		await expect(
			canvas.queryByText(/Dieser Text ist ein Platzhalter und noch nicht/)
		).toBeNull();
		await expect(
			canvas.getByText(
				/Die Beratung leistet der Plattformbetreiber nicht/
			)
		).toBeVisible();
	}
};

export const PrivacyPlatformNote: Story = {
	name: 'Datenschutz — platform note (no text published)',
	args: { kind: 'privacy' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('heading', {
				level: 1,
				name: 'Datenschutzerklärung'
			})
		).toBeVisible();
		await expect(canvas.getByText(/Ihre Rechte:/)).toBeVisible();
	}
};

/** Once the operator publishes in the Admin: the reader with chapter chips. */
export const PrivacyPublished: Story = {
	name: 'Datenschutz — published text in the reader',
	args: { kind: 'privacy', rawContent: PUBLISHED_PRIVACY },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('navigation', { name: 'Kapitel dieses Dokuments' })
		).toBeVisible();
	}
};

/** Mail deep link with the Beratungsstelle: its imprint first, platform below. */
export const ImprintWithAgency: Story = {
	name: 'Impressum — deep link with Beratungsstelle',
	args: {
		kind: 'imprint',
		agency: { content: AGENCY_IMPRINT, loading: false, unavailable: false }
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('heading', {
				level: 2,
				name: 'Ihre Beratungsstelle'
			})
		).toBeVisible();
		await expect(
			canvas.getByRole('heading', { level: 2, name: 'Plattform' })
		).toBeVisible();
		await expect(
			canvas.queryByText(/noch bei keiner Beratungsstelle angemeldet/)
		).toBeNull();
	}
};

export const ImprintAgencyMissing: Story = {
	name: 'Impressum — Beratungsstelle without published text',
	args: {
		kind: 'imprint',
		agency: { content: null, loading: false, unavailable: false }
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				'Für dieses Angebot ist hier kein Rechtstext hinterlegt.'
			)
		).toBeVisible();
	}
};

/** Pages without a kind (terms) keep the placeholder notice, now on tokens. */
export const TermsPlaceholder: Story = {
	name: 'Terms — placeholder notice',
	args: {},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole('note')).toHaveTextContent(
			/Platzhalter/
		);
	}
};
