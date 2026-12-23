/**
 * German, formal address ("Sie"). The default tone for adult counselling.
 *
 * Copy rules that apply to every string in this file:
 *   - never name the counselling centre, the counsellor or the message content
 *     in a mail to an asker, unless the asker triggered it themselves;
 *   - one action per mail;
 *   - "Träger" is the term for the organisation, never "Mandant".
 */

import { EmailContent } from '../kit/emailTemplate';
import { EmailId } from './emailCatalogue';
import { selfHelpAppointmentContent } from './selfHelpAppointments';

/** Lead-in for a URL spelled out under a button, for mail clients that break the button. */
const copyLinkHint =
	'Falls der Button nicht funktioniert, kopieren Sie diesen Link in Ihren Browser:';

const footer = {
	offeredBy: '{{platformName}} ist ein Angebot von {{orgName}}.',
	links: [
		{ label: 'Einstellungen', href: '{{settingsUrl}}' },
		{ label: 'Datenschutz', href: '{{privacyUrl}}' },
		{ label: 'Impressum', href: '{{imprintUrl}}' },
		{ label: 'Benachrichtigungen abbestellen', href: '{{unsubscribeUrl}}' }
	],
	automatedNote:
		'Diese E-Mail wurde automatisch versendet. Bitte antworten Sie nicht darauf.'
};

const assurance =
	'Ihre Nachrichten sind Ende-zu-Ende verschlüsselt. Niemand außer Ihnen und Ihrer Beratung kann sie lesen – auch wir nicht.';

/**
 * Footer for mails nobody may switch off — account access and contracts
 * (ADR-019). The unsubscribe link is deliberately absent: there is no switch
 * behind it, and sending someone to a settings screen to hunt for a control
 * that does not exist is worse than saying so.
 */
const securityFooter = {
	offeredBy: '{{platformName}} ist ein Angebot von {{orgName}}.',
	links: [
		{ label: 'Datenschutz', href: '{{privacyUrl}}' },
		{ label: 'Impressum', href: '{{imprintUrl}}' }
	],
	automatedNote:
		'Diese E-Mail gehört zur Anmeldung und lässt sich nicht abbestellen. Bitte antworten Sie nicht darauf.'
};

// The Träger may brand the header (`platformName`) and overlay the sender block
// (`orgName`); the offered-by line names the platform and its operator, so it
// takes `offeringName` and `operatorName`, which no sender overlays.
const platformOfferedBy =
	'{{offeringName}} ist ein Angebot von {{operatorName}}.';

const legalFooter = {
	...securityFooter,
	offeredBy: platformOfferedBy,
	automatedNote:
		'Diese E-Mail gehört zum Vertragsverhältnis und lässt sich nicht abbestellen. Bitte antworten Sie nicht darauf.'
};

/**
 * The closing line for mails to a counsellor. Says the same thing as the asker
 * version from the other side: the mail is thin because the content stays where
 * it is encrypted.
 */
const staffAssurance =
	'Inhalte aus Beratungen stehen nie in einer E-Mail. Sie sehen sie ausschließlich verschlüsselt nach der Anmeldung.';

const securityAssurance =
	'Wir fragen Sie nie per E-Mail nach Ihrem Passwort. Geben Sie diesen Link an niemanden weiter.';

/**
 * Data-protection notice for invitees (US#1029), Art. 14 GDPR / § 16 KDG.
 * PROVISIONAL, pending legal review (Daniel): Frank chose to ship this draft
 * on 10 Dec 2026. This constant is the one place to swap the wording for
 * this language; the German source.
 */
