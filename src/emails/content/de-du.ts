/**
 * German, informal address ("du"). The tone used by youth counselling and by
 * Träger who address their clients informally.
 *
 * Same structure as `de-sie`, same anonymity rules — only the address form and
 * the phrasing change.
 */

import { EmailContent } from '../kit/emailTemplate';
import { EmailId } from './emailCatalogue';
import { selfHelpAppointmentContent } from './selfHelpAppointments';

/** Lead-in for a URL spelled out under a button, for mail clients that break the button. */
const copyLinkHint =
	'Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:';

const footer = {
	offeredBy: '{{platformName}} ist ein Angebot von {{orgName}}.',
	links: [
		{ label: 'Einstellungen', href: '{{settingsUrl}}' },
		{ label: 'Datenschutz', href: '{{privacyUrl}}' },
		{ label: 'Impressum', href: '{{imprintUrl}}' },
		{ label: 'Benachrichtigungen abbestellen', href: '{{unsubscribeUrl}}' }
	],
	automatedNote:
		'Diese E-Mail wurde automatisch versendet. Bitte antworte nicht darauf.'
};

const assurance =
	'Deine Nachrichten sind Ende-zu-Ende verschlüsselt. Niemand außer dir und deiner Beratung kann sie lesen – auch wir nicht.';

/** See `de-sie` — same rule, informal address. */
const securityFooter = {
	offeredBy: '{{platformName}} ist ein Angebot von {{orgName}}.',
	links: [
		{ label: 'Datenschutz', href: '{{privacyUrl}}' },
		{ label: 'Impressum', href: '{{imprintUrl}}' }
	],
	automatedNote:
		'Diese E-Mail gehört zur Anmeldung und lässt sich nicht abbestellen. Bitte antworte nicht darauf.'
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
		'Diese E-Mail gehört zum Vertragsverhältnis und lässt sich nicht abbestellen. Bitte antworte nicht darauf.'
};

const staffAssurance =
	'Inhalte aus Beratungen stehen nie in einer E-Mail. Du siehst sie ausschließlich verschlüsselt nach der Anmeldung.';

const securityAssurance =
	'Wir fragen dich nie per E-Mail nach deinem Passwort. Gib diesen Link an niemanden weiter.';

/**
 * Data-protection notice for invitees (US#1029), Art. 14 GDPR / § 16 KDG.
 * PROVISIONAL, pending legal review (Daniel): Frank chose to ship this draft
 * on 10 Dec 2026. This constant is the one place to swap the wording for
 * this language; a tone variant of the German source.
 */
const inviteDataNotice = {
	heading: 'Hinweis zum Datenschutz (Art. 14 DSGVO / § 16 KDG)',
	text: '{{dataControllerName}} hat uns deinen Namen und deine dienstliche E-Mail-Adresse übermittelt, damit du ein Konto auf {{offeringName}} erhältst. Verantwortlich für diese Verarbeitung ist {{dataControllerName}}. Wir nutzen die Daten nur, um dir diese Einladung zu senden und dein Konto einzurichten. Nimmst du die Einladung nicht an, werden die Einladungsdaten 90 Tage nach Ablauf gelöscht. Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Widerspruch sowie das Recht, dich bei der zuständigen Datenschutzaufsicht zu beschweren.',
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
	text: '{{dataControllerName}} hat uns deinen Namen und deine dienstliche E-Mail-Adresse übermittelt, damit du ein Konto auf {{offeringName}} erhältst. Verantwortlich für diese Verarbeitung ist {{dataControllerName}}. Wir nutzen die Daten, um dir diese E-Mail zu senden und dein Konto bereitzustellen. Wie lange sie gespeichert werden, steht in der Datenschutzerklärung. Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Widerspruch sowie das Recht, dich bei der zuständigen Datenschutzaufsicht zu beschweren.'
};

const codeAssurance =
	'Wir fragen dich nie per E-Mail nach deinem Passwort. Gib diesen Code an niemanden weiter.';

const accountAssurance =
	'Wir fragen dich nie per E-Mail nach deinem Passwort. Änderungen an deinem Zugang melden wir dir immer.';

// "zwischen … und" takes the dative, so the Träger has its own placeholder
// here: a sender without a Träger name fills "deiner Organisation".
const legalAssurance =
	'Diese E-Mail gehört zum Vertragsverhältnis zwischen {{orgName}} und {{tenantNameDative}}.';

