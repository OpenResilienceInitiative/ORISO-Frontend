/**
 * Public entry point of the transactional e-mail kit.
 *
 * Everything a caller needs: the catalogue, the content per tone variant, the
 * two renderers, and a sample-data helper for previews.
 */

import { deDu } from './content/de-du';
import { emailListRowMarkup } from './kit/emailAtoms';
import { deSie } from './content/de-sie';
import {
	EMAIL_LOCALE_LANG,
	EmailId,
	EmailLocale
} from './content/emailCatalogue';
import { en } from './content/en';
import { fr } from './content/fr';
import { ru } from './content/ru';
import { ti } from './content/ti';
import { tr } from './content/tr';
import {
	EmailDialect,
	toEmailDialectHtml,
	toEmailDialectText
} from './kit/emailDialect';
import {
	emailAssurance,
	emailCallToAction,
	emailDataNotice,
	emailFootnote
} from './kit/emailMolecules';
import {
	EmailContent,
	renderEmailHtml,
	renderEmailText
} from './kit/emailTemplate';
import {
	EmailBrand,
	emailDefaultBrand,
	emailSampleBrand
} from './kit/emailTokens';

export * from './content/emailCatalogue';
export * from './content/emailTranslationSync';
export * from './kit/emailDialect';
export * from './kit/emailTokens';
export type { EmailContent } from './kit/emailTemplate';

export const EMAIL_CONTENT: Record<
	EmailLocale,
	Record<EmailId, EmailContent>
> = {
	'de-sie': deSie,
	'de-du': deDu,
	en,
	fr,
	ru,
	ti,
	tr
};

export const getEmailContent = (
	id: EmailId,
	locale: EmailLocale
): EmailContent => {
	const content = EMAIL_CONTENT[locale]?.[id];
	if (!content) throw new Error(`Missing e-mail copy: ${locale}/${id}`);
	return content;
};

export interface BuildEmailOptions {
	/** Defaults to the placeholder brand, i.e. a send-ready template file. */
	brand?: EmailBrand;
	/**
	 * Placeholder syntax of the consuming engine. Defaults to `plain`, which is
	 * also what the Storybook previews render.
	 */
	dialect?: EmailDialect;
}

export interface BuiltEmail {
	subject: string;
	preheader: string;
	html: string;
	text: string;
}

/** Builds both MIME parts of one mail. */
export const buildEmail = (
	id: EmailId,
	locale: EmailLocale,
	{ brand = emailDefaultBrand, dialect = 'plain' }: BuildEmailOptions = {}
): BuiltEmail => {
	const content = getEmailContent(id, locale);
	const options = { brand, lang: EMAIL_LOCALE_LANG[locale] };
	return {
		subject: toEmailDialectText(content.subject, dialect),
		preheader: toEmailDialectText(content.preheader, dialect),
		html: toEmailDialectHtml(renderEmailHtml(content, options), dialect),
		text: toEmailDialectText(renderEmailText(content, options), dialect)
	};
};

/**
 * Sample controller for the invitation's data-protection notice (US#1029):
 * UserService names the mail's sender organisation, so the preview does too.
 */
const SAMPLE_DATA_CONTROLLER = emailSampleBrand.orgName;

/**
 * The notice UserService puts into `{{dataNoticeBlock}}` for an invitation,
 * already filled: preview substitution is one pass, so the placeholders inside
 * an inserted block would otherwise stay visible.
 */
export const emailSampleDataNoticeBlock = (
	locale: EmailLocale = 'de-sie'
): string => {
	const notice = EMAIL_CONTENT[locale]['einladung-freitext'].dataNotice!;
	const fill = (value: string): string =>
		value
			// Like UserService: a value ending in an abbreviation's dot ("e. V.")
			// is also the full stop, so the template's own one is dropped.
			.replace(/\{\{dataControllerName\}\}(\.?)/g, (_, dot: string) =>
				SAMPLE_DATA_CONTROLLER.endsWith('.')
					? SAMPLE_DATA_CONTROLLER
					: SAMPLE_DATA_CONTROLLER + dot
			)
			.replace(/\{\{offeringName\}\}/g, 'Online-Beratung');
	return emailDataNotice({
		heading: notice.heading,
		text: fill(notice.text),
		link: {
			label: notice.link.label,
			href: 'https://beratung.example.org/datenschutz'
		}
	});
};