const inviteDataNotice = {
	heading: 'Hinweis zum Datenschutz (Art. 14 DSGVO / § 16 KDG)',
	text: '{{dataControllerName}} hat uns Ihren Namen und Ihre dienstliche E-Mail-Adresse übermittelt, damit Sie ein Konto auf {{offeringName}} erhalten. Verantwortlich für diese Verarbeitung ist {{dataControllerName}}. Wir nutzen die Daten nur, um Ihnen diese Einladung zu senden und Ihr Konto einzurichten. Nehmen Sie die Einladung nicht an, werden die Einladungsdaten 90 Tage nach Ablauf gelöscht. Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Widerspruch sowie das Recht, sich bei der zuständigen Datenschutzaufsicht zu beschweren.',
	link: {
		href: '{{privacyUrl}}',
		label: 'Mehr dazu in der Datenschutzerklärung'
	}
};

/**
 * The same notice for `konto-einrichten`, the setup link for an account an
 * administrator already created: the account stays, so this variant promises
 * no deletion date and points to the privacy policy instead. Also PROVISIONAL,
 * pending legal review (Daniel).
 */
const accountSetupDataNotice = {
	...inviteDataNotice,
	text: '{{dataControllerName}} hat uns Ihren Namen und Ihre dienstliche E-Mail-Adresse übermittelt, damit Sie ein Konto auf {{offeringName}} erhalten. Verantwortlich für diese Verarbeitung ist {{dataControllerName}}. Wir nutzen die Daten, um Ihnen diese E-Mail zu senden und Ihr Konto bereitzustellen. Wie lange sie gespeichert werden, steht in der Datenschutzerklärung. Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Widerspruch sowie das Recht, sich bei der zuständigen Datenschutzaufsicht zu beschweren.'
};

const codeAssurance =
	'Wir fragen Sie nie per E-Mail nach Ihrem Passwort. Geben Sie diesen Code an niemanden weiter.';

const accountAssurance =
	'Wir fragen Sie nie per E-Mail nach Ihrem Passwort. Änderungen an Ihrem Zugang melden wir Ihnen immer.';

// "zwischen … und" takes the dative, so the Träger has its own placeholder
// here: a sender without a Träger name fills "Ihrer Organisation".
const legalAssurance =
	'Diese E-Mail gehört zum Vertragsverhältnis zwischen {{orgName}} und {{tenantNameDative}}.';