export const deDu: Record<EmailId, EmailContent> = {
	...selfHelpAppointmentContent('de-du', footer, assurance, staffAssurance),
	'neue-nachricht': {
		subject: 'Du hast eine neue Nachricht',
		preheader:
			'In deiner Beratung liegt eine neue Nachricht für dich bereit.',
		headline: 'Du hast eine neue Nachricht',
		paragraphs: [
			'In deiner Beratung bei {{platformName}} liegt eine neue Nachricht für dich bereit.',
			'Aus Datenschutzgründen zeigen wir hier weder Inhalt noch Namen. Du liest die Nachricht verschlüsselt nach der Anmeldung.'
		],
		cta: { label: 'Zur Nachricht', href: '{{messageUrl}}' },
		footnote:
			'Du musst nicht sofort antworten. Die Nachricht bleibt in deinem Postfach, solange du sie brauchst.',
		assurance,
		footer
	},

	'neue-nachricht-beratung': {
		subject: 'Neue Nachricht bei {{platformName}}',
		preheader: 'Bitte melde dich an.',
		headline: 'Eine neue Nachricht für dich',
		paragraphs: [
			'In einer deiner Beratungen liegt eine neue Nachricht vor.',
			'Melde dich an, um die Nachricht im geschützten Bereich zu lesen.'
		],
		cta: { label: 'Nachricht öffnen', href: '{{messageUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'willkommen': {
		subject: 'Willkommen bei {{platformName}}',
		preheader: 'Dein anonymer Zugang ist eingerichtet – so geht es weiter.',
		headline: 'Dein Zugang ist eingerichtet',
		paragraphs: [
			'Du hast dich anonym bei {{platformName}} registriert. Schön, dass du da bist.',
			'Bitte bewahre deinen Benutzernamen gut auf. Aus Datenschutzgründen können wir ihn nicht wiederherstellen.'
		],
		panel: [{ label: 'Benutzername', value: '{{username}}' }],
		cta: { label: 'Zur Beratung anmelden', href: '{{loginUrl}}' },
		footnote:
			'Deine Beraterin oder dein Berater antwortet innerhalb von 2 Werktagen.',
		assurance,
		footer
	},

	'passwort-zuruecksetzen': {
		subject: 'Neues Passwort festlegen',
		preheader: 'Der Link ist {{expiryHours}} Stunden gültig.',
		headline: 'Neues Passwort festlegen',
		paragraphs: [
			'Du hast ein neues Passwort für deinen Zugang bei {{platformName}} angefordert.',
			'Der Link ist {{expiryHours}} Stunden gültig und lässt sich nur einmal verwenden.'
		],
		cta: { label: 'Passwort neu setzen', href: '{{resetUrl}}' },
		footnote:
			'Wenn du das nicht angefordert hast, ignoriere diese E-Mail einfach. Dein Passwort bleibt dann unverändert.',
		assurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Diese E-Mail gehört zum Zurücksetzen deines Passworts und lässt sich nicht abbestellen. Bitte antworte nicht darauf.'
		}
	},

	'termin': {
		subject: 'Dein Termin ist bestätigt',
		preheader: 'Datum, Uhrzeit und Ort siehst du nach der Anmeldung.',
		headline: 'Dein Termin ist bestätigt',
		paragraphs: [
			'Wir haben deinen Termin notiert. Datum, Uhrzeit und Ort siehst du, wenn du dich anmeldest.'
		],
		cta: { label: 'Termin ansehen', href: '{{appointmentUrl}}' },
		footnote:
			'Du erhältst 24 Stunden vorher eine Erinnerung. Absagen ist jederzeit möglich.',
		assurance,
		footer
	},

	'beraterin-kontakt': {
		subject: 'So erreichst du deine Beratung',
		preheader: 'Kontaktdaten deiner Beratung auf einen Blick.',
		headline: 'So erreichst du deine Beratung',
		paragraphs: [
			'Du hast die Kontaktdaten deiner Beratung angefordert. Die verfügbaren Kontaktwege findest du unten.'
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
		preheader: 'Eine neue Anfrage wartet auf dich.',
		headline: 'Eine neue Anfrage wartet auf dich',
		paragraphs: [
			'Dir wurde eine neue Beratungsanfrage zugewiesen. Die Details siehst du nach der Anmeldung im Beratungsbereich.'
		],
		panel: [
			{ label: 'Thema', value: '{{requestTopic}}' },
			{ label: 'Postleitzahl', value: '{{requestPostcode}}' },
			{ label: 'Eingang', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Anfrage öffnen', href: '{{requestUrl}}' },
		footnote: 'Bitte nimm die Anfrage innerhalb von 2 Werktagen an.',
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
			'Danach kannst du wie gewohnt weiterschreiben.'
		],
		cta: { label: 'Statusseite ansehen', href: '{{statusUrl}}' },
		footnote: 'Bereits geschriebene Nachrichten gehen nicht verloren.',
		assurance,
		footer
	},

	'neue-anfrage': {
		subject: 'Neue Anfrage in deiner Beratungsstelle',
		preheader: 'Eine Anfrage wartet auf Annahme.',
		headline: 'Eine neue Anfrage ist da',
		paragraphs: [
			'In deiner Beratungsstelle ist eine neue Beratungsanfrage eingegangen. Sie ist noch niemandem zugewiesen.',
			'Wer sie annimmt, übernimmt die Beratung.'
		],
		panel: [
			{ label: 'Thema', value: '{{requestTopic}}' },
			{ label: 'Postleitzahl', value: '{{requestPostcode}}' },
			{ label: 'Eingang', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Anfrage ansehen', href: '{{requestUrl}}' },
		footnote: 'Bitte nimm die Anfrage innerhalb von 2 Werktagen an.',
		assurance: staffAssurance,
		footer
	},

	'direkte-anfrage': {
		subject: 'Eine Anfrage richtet sich direkt an dich',
		preheader: 'Diese Anfrage wurde für dich geschrieben.',
		headline: 'Eine Anfrage richtet sich direkt an dich',
		paragraphs: [
			'Eine ratsuchende Person hat sich beim Schreiben der Anfrage ausdrücklich für dich entschieden.',
			'Wenn du die Anfrage nicht übernehmen kannst, gib sie bitte an die Beratungsstelle zurück, damit sie nicht liegen bleibt.'
		],
		panel: [
			{ label: 'Thema', value: '{{requestTopic}}' },
			{ label: 'Eingang', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Anfrage öffnen', href: '{{requestUrl}}' },
		footnote: 'Bitte antworte innerhalb von 2 Werktagen.',
		assurance: staffAssurance,
		footer
	},

	'tagesuebersicht': {
		subject: 'Deine Tagesübersicht',
		preheader: 'Offene Anfragen in deiner Beratungsstelle.',
		headline: 'Deine Tagesübersicht',
		paragraphs: [
			'In deiner Beratungsstelle warten offene Anfragen auf Annahme.'
		],
		panel: [
			{ label: 'Offene Anfragen', value: '{{openRequestCount}}' },
			{ label: 'Längste Wartezeit', value: '{{oldestRequestAge}}' },
			{ label: 'Stand', value: '{{digestGeneratedAt}}' }
		],
		cta: { label: 'Anfragen ansehen', href: '{{requestUrl}}' },
		footnote:
			'Diese Übersicht kommt einmal täglich. Du kannst sie in den Einstellungen abbestellen.',
		assurance: staffAssurance,
		footer
	},

	'einsicht-angefragt': {
		subject: 'Neue Benachrichtigung',
		preheader: 'Bitte melde dich an.',
		headline: 'Eine Anfrage zu deiner Beratung',
		paragraphs: [
			'Eine weitere Fachkraft Deiner Beratungsstelle bittet um Deine Zustimmung zu einer zeitlich begrenzten Einsichtnahme.',
			'Prüfe die Anfrage im geschützten Bereich. Deine bisherige Fachkraft bleibt für Deine Beratung zuständig.'
		],
		cta: { label: 'Anfrage prüfen', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-angefragt': {
		subject: 'Neue Benachrichtigung',
		preheader: 'Bitte melde dich an.',
		headline: 'Eine Anfrage zu deiner Beratung',
		paragraphs: [
			'Eine Beratungsperson bittet um deine Zustimmung zu einer Änderung deiner Beratung.',
			'Melde dich an, um die Anfrage im geschützten Bereich zu prüfen.'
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
			'Du bist jetzt für diese Beratung zuständig.',
			'Öffne die Beratung im geschützten Bereich.'
		],
		cta: { label: 'Beratung öffnen', href: '{{requestUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'rueckmeldung': {
		subject: 'Neue Nachricht bei {{platformName}}',
		preheader: 'Bitte melde dich an.',
		headline: 'Neue Rückmeldung im Fachaustausch',
		paragraphs: [
			'Im geschützten Fachaustausch zu einer deiner Beratungen liegt eine neue Rückmeldung.',
			'Den Inhalt siehst du verschlüsselt nach der Anmeldung.'
		],
		cta: { label: 'Rückmeldung lesen', href: '{{messageUrl}}' },
		footnote:
			'Der Fachaustausch ist für die ratsuchende Person nicht sichtbar.',
		assurance: staffAssurance,
		footer
	},

	'mitteilung': {
		subject: 'Du hast eine neue Nachricht',
		preheader: 'Bitte melde dich an.',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: { label: 'Zu {{platformName}}', href: '{{loginUrl}}' },
		assurance,
		footer
	},

	'mitteilung-beratung': {
		subject: 'Neue Nachricht bei {{platformName}}',
		preheader: 'Bitte melde dich an.',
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
		preheader: 'Lege dein eigenes Passwort fest.',
		headline: 'Dein Konto ist bereits angelegt',
		paragraphs: [
			'Für dich wurde bereits ein Konto auf {{platformName}} angelegt.',
			'Lege über diesen Link dein eigenes Passwort fest. Melde dich anschließend wie gewohnt an; die erforderlichen Sicherheitsprüfungen bleiben bestehen.'
		],
		panel: [{ label: 'Link gültig bis', value: '{{inviteExpiresAt}}' }],
		cta: { label: 'Passwort festlegen', href: '{{setupUrl}}' },
		footnote:
			'Wenn du diese Einrichtung nicht erwartet hast, verwende den Link nicht und wende dich an deine Administration.',
		dataNotice: accountSetupDataNotice,
		assurance: securityAssurance,
		footer: { ...securityFooter, offeredBy: platformOfferedBy }
	},

	'anmeldelink': {
		subject: 'Dein Anmeldelink für {{platformName}}',
		preheader: 'Der Link gilt {{expiryMinutes}} Minuten.',
		headline: 'Dein Anmeldelink',
		paragraphs: [
			'Mit diesem Link meldest du dich ohne Passwort an.',
			'Der Link gilt {{expiryMinutes}} Minuten und funktioniert genau einmal.'
		],
		cta: { label: 'Jetzt anmelden', href: '{{loginUrl}}' },
		footnote:
			'Wenn du dich nicht anmelden wolltest, ignorier diese E-Mail. Ohne den Link passiert nichts.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einmalcode': {
		subject: 'Dein Einmalcode',
		preheader: 'Der Code gilt {{expiryMinutes}} Minuten.',
		headline: 'Dein Einmalcode',
		paragraphs: ['Gib diesen Code in {{platformName}} ein.'],
		code: { label: 'Code', value: '{{otpCode}}' },
		cta: { label: '{{platformName}} öffnen', href: '{{loginUrl}}' },
		footnote:
			'Wenn du diesen Code nicht angefordert hast, kannst du diese E-Mail ignorieren.',
		assurance: codeAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Diese E-Mail enthält einen Sicherheitscode und lässt sich nicht abbestellen. Bitte antworte nicht darauf.'
		}
	},

	'einladung-traeger': {
		subject: 'Einladung: {{tenantName}} bei {{platformName}}',
		preheader: 'Richte deinen Zugang zur Administration ein.',
		headline: 'Willkommen bei {{platformName}}',
		paragraphs: [
			'Für {{tenantName}} wurde ein Zugang zur Administration von {{platformName}} eingerichtet.',
			'Über den Link legst du dein Passwort fest und schließt die Einrichtung ab.'
		],
		panel: [
			{ label: 'Träger', value: '{{tenantName}}' },
			{ label: 'Link gültig bis', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'Zugang einrichten', href: '{{inviteUrl}}' },
		footnote:
			'Wenn du diese Einladung nicht erwartet hast, meld dich bitte bei der Person, die dich eingeladen hat.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einladung-fachkraft': {
		subject: 'Einladung in die Beratung bei {{platformName}}',
		preheader: 'Richte deinen Zugang als Fachkraft ein.',
		headline: 'Du wurdest zur Beratung eingeladen',
		paragraphs: [
			'{{agencyName}} hat dich als Fachkraft zu {{platformName}} eingeladen.',
			'Über den Link legst du dein Passwort fest und richtest die Zwei-Faktor-Anmeldung ein.'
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
			'Bitte prüf die Unterlagen und bestätige sie digital.'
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
		subject: 'Änderung in deinem Team',
		preheader: 'Deine Zuständigkeiten haben sich geändert.',
		headline: 'Es hat sich etwas in deinem Team geändert',
		paragraphs: [
			'{{teamChangeStatement}}',
			'Was das für deine Zuständigkeiten bedeutet, siehst du im Beratungsbereich.'
		],
		panel: [
			{ label: 'Vorgang', value: '{{caseReference}}' },
			{ label: 'Geändert am', value: '{{teamChangedAt}}' }
		],
		cta: { label: 'Zum Beratungsbereich', href: '{{appUrl}}' },
		footnote:
			'Ob diese Benachrichtigung verschickt wird, entscheidet dein Träger.',
		assurance: staffAssurance,
		footer
	},

	'smtp-test': {
		subject: 'SMTP-Test erfolgreich',
		preheader: 'Der Versand über {{smtpHost}} funktioniert.',
		headline: 'Der SMTP-Test ist angekommen',
		paragraphs: [
			'Wenn du diese E-Mail liest, funktioniert der Versand über die hinterlegten SMTP-Daten.'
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
		subject: 'Deine E-Mail-Adresse wurde geändert',
		preheader: 'Die Änderung ist ab sofort aktiv.',
		headline: 'Deine E-Mail-Adresse wurde geändert',
		paragraphs: [
			'Die E-Mail-Adresse für den Zugang {{username}} wurde geändert. Ab sofort gehen Benachrichtigungen an diese Adresse.',
			'Wenn du das nicht warst, ändere bitte sofort dein Passwort.'
		],
		cta: { label: 'Zum Profil', href: '{{appUrl}}' },
		assurance: accountAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Diese E-Mail informiert dich über eine Änderung deiner E-Mail-Adresse und lässt sich nicht abbestellen. Bitte antworte nicht darauf.'
		}
	},
	'anruf-erinnerung': {
		subject: 'Eine Sitzung beginnt bald',
		preheader: 'Melde dich an, um die Details zu sehen.',
		headline: 'Deine Sitzung beginnt bald',
		paragraphs: [
			'Eine geplante Audio- oder Videositzung beginnt bald. Alle weiteren Angaben siehst du geschützt nach der Anmeldung.'
		],
		cta: { label: 'Sitzung öffnen', href: '{{callUrl}}' },
		footnote:
			'Diese E-Mail enthält bewusst weder Thema noch Namen oder Teilnehmende.',
		assurance,
		footer
	},

	'anruf-einladung': {
		subject: 'Du wurdest zu einer Sitzung eingeladen',
		preheader: 'Die Einladung liegt geschützt in deinem Zugang bereit.',
		headline: 'Neue Einladung',
		paragraphs: [
			'Du wurdest zu einer Audio- oder Videositzung eingeladen. Die Einzelheiten siehst du geschützt nach der Anmeldung.'
		],
		cta: { label: 'Einladung ansehen', href: '{{callUrl}}' },
		footnote:
			'Diese E-Mail enthält bewusst weder Thema noch Namen oder Teilnehmende.',
		assurance,
		footer
	},

	'anruf-verpasst': {
		subject: 'Du hast einen Anruf verpasst',
		preheader: 'Melde dich an, um den geschützten Verlauf zu öffnen.',
		headline: 'Verpasster Anruf',
		paragraphs: [
			'Während deiner Abwesenheit hat ein Audio- oder Videoanruf stattgefunden. Weitere Angaben siehst du geschützt nach der Anmeldung.'
		],
		cta: { label: 'Geschützten Verlauf öffnen', href: '{{callUrl}}' },
		footnote:
			'Diese E-Mail enthält bewusst weder Thema noch Namen oder Teilnehmende.',
		assurance,
		footer
	},

	'calendar-move-proposal': {
		subject: 'Vorschlag: Termin verschieben',
		preheader:
			'{{proposerName}} schlägt eine neue Zeit für einen deiner Termine vor.',
		headline: 'Vorschlag: Termin verschieben',
		paragraphs: [
			'{{proposerName}} schlägt vor, einen deiner Termine zu verschieben. Den bisherigen und den vorgeschlagenen Zeitpunkt siehst du nach der Anmeldung im Kalender.',
			'Du kannst den Vorschlag im Kalender annehmen oder ablehnen. Bis dahin bleibt der Termin, wo er ist.'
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
			'Abwesenheiten ohne Enddatum in deiner Beratungsstelle: {{absentCount}}.',
		headline: 'Abwesenheiten ohne Enddatum',
		paragraphs: [
			'Einmal im Jahr listen wir die Fachkräfte deiner Beratungsstelle auf, deren Abwesenheit kein Enddatum hat. Bitte prüfe, ob ihr Konto deaktiviert oder gelöscht werden soll.'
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