/**
 * Sample data for every `{{placeholder}}` the templates use.
 *
 * Preview-only. The values are deliberately fictional: no real counselling
 * centre, no real phone number, and an example.org host throughout.
 */
export const EMAIL_SAMPLE_VALUES: Record<string, string> = {
	messageUrl: 'https://beratung.example.org/nachrichten',
	loginUrl: 'https://beratung.example.org/login',
	resetUrl: 'https://beratung.example.org/passwort/neu?token=8f3a',
	setupUrl:
		'https://beratung.example.org/admin/counsellor-onboarding/example-token',
	appointmentUrl: 'https://beratung.example.org/termine',
	callUrl: 'https://beratung.example.org/gespraeche/anruf',
	requestUrl: 'https://beratung.example.org/anfragen/4711',
	statusUrl: 'https://status.example.org',
	settingsUrl: 'https://beratung.example.org/einstellungen',
	privacyUrl: 'https://beratung.example.org/datenschutz',
	imprintUrl: 'https://beratung.example.org/impressum',
	unsubscribeUrl:
		'https://beratung.example.org/einstellungen/benachrichtigungen',
	username: 'ruhiges-yak-1428',
	expiryHours: '24',
	appointmentDate: 'Dienstag, 4. August 2026',
	appointmentTime: '14:30',
	appointmentType: 'Persönliches Gespräch',
	locationName: 'Beratungsstelle Mainz-Neustadt',
	locationAddress: 'Bahnhofstraße 6, 55116 Mainz',
	mapUrl: 'https://www.openstreetmap.org/search?query=Bahnhofstra%C3%9Fe%206%2C%2055116%20Mainz',
	consultantName: 'Suchtberatung Mainz',
	consultantPhone: '06131 0000-247',
	consultantHours: 'Mo–Do 9–12 Uhr, Di 14–17 Uhr',
	consultantEmail: 'suchtberatung@beratung.example.org',
	requestTopic: 'Suchtberatung',
	requestPostcode: '55116',
	requestReceivedAt: 'heute, 09:12',
	maintenanceDate: 'Sonntag, 9. August 2026',
	maintenanceStart: '02:00',
	maintenanceEnd: '04:30',

	// The counsellor's enquiry stream.
	openRequestCount: '7',
	oldestRequestAge: '3 Tage',
	digestGeneratedAt: 'heute, 06:00',

	// Handover and supervision. Counsellor names are real names in the product —
	// these two are invented, like everything else here.
	caseReference: 'BE-2026-0431',
	fromConsultantName: 'M. Sandmann',
	toConsultantName: 'K. Reuter',
	handoverAt: 'heute, 11:05',

	// The free-text mail an administrator composes.
	messageSubject: 'Neue Öffnungszeiten ab September',
	messagePreview: 'Ab dem 1. September gelten neue Zeiten.',
	messageHeadline: 'Neue Öffnungszeiten ab September',
	messageBody:
		'Ab dem 1. September ist die Beratung montags bis donnerstags von 9 bis 17 Uhr erreichbar, freitags bis 13 Uhr.',

	// Account and access.
	expiryMinutes: '15',
	otpCode: '418 902',

	// Invitations and the DPA.
	tenantName: 'Caritasverband Mainz',
	tenantNameDative: 'Caritasverband Mainz',
	// The offered-by line names the platform, never the Träger…
	offeringName: 'Online-Beratung',
	// …and its operator (Admin → Dokument-Stammdaten → Betreiber), never the Träger.
	operatorName: 'Sunflower Care e.V.',
	agencyName: 'Beratungsstelle Mainz-Neustadt',
	inviteUrl: 'https://beratung.example.org/einladung?token=1c9d',
	inviteExpiresAt: '10. August 2026, 23:59',
	// The salutation's name with its separator; empty when no name is known.
	recipientNameSuffix: ' Erika Muster',
	dpaUrl: 'https://beratung.example.org/avv/2026-0044',
	dpaProvidedAt: '3. August 2026',
	dpaExpiresAt: '17. August 2026, 23:59',

	// The invite an operator writes themselves. UserService fills these: the
	// sanitised body, its text twin, and the action block it builds from the
	// kit's button and a copy-link fallback.
	subject: 'Einladung zur Beratung in Mainz-Neustadt',
	preheader:
		'Wir laden Sie ein, unser Team in der Online-Beratung zu verstärken.',
	bodyHtml:
		'<p style="margin:0 0 16px 0;">Guten Tag,</p>' +
		'<p style="margin:0 0 16px 0;">wir laden Sie ein, unser Team in der Online-Beratung der Beratungsstelle Mainz-Neustadt zu verstärken.</p>' +
		'<p style="margin:0 0 16px 0;">Mit freundlichen Grüßen<br>K. Reuter</p>',
	bodyText:
		'Guten Tag,\n\nwir laden Sie ein, unser Team in der Online-Beratung der Beratungsstelle Mainz-Neustadt zu verstärken.\n\nMit freundlichen Grüßen\nK. Reuter',
	ctaBlock:
		emailCallToAction(
			{
				label: 'Einladung annehmen',
				href: 'https://beratung.example.org/einladung?token=1c9d'
			},
			emailSampleBrand
		) +
		emailFootnote(
			'Falls der Button nicht funktioniert, kopieren Sie diesen Link in Ihren Browser: https://beratung.example.org/einladung?token=1c9d'
		),
	// The previewed invite has an action, so the fine print and the footer
	// note are the invitation's. Without one, UserService leaves
	// {{assuranceBlock}} empty and sends a neutral "sent automatically" note.
	assuranceBlock: emailAssurance(
		'Wir fragen Sie nie per E-Mail nach Ihrem Passwort. Geben Sie diesen Link an niemanden weiter.'
	),
	footerNote:
		'Diese E-Mail gehört zu Ihrer Einladung und lässt sich nicht abbestellen. Bitte antworten Sie nicht darauf.',
	// US#1029: who the invitee's data came from, named in the notice. For an
	// invitation UserService also fills {{dataNoticeBlock}} with the notice;
	// for a plain notice in this frame it stays empty.
	dataControllerName: SAMPLE_DATA_CONTROLLER,
	dataNoticeBlock: emailSampleDataNoticeBlock(),

	// Team and platform operations.
	teamChangeStatement:
		'Sie wurden der Beratungsstelle Mainz-Neustadt als Fachkraft zugeordnet.',
	teamChangedAt: 'heute, 08:40',
	appUrl: 'https://beratung.example.org',
	smtpHost: 'smtp.example.org:587',
	smtpFrom: 'no-reply@beratung.example.org',
	sentAt: '3. August 2026, 09:14',

	// A colleague's proposal to move an appointment (calendar, ADR-032).
	proposerName: 'K. Reuter',
	currentDate: '18.11.2026',
	currentTime: '10:00',
	proposedDate: '19.11.2026',
	proposedTime: '14:30',
	calendarUrl: 'https://beratung.example.org/booking/events',

	// The yearly list of absences without an end date (#2500). UserService
	// builds the rows from the exported absence-row fragment, one per
	// counsellor, each linking to that counsellor in the Admin.
	absentCount: '3',
	adminUrl: 'https://beratung.example.org/admin/consultants',
	absentCounsellorRowsHtml: [
		['M. Sandmann', '12.02.2026', '101'],
		['K. Reuter', '03.09.2026', '102'],
		['A. Okafor', '–', '103']
	]
		.map(([name, since, id]) =>
			emailListRowMarkup([name, since], {
				href: `https://beratung.example.org/admin/consultants/${id}/edit`
			})
		)
		.join(''),
	absentCounsellorRowsText:
		'- M. Sandmann, 12.02.2026: https://beratung.example.org/admin/consultants/101/edit\n' +
		'- K. Reuter, 03.09.2026: https://beratung.example.org/admin/consultants/102/edit\n' +
		'- A. Okafor, –: https://beratung.example.org/admin/consultants/103/edit'
};

/**
 * Substitutes `{{placeholders}}`. Unknown keys are left in place on purpose —
 * a visible `{{foo}}` in a preview is a bug report, a silent blank is not.
 */
export const fillEmailPlaceholders = (
	source: string,
	values: Record<string, string>
): string =>
	source.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, key: string) =>
		key in values ? values[key] : whole
	);

/** Every distinct `{{placeholder}}` a rendered template still contains. */
export const listEmailPlaceholders = (source: string): string[] =>
	Array.from(
		new Set(
			(source.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? []).map((token) =>
				token.replace(/\s+/g, '')
			)
		)
	);