export const deSie: Record<EmailId, EmailContent> = {
	...selfHelpAppointmentContent('de-sie', footer, assurance, staffAssurance),
	'neue-nachricht': {
		subject: 'Sie haben eine neue Nachricht',
		preheader:
			'In Ihrer Beratung liegt eine neue Nachricht für Sie bereit.',
		headline: 'Sie haben eine neue Nachricht',
		paragraphs: [
			'In Ihrer Beratung bei {{platformName}} liegt eine neue Nachricht für Sie bereit.',
			'Aus Datenschutzgründen zeigen wir hier weder Inhalt noch Namen. Sie lesen die Nachricht verschlüsselt nach der Anmeldung.'
		],
		cta: { label: 'Zur Nachricht', href: '{{messageUrl}}' },
		footnote:
			'Sie müssen nicht sofort antworten. Die Nachricht bleibt in Ihrem Postfach, solange Sie sie brauchen.',
		assurance,
		footer
	},

	'neue-nachricht-beratung': {
		subject: 'Neue Nachricht bei {{platformName}}',
		preheader: 'Bitte melden Sie sich an.',
		headline: 'Eine neue Nachricht für Sie',
		paragraphs: [
			'In einer Ihrer Beratungen liegt eine neue Nachricht vor.',
			'Melden Sie sich an, um die Nachricht im geschützten Bereich zu lesen.'
		],
		cta: { label: 'Nachricht öffnen', href: '{{messageUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'willkommen': {
		subject: 'Willkommen bei {{platformName}}',
		preheader: 'Ihr anonymer Zugang ist eingerichtet – so geht es weiter.',
		headline: 'Ihr Zugang ist eingerichtet',
		paragraphs: [
			'Sie haben sich anonym bei {{platformName}} registriert. Schön, dass Sie da sind.',
			'Bitte bewahren Sie Ihren Benutzernamen gut auf. Aus Datenschutzgründen können wir ihn nicht wiederherstellen.'
		],
		panel: [{ label: 'Benutzername', value: '{{username}}' }],
		cta: { label: 'Zur Beratung anmelden', href: '{{loginUrl}}' },
		footnote:
			'Ihre Beraterin oder Ihr Berater antwortet innerhalb von 2 Werktagen.',
		assurance,
		footer
	},

	'passwort-zuruecksetzen': {
		subject: 'Neues Passwort festlegen',
		preheader: 'Der Link ist {{expiryHours}} Stunden gültig.',
		headline: 'Neues Passwort festlegen',
		paragraphs: [
			'Sie haben ein neues Passwort für Ihren Zugang bei {{platformName}} angefordert.',
			'Der Link ist {{expiryHours}} Stunden gültig und lässt sich nur einmal verwenden.'
		],
		cta: { label: 'Passwort neu setzen', href: '{{resetUrl}}' },
		footnote:
			'Wenn Sie das nicht angefordert haben, ignorieren Sie diese E-Mail einfach. Ihr Passwort bleibt dann unverändert.',
		assurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Diese E-Mail gehört zum Zurücksetzen Ihres Passworts und lässt sich nicht abbestellen. Bitte antworten Sie nicht darauf.'
		}
	},

	'termin': {
		subject: 'Ihr Termin ist bestätigt',
		preheader: 'Datum, Uhrzeit und Ort sehen Sie nach der Anmeldung.',
		headline: 'Ihr Termin ist bestätigt',
		paragraphs: [
			'Wir haben Ihren Termin notiert. Datum, Uhrzeit und Ort sehen Sie, wenn Sie sich anmelden.'
		],
		cta: { label: 'Termin ansehen', href: '{{appointmentUrl}}' },
		footnote:
			'Sie erhalten 24 Stunden vorher eine Erinnerung. Absagen ist jederzeit möglich.',
		assurance,
		footer
	},

	'beraterin-kontakt': {
		subject: 'So erreichen Sie Ihre Beratung',
		preheader: 'Kontaktdaten Ihrer Beratung auf einen Blick.',
		headline: 'So erreichen Sie Ihre Beratung',
		paragraphs: [
			'Sie haben die Kontaktdaten Ihrer Beratung angefordert. Die verfügbaren Kontaktwege finden Sie unten.'
		],
		panel: [
			{ label: 'Beratung', value: '{{consultantName}}' },
			{ label: 'Durchwahl', value: '{{consultantPhone}}' },
			{ label: 'Sprechzeiten', value: '{{consultantHours}}' },
			{ label: 'E-Mail', value: '{{consultantEmail}}' }
		],
		cta: { label: 'Zum geschützten Chat', href: '{{messageUrl}}' },
		assurance,
		footer
	},

	'anfrage-zugewiesen': {
		subject: 'Neue Beratungsanfrage',
		preheader: 'Eine neue Anfrage wartet auf Sie.',
		headline: 'Eine neue Anfrage wartet auf Sie',
		paragraphs: [
			'Ihnen wurde eine neue Beratungsanfrage zugewiesen. Die Details sehen Sie nach der Anmeldung im Beratungsbereich.'
		],
		panel: [
			{ label: 'Thema', value: '{{requestTopic}}' },
			{ label: 'Postleitzahl', value: '{{requestPostcode}}' },
			{ label: 'Eingang', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Anfrage öffnen', href: '{{requestUrl}}' },
		footnote: 'Bitte nehmen Sie die Anfrage innerhalb von 2 Werktagen an.',
		assurance,
		footer
	},

	'systemhinweis': {
		subject: 'Geplante Wartung am {{maintenanceDate}}',
		preheader:
			'{{maintenanceStart}} bis {{maintenanceEnd}} Uhr nicht erreichbar.',
		headline: 'Kurze Wartungspause',
		paragraphs: [
			'Am {{maintenanceDate}} ist {{platformName}} zwischen {{maintenanceStart}} und {{maintenanceEnd}} Uhr nicht erreichbar.',
			'Danach können Sie wie gewohnt weiterschreiben.'
		],
		cta: { label: 'Statusseite ansehen', href: '{{statusUrl}}' },
		footnote: 'Bereits geschriebene Nachrichten gehen nicht verloren.',
		assurance,
		footer
	},

	'neue-anfrage': {
		subject: 'Neue Anfrage in Ihrer Beratungsstelle',
		preheader: 'Eine Anfrage wartet auf Annahme.',
		headline: 'Eine neue Anfrage ist eingegangen',
		paragraphs: [
			'In Ihrer Beratungsstelle ist eine neue Beratungsanfrage eingegangen. Sie ist noch niemandem zugewiesen.',
			'Wer sie annimmt, übernimmt die Beratung.'
		],
		panel: [
			{ label: 'Thema', value: '{{requestTopic}}' },
			{ label: 'Postleitzahl', value: '{{requestPostcode}}' },
			{ label: 'Eingang', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Anfrage ansehen', href: '{{requestUrl}}' },
		footnote: 'Bitte nehmen Sie die Anfrage innerhalb von 2 Werktagen an.',
		assurance: staffAssurance,
		footer
	},

	'direkte-anfrage': {
		subject: 'Eine Anfrage richtet sich direkt an Sie',
		preheader: 'Diese Anfrage wurde für Sie geschrieben.',
		headline: 'Eine Anfrage richtet sich direkt an Sie',
		paragraphs: [
			'Eine ratsuchende Person hat sich beim Schreiben der Anfrage ausdrücklich für Sie entschieden.',
			'Wenn Sie die Anfrage nicht übernehmen können, geben Sie sie bitte an die Beratungsstelle zurück, damit sie nicht liegen bleibt.'
		],
		panel: [
			{ label: 'Thema', value: '{{requestTopic}}' },
			{ label: 'Eingang', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Anfrage öffnen', href: '{{requestUrl}}' },
		footnote: 'Bitte antworten Sie innerhalb von 2 Werktagen.',
		assurance: staffAssurance,
		footer
	},

	'tagesuebersicht': {
		subject: 'Ihre Tagesübersicht',
		preheader: 'Offene Anfragen in Ihrer Beratungsstelle.',
		headline: 'Ihre Tagesübersicht',
		paragraphs: [
			'In Ihrer Beratungsstelle warten offene Anfragen auf Annahme.'
		],
		panel: [
			{ label: 'Offene Anfragen', value: '{{openRequestCount}}' },
			{ label: 'Längste Wartezeit', value: '{{oldestRequestAge}}' },
			{ label: 'Stand', value: '{{digestGeneratedAt}}' }
		],
		cta: { label: 'Anfragen ansehen', href: '{{requestUrl}}' },
		footnote:
			'Diese Übersicht kommt einmal täglich. Sie können sie in den Einstellungen abbestellen.',
		assurance: staffAssurance,
		footer
	},

	'einsicht-angefragt': {
		subject: 'Neue Benachrichtigung',
		preheader: 'Bitte melden Sie sich an.',
		headline: 'Eine Anfrage zu Ihrer Beratung',
		paragraphs: [
			'Eine weitere Fachkraft Ihrer Beratungsstelle bittet um Ihre Zustimmung zu einer zeitlich begrenzten Einsichtnahme.',
			'Prüfen Sie die Anfrage im geschützten Bereich. Ihre bisherige Fachkraft bleibt für Ihre Beratung zuständig.'
		],
		cta: { label: 'Anfrage prüfen', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-angefragt': {
		subject: 'Neue Benachrichtigung',
		preheader: 'Bitte melden Sie sich an.',
		headline: 'Eine Anfrage zu Ihrer Beratung',
		paragraphs: [
			'Eine Beratungsperson bittet um Ihre Zustimmung zu einer Änderung Ihrer Beratung.',
			'Melden Sie sich an, um die Anfrage im geschützten Bereich zu prüfen.'
		],
		cta: { label: 'Anfrage prüfen', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-bestaetigt': {
		subject: 'Die Übergabe ist bestätigt',
		preheader: 'Die Übergabe ist bestätigt',
		headline: 'Die Übergabe ist bestätigt',
		paragraphs: [
			'Sie sind jetzt für diese Beratung zuständig.',
			'Öffnen Sie die Beratung im geschützten Bereich.'
		],
		cta: { label: 'Beratung öffnen', href: '{{requestUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'rueckmeldung': {
		subject: 'Neue Nachricht bei {{platformName}}',
		preheader: 'Bitte melden Sie sich an.',
		headline: 'Neue Rückmeldung im Fachaustausch',
		paragraphs: [
			'Im geschützten Fachaustausch zu einer Ihrer Beratungen liegt eine neue Rückmeldung.',
			'Den Inhalt sehen Sie verschlüsselt nach der Anmeldung.'
		],
		cta: { label: 'Rückmeldung lesen', href: '{{messageUrl}}' },
		footnote:
			'Der Fachaustausch ist für die ratsuchende Person nicht sichtbar.',
		assurance: staffAssurance,
		footer
	},

	'mitteilung': {
		subject: 'Sie haben eine neue Nachricht',
		preheader: 'Bitte melden Sie sich an.',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: { label: 'Zu {{platformName}}', href: '{{loginUrl}}' },
		assurance,
		footer
	},

	'mitteilung-beratung': {
		subject: 'Neue Nachricht bei {{platformName}}',
		preheader: 'Bitte melden Sie sich an.',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: { label: 'Zu {{platformName}}', href: '{{loginUrl}}' },
		assurance,
		footer
	},

	'addon-nachricht': {
		// Subject, body and the button label are an add-on's, checked and
		// filled in by UserService (contract oriso-addon/v1, notifications);
		// only the frame around them is this kit's. The URL is spelled out
		// under the button too: survey invitations must show the whole link
		// (delphi, DigiSucht Nachbefragung). Unlike the free-text invite it reaches
		// advice seekers and counsellors as an ordinary service mail: it shares
		// the new-message switch and carries the unsubscribe link.
		subject: '{{subject}}',
		preheader: '{{preheader}}',
		headline: '{{subject}}',
		paragraphs: [],
		authoredBody: { html: '{{bodyHtml}}', text: '{{bodyText}}' },
		cta: {
			label: '{{actionLabel}}',
			href: '{{actionUrl}}',
			fallbackHint: copyLinkHint
		},
		// The promise covers chat messages, not what an add-on such as a survey collects.
		withoutAssurance: true,
		footer
	},

	'konto-einrichten': {
		subject: 'Zugang zu {{platformName}} einrichten',
		preheader: 'Legen Sie Ihr eigenes Passwort fest.',
		headline: 'Ihr Konto ist bereits angelegt',
		paragraphs: [
			'Für Sie wurde bereits ein Konto auf {{platformName}} angelegt.',
			'Legen Sie über diesen Link Ihr eigenes Passwort fest. Melden Sie sich anschließend wie gewohnt an; die erforderlichen Sicherheitsprüfungen bleiben bestehen.'
		],
		panel: [{ label: 'Link gültig bis', value: '{{inviteExpiresAt}}' }],
		cta: { label: 'Passwort festlegen', href: '{{setupUrl}}' },
		footnote:
			'Wenn Sie diese Einrichtung nicht erwartet haben, verwenden Sie den Link nicht und wenden Sie sich an Ihre Administration.',
		dataNotice: accountSetupDataNotice,
		assurance: securityAssurance,
		footer: { ...securityFooter, offeredBy: platformOfferedBy }
	},

	'anmeldelink': {
		subject: 'Ihr Anmeldelink für {{platformName}}',
		preheader: 'Der Link gilt {{expiryMinutes}} Minuten.',
		headline: 'Ihr Anmeldelink',
		paragraphs: [
			'Mit diesem Link melden Sie sich ohne Passwort an.',
			'Der Link gilt {{expiryMinutes}} Minuten und funktioniert genau einmal.'
		],
		cta: { label: 'Jetzt anmelden', href: '{{loginUrl}}' },
		footnote:
			'Wenn Sie sich nicht anmelden wollten, ignorieren Sie diese E-Mail. Ohne den Link passiert nichts.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einmalcode': {
		subject: 'Ihr Einmalcode',
		preheader: 'Der Code gilt {{expiryMinutes}} Minuten.',
		headline: 'Ihr Einmalcode',
		paragraphs: ['Geben Sie diesen Code in {{platformName}} ein.'],
		code: { label: 'Code', value: '{{otpCode}}' },
		cta: { label: '{{platformName}} öffnen', href: '{{loginUrl}}' },
		// Also sent when someone sets up email two-factor login, so the copy
		// names no purpose and asks for no password change.
		footnote:
			'Wenn Sie diesen Code nicht angefordert haben, können Sie diese E-Mail ignorieren.',
		assurance: codeAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Diese E-Mail enthält einen Sicherheitscode und lässt sich nicht abbestellen. Bitte antworten Sie nicht darauf.'
		}
	},

	'einladung-traeger': {
		subject: 'Einladung: {{tenantName}} bei {{platformName}}',
		preheader: 'Richten Sie Ihren Zugang zur Administration ein.',
		headline: 'Willkommen bei {{platformName}}',
		paragraphs: [
			'Für {{tenantName}} wurde ein Zugang zur Administration von {{platformName}} eingerichtet.',
			'Über den Link legen Sie Ihr Passwort fest und schließen die Einrichtung ab.'
		],
		panel: [
			{ label: 'Träger', value: '{{tenantName}}' },
			{ label: 'Link gültig bis', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'Zugang einrichten', href: '{{inviteUrl}}' },
		footnote:
			'Wenn Sie diese Einladung nicht erwartet haben, melden Sie sich bitte bei der Person, die Sie eingeladen hat.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einladung-fachkraft': {
		subject: 'Einladung in die Beratung bei {{platformName}}',
		preheader: 'Richten Sie Ihren Zugang als Fachkraft ein.',
		headline: 'Sie wurden zur Beratung eingeladen',
		paragraphs: [
			'{{agencyName}} hat Sie als Fachkraft zu {{platformName}} eingeladen.',
			'Über den Link legen Sie Ihr Passwort fest und richten die Zwei-Faktor-Anmeldung ein.'
		],
		panel: [
			{ label: 'Beratungsstelle', value: '{{agencyName}}' },
			{ label: 'Link gültig bis', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'Zugang einrichten', href: '{{inviteUrl}}' },
		footnote:
			'Ohne Zwei-Faktor-Anmeldung ist kein Zugriff auf Beratungen möglich.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'avv-unterschrift': {
		subject: 'Vertragsunterlagen für {{tenantName}}',
		preheader: 'Die Vertragsunterlagen für {{tenantName}} liegen bereit.',
		headline: 'Die Vertragsunterlagen liegen zur Bestätigung bereit',
		paragraphs: [
			'Für {{tenantName}} wurden Vertragsunterlagen erstellt.',
			'Bitte prüfen Sie die Unterlagen und bestätigen Sie sie digital.'
		],
		panel: [
			{ label: 'Träger', value: '{{tenantName}}' },
			{ label: 'Bereitgestellt am', value: '{{dpaProvidedAt}}' },
			{ label: 'Zu bestätigen bis', value: '{{dpaExpiresAt}}' }
		],
		cta: {
			label: 'Vertrag öffnen',
			href: '{{dpaUrl}}',
			fallbackHint: copyLinkHint
		},
		footnote:
			'Ohne die Bestätigung der Vertragsunterlagen bleibt die Beratung für diesen Träger gesperrt.',
		assurance: legalAssurance,
		footer: legalFooter
	},

	'einladung-freitext': {
		// Subject and body are the operator's, filled in by UserService; only
		// the frame around them is this kit's.
		subject: '{{subject}}',
		preheader: '{{preheader}}',
		headline: '{{subject}}',
		paragraphs: [],
		authoredBody: { html: '{{bodyHtml}}', text: '{{bodyText}}' },
		actionSlot: '{{ctaBlock}}',
		// Both depend on whether the mail has an action, which only the sender
		// knows: with one, UserService fills the "never pass this link on"
		// line and the invitation note; without one (a plain notice such as
		// "contract signed") the line is dropped and the note is neutral.
		// US#1029: UserService fills this with the notice below for an
		// invitation only; a plain notice in this frame gets nothing.
		dataNotice: inviteDataNotice,
		dataNoticeSlot: '{{dataNoticeBlock}}',
		assuranceSlot: '{{assuranceBlock}}',
		footer: {
			...securityFooter,
			offeredBy: platformOfferedBy,
			automatedNote: '{{footerNote}}'
		}
	},

	'team-aenderung': {
		subject: 'Änderung in Ihrem Team',
		preheader: 'Ihre Zuständigkeiten haben sich geändert.',
		headline: 'Es hat sich etwas in Ihrem Team geändert',
		paragraphs: [
			'{{teamChangeStatement}}',
			'Was das für Ihre Zuständigkeiten bedeutet, sehen Sie im Beratungsbereich.'
		],
		panel: [
			{ label: 'Vorgang', value: '{{caseReference}}' },
			{ label: 'Geändert am', value: '{{teamChangedAt}}' }
		],
		cta: { label: 'Zum Beratungsbereich', href: '{{appUrl}}' },
		footnote:
			'Ob diese Benachrichtigung verschickt wird, entscheidet Ihr Träger.',
		assurance: staffAssurance,
		footer
	},

	'smtp-test': {
		subject: 'SMTP-Test erfolgreich',
		preheader: 'Der Versand über {{smtpHost}} funktioniert.',
		headline: 'Der SMTP-Test ist angekommen',
		paragraphs: [
			'Wenn Sie diese E-Mail lesen, funktioniert der Versand über die hinterlegten SMTP-Daten.'
		],
		panel: [
			{ label: 'Server', value: '{{smtpHost}}' },
			{ label: 'Absender', value: '{{smtpFrom}}' },
			{ label: 'Gesendet', value: '{{sentAt}}' }
		],
		cta: { label: 'Zur Administration', href: '{{appUrl}}' },
		footnote:
			'Diese E-Mail wird nur auf Anforderung aus der Administration versendet.',
		assurance: staffAssurance,
		footer
	},

	'email-geaendert': {
		wrapLongTokens: true,
		subject: 'Ihre E-Mail-Adresse wurde geändert',
		preheader: 'Die Änderung ist ab sofort aktiv.',
		headline: 'Ihre E-Mail-Adresse wurde geändert',
		paragraphs: [
			'Die E-Mail-Adresse für den Zugang {{username}} wurde geändert. Ab sofort gehen Benachrichtigungen an diese Adresse.',
			'Wenn Sie das nicht waren, ändern Sie bitte sofort Ihr Passwort.'
		],
		cta: { label: 'Zum Profil', href: '{{appUrl}}' },
		assurance: accountAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Diese E-Mail informiert Sie über eine Änderung Ihrer E-Mail-Adresse und lässt sich nicht abbestellen. Bitte antworten Sie nicht darauf.'
		}
	},
	'anruf-erinnerung': {
		subject: 'Eine Sitzung beginnt bald',
		preheader: 'Melden Sie sich an, um die Details zu sehen.',
		headline: 'Ihre Sitzung beginnt bald',
		paragraphs: [
			'Eine geplante Audio- oder Videositzung beginnt bald. Alle weiteren Angaben sehen Sie geschützt nach der Anmeldung.'
		],
		cta: { label: 'Sitzung öffnen', href: '{{callUrl}}' },
		footnote:
			'Diese E-Mail enthält bewusst weder Thema noch Namen oder Teilnehmende.',
		assurance,
		footer
	},

	'anruf-einladung': {
		subject: 'Sie wurden zu einer Sitzung eingeladen',
		preheader: 'Die Einladung liegt geschützt in Ihrem Zugang bereit.',
		headline: 'Neue Einladung',
		paragraphs: [
			'Sie wurden zu einer Audio- oder Videositzung eingeladen. Die Einzelheiten sehen Sie geschützt nach der Anmeldung.'
		],
		cta: { label: 'Einladung ansehen', href: '{{callUrl}}' },
		footnote:
			'Diese E-Mail enthält bewusst weder Thema noch Namen oder Teilnehmende.',
		assurance,
		footer
	},

	'anruf-verpasst': {
		subject: 'Sie haben einen Anruf verpasst',
		preheader: 'Melden Sie sich an, um den geschützten Verlauf zu öffnen.',
		headline: 'Verpasster Anruf',
		paragraphs: [
			'Während Ihrer Abwesenheit hat ein Audio- oder Videoanruf stattgefunden. Weitere Angaben sehen Sie geschützt nach der Anmeldung.'
		],
		cta: { label: 'Geschützten Verlauf öffnen', href: '{{callUrl}}' },
		footnote:
			'Diese E-Mail enthält bewusst weder Thema noch Namen oder Teilnehmende.',
		assurance,
		footer
	},

	// A colleague proposes a new time for one of the recipient's appointments
	// (calendar, ADR-032). Names only the proposing counsellor, never the
	// advice seeker or anything from the conversation.
	'calendar-move-proposal': {
		subject: 'Vorschlag: Termin verschieben',
		preheader:
			'{{proposerName}} schlägt eine neue Zeit für einen Ihrer Termine vor.',
		headline: 'Vorschlag: Termin verschieben',
		paragraphs: [
			'{{proposerName}} schlägt vor, einen Ihrer Termine zu verschieben. Den bisherigen und den vorgeschlagenen Zeitpunkt sehen Sie nach der Anmeldung im Kalender.',
			'Sie können den Vorschlag im Kalender annehmen oder ablehnen. Bis dahin bleibt der Termin, wo er ist.'
		],
		cta: { label: 'Im Kalender ansehen', href: '{{calendarUrl}}' },
		assurance: staffAssurance,
		footer
	},

	// Once a year, the counselling-centre admin's list of counsellors whose
	// absence has no end date (#2500). Names counsellors only, never an
	// advice seeker; UserService builds the rows from the absence-row fragment.
	'absence-yearly-check': {
		subject: 'Fachkräfte mit einer Abwesenheit ohne Enddatum',
		preheader:
			'Abwesenheiten ohne Enddatum in Ihrer Beratungsstelle: {{absentCount}}.',
		headline: 'Abwesenheiten ohne Enddatum',
		paragraphs: [
			'Einmal im Jahr listen wir die Fachkräfte Ihrer Beratungsstelle auf, deren Abwesenheit kein Enddatum hat. Bitte prüfen Sie, ob ihr Konto deaktiviert oder gelöscht werden soll.'
		],
		listSlot: {
			header: ['Fachkraft', 'Abwesend seit'],
			html: '{{absentCounsellorRowsHtml}}',
			text: '{{absentCounsellorRowsText}}'
		},
		cta: { label: 'Fachkräfte im Admin öffnen', href: '{{adminUrl}}' },
		footnote:
			'Eine Abwesenheit ohne Datum verlängert sich jeden Montag um eine Woche, bis sie beendet wird.',
		assurance: staffAssurance,
		footer
	}
};
