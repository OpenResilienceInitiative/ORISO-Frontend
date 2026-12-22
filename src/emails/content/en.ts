/**
 * English. Used for tenants that offer counselling in English and as the
 * English variant. An unknown recipient language is a configuration error.
 */

import { EmailContent } from '../kit/emailTemplate';
import { EmailId } from './emailCatalogue';
import { selfHelpAppointmentContent } from './selfHelpAppointments';

/** Lead-in for a URL spelled out under a button, for mail clients that break the button. */
const copyLinkHint =
	'If the button does not work, copy this link into your browser:';

const footer = {
	offeredBy: '{{platformName}} is a service provided by {{orgName}}.',
	links: [
		{ label: 'Settings', href: '{{settingsUrl}}' },
		{ label: 'Privacy', href: '{{privacyUrl}}' },
		{ label: 'Imprint', href: '{{imprintUrl}}' },
		{ label: 'Unsubscribe from notifications', href: '{{unsubscribeUrl}}' }
	],
	automatedNote:
		'This email was sent automatically. Please do not reply to it.'
};

const assurance =
	'Your messages are encrypted end-to-end. Nobody but you and your counselling service can read them – not even us.';

/** See `de-sie` — no unsubscribe link, because nothing switches these off. */
const securityFooter = {
	offeredBy: '{{platformName}} is a service provided by {{orgName}}.',
	links: [
		{ label: 'Privacy', href: '{{privacyUrl}}' },
		{ label: 'Imprint', href: '{{imprintUrl}}' }
	],
	automatedNote:
		'This email is part of signing in and cannot be unsubscribed from. Please do not reply to it.'
};

// The Träger may brand the header (`platformName`) and overlay the sender block
// (`orgName`); the offered-by line names the platform and its operator, so it
// takes `offeringName` and `operatorName`, which no sender overlays.
const platformOfferedBy =
	'{{offeringName}} is a service provided by {{operatorName}}.';

const legalFooter = {
	...securityFooter,
	offeredBy: platformOfferedBy,
	automatedNote:
		'This email is part of the contractual relationship and cannot be unsubscribed from. Please do not reply to it.'
};

const staffAssurance =
	'Counselling content never appears in an email. You only ever see it encrypted, after signing in.';

const securityAssurance =
	'We will never ask for your password by email. Do not pass this link on to anyone.';

/**
 * Data-protection notice for invitees (US#1029), Art. 14 GDPR / § 16 KDG.
 * PROVISIONAL, pending legal review (Daniel): Frank chose to ship this draft
 * on 10 Dec 2026. This constant is the one place to swap the wording for
 * this language; translated from the German source; pending human language review.
 */
const inviteDataNotice = {
	heading: 'Data protection notice (Art. 14 GDPR / § 16 KDG)',
	text: '{{dataControllerName}} gave us your name and work email address so that you can get an account on {{offeringName}}. {{dataControllerName}} is responsible for this processing. We use this data only to send you this invitation and to set up your account. If you do not accept the invitation, the invitation data is deleted 90 days after it expires. You have the right of access, rectification, erasure, restriction of processing and objection, and the right to lodge a complaint with the competent data protection supervisory authority.',
	link: {
		href: '{{privacyUrl}}',
		label: 'More in the privacy policy'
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
	text: '{{dataControllerName}} gave us your name and work email address so that you can get an account on {{offeringName}}. {{dataControllerName}} is responsible for this processing. We use this data to send you this email and to provide your account. How long it is stored is set out in the privacy policy. You have the right of access, rectification, erasure, restriction of processing and objection, and the right to lodge a complaint with the competent data protection supervisory authority.'
};

const codeAssurance =
	'We will never ask for your password by email. Do not pass this code on to anyone.';

const accountAssurance =
	'We will never ask for your password by email. We always tell you when your account changes.';

const legalAssurance =
	'This email is part of the contractual relationship between {{orgName}} and {{tenantNameDative}}.';

export const en: Record<EmailId, EmailContent> = {
	...selfHelpAppointmentContent('en', footer, assurance, staffAssurance),
	'neue-nachricht': {
		subject: 'You have a new message',
		preheader: 'A new message is waiting for you in your counselling.',
		headline: 'You have a new message',
		paragraphs: [
			'A new message is waiting for you in your counselling at {{platformName}}.',
			'For privacy reasons we show neither content nor names here. You can read the message, encrypted, once you sign in.'
		],
		cta: { label: 'Go to the message', href: '{{messageUrl}}' },
		footnote:
			'You do not have to reply straight away. The message stays in your inbox as long as you need it.',
		assurance,
		footer
	},

	'neue-nachricht-beratung': {
		subject: 'New message at {{platformName}}',
		preheader: 'Please sign in.',
		headline: 'A new message for you',
		paragraphs: [
			'There is a new message in one of your counselling cases.',
			'Sign in to read the message in the secure counselling area.'
		],
		cta: { label: 'Open message', href: '{{messageUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'willkommen': {
		subject: 'Welcome to {{platformName}}',
		preheader:
			'Your anonymous account is ready – here is what happens next.',
		headline: 'Your account is ready',
		paragraphs: [
			'You have registered anonymously with {{platformName}}. We are glad you are here.',
			'Please keep your username safe. For privacy reasons we cannot recover it.'
		],
		panel: [{ label: 'Username', value: '{{username}}' }],
		cta: { label: 'Sign in to your counselling', href: '{{loginUrl}}' },
		footnote: 'Your advisor will respond within 2 working days.',
		assurance,
		footer
	},

	'passwort-zuruecksetzen': {
		subject: 'Set a new password',
		preheader: 'The link is valid for {{expiryHours}} hours.',
		headline: 'Set a new password',
		paragraphs: [
			'You asked for a new password for your account at {{platformName}}.',
			'The link is valid for {{expiryHours}} hours and can only be used once.'
		],
		cta: { label: 'Set a new password', href: '{{resetUrl}}' },
		footnote:
			'If you did not ask for this, simply ignore this email. Your password stays unchanged.',
		assurance,
		footer: {
			...securityFooter,
			automatedNote:
				'This email is for resetting your password and cannot be unsubscribed from. Please do not reply to it.'
		}
	},

	'termin': {
		subject: 'Your appointment is confirmed',
		preheader: 'Sign in to see the date, time and place.',
		headline: 'Your appointment is confirmed',
		paragraphs: [
			'We have noted your appointment. Sign in to see the date, time and place.'
		],
		cta: { label: 'View appointment', href: '{{appointmentUrl}}' },
		footnote:
			'You will get a reminder 24 hours beforehand. You can cancel at any time.',
		assurance,
		footer
	},

	'beraterin-kontakt': {
		subject: 'How to reach your counselling service',
		preheader: 'Your counselling service’s contact details at a glance.',
		headline: 'How to reach your counselling service',
		paragraphs: [
			'You requested your counselling service’s contact details. The available ways to get in touch are below.'
		],
		panel: [
			{ label: 'Service', value: '{{consultantName}}' },
			{ label: 'Direct line', value: '{{consultantPhone}}' },
			{ label: 'Phone hours', value: '{{consultantHours}}' },
			{ label: 'Email', value: '{{consultantEmail}}' }
		],
		cta: { label: 'Go to the protected chat', href: '{{messageUrl}}' },
		assurance,
		footer
	},

	'anfrage-zugewiesen': {
		subject: 'New counselling request',
		preheader: 'A new request is waiting for you.',
		headline: 'A new request is waiting for you',
		paragraphs: [
			'A new counselling request has been assigned to you. You will see the details after signing in.'
		],
		panel: [
			{ label: 'Topic', value: '{{requestTopic}}' },
			{ label: 'Postcode', value: '{{requestPostcode}}' },
			{ label: 'Received', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Open request', href: '{{requestUrl}}' },
		footnote: 'Please accept the request within 2 working days.',
		assurance,
		footer
	},

	'systemhinweis': {
		subject: 'Scheduled maintenance on {{maintenanceDate}}',
		preheader:
			'Unavailable from {{maintenanceStart}} to {{maintenanceEnd}}.',
		headline: 'A short maintenance break',
		paragraphs: [
			'On {{maintenanceDate}}, {{platformName}} will be unavailable between {{maintenanceStart}} and {{maintenanceEnd}}.',
			'After that you can carry on writing as usual.'
		],
		cta: { label: 'View status page', href: '{{statusUrl}}' },
		footnote: 'Messages you have already written will not be lost.',
		assurance,
		footer
	},

	'neue-anfrage': {
		subject: 'New enquiry at your counselling service',
		preheader: 'An enquiry is waiting to be accepted.',
		headline: 'A new enquiry has arrived',
		paragraphs: [
			'A new counselling enquiry has arrived at your counselling service. It has not been assigned to anyone yet.',
			'Whoever accepts it takes on the counselling.'
		],
		panel: [
			{ label: 'Topic', value: '{{requestTopic}}' },
			{ label: 'Postcode', value: '{{requestPostcode}}' },
			{ label: 'Received', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'View enquiry', href: '{{requestUrl}}' },
		footnote: 'Please accept the enquiry within 2 working days.',
		assurance: staffAssurance,
		footer
	},

	'direkte-anfrage': {
		subject: 'An enquiry is addressed to you directly',
		preheader: 'This enquiry was written for you.',
		headline: 'An enquiry is addressed to you directly',
		paragraphs: [
			'While writing their enquiry, someone seeking advice chose you specifically.',
			'If you cannot take it on, please return it to the counselling service so it does not sit unanswered.'
		],
		panel: [
			{ label: 'Topic', value: '{{requestTopic}}' },
			{ label: 'Received', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Open enquiry', href: '{{requestUrl}}' },
		footnote: 'Please reply within 2 working days.',
		assurance: staffAssurance,
		footer
	},

	'tagesuebersicht': {
		subject: 'Your daily summary',
		preheader: 'Open enquiries at your counselling service.',
		headline: 'Your daily summary',
		paragraphs: [
			'There are open enquiries waiting to be accepted at your counselling service.'
		],
		panel: [
			{ label: 'Open enquiries', value: '{{openRequestCount}}' },
			{ label: 'Longest wait', value: '{{oldestRequestAge}}' },
			{ label: 'As of', value: '{{digestGeneratedAt}}' }
		],
		cta: { label: 'View enquiries', href: '{{requestUrl}}' },
		footnote:
			'This summary arrives once a day. You can unsubscribe from it in your settings.',
		assurance: staffAssurance,
		footer
	},

	'einsicht-angefragt': {
		subject: 'New notification',
		preheader: 'Please sign in.',
		headline: 'A request about your counselling',
		paragraphs: [
			'Another professional at your counselling centre asks for your consent to temporarily access your conversation.',
			'Review the request in the protected area. Your current counsellor remains responsible for your counselling.'
		],
		cta: { label: 'Review request', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-angefragt': {
		subject: 'New notification',
		preheader: 'Please sign in.',
		headline: 'A request about your counselling',
		paragraphs: [
			'A counsellor is asking for your consent to a change in your counselling.',
			'Sign in to review the request in the secure area.'
		],
		cta: { label: 'Review request', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-bestaetigt': {
		subject: 'The handover is confirmed',
		preheader: 'The handover is confirmed',
		headline: 'The handover is confirmed',
		paragraphs: [
			'You are now responsible for this counselling case.',
			'Open the case in the secure counselling area.'
		],
		cta: { label: 'Open counselling case', href: '{{requestUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'rueckmeldung': {
		subject: 'New message at {{platformName}}',
		preheader: 'Please sign in.',
		headline: 'New reply in the professional exchange',
		paragraphs: [
			'There is a new reply in the protected professional exchange about one of your counselling cases.',
			'You will see the content encrypted, after signing in.'
		],
		cta: { label: 'Read reply', href: '{{messageUrl}}' },
		footnote:
			'The professional exchange is not visible to the person seeking advice.',
		assurance: staffAssurance,
		footer
	},

	'mitteilung': {
		subject: 'You have a new message',
		preheader: 'Please sign in.',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: { label: 'Go to {{platformName}}', href: '{{loginUrl}}' },
		assurance,
		footer
	},

	'mitteilung-beratung': {
		subject: 'New message at {{platformName}}',
		preheader: 'Please sign in.',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: { label: 'Go to {{platformName}}', href: '{{loginUrl}}' },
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
		subject: 'Set up access to {{platformName}}',
		preheader: 'Choose your own password.',
		headline: 'Your account already exists',
		paragraphs: [
			'An account has already been created for you on {{platformName}}.',
			'Use this link to choose your own password. Then sign in as usual; the required security checks still apply.'
		],
		panel: [{ label: 'Link valid until', value: '{{inviteExpiresAt}}' }],
		cta: { label: 'Choose password', href: '{{setupUrl}}' },
		footnote:
			'If you were not expecting this setup, do not use the link and contact your administrator.',
		dataNotice: accountSetupDataNotice,
		assurance: securityAssurance,
		footer: { ...securityFooter, offeredBy: platformOfferedBy }
	},

	'anmeldelink': {
		subject: 'Your sign-in link for {{platformName}}',
		preheader: 'The link is valid for {{expiryMinutes}} minutes.',
		headline: 'Your sign-in link',
		paragraphs: [
			'This link signs you in without a password.',
			'It is valid for {{expiryMinutes}} minutes and works exactly once.'
		],
		cta: { label: 'Sign in now', href: '{{loginUrl}}' },
		footnote:
			'If you did not want to sign in, ignore this email. Nothing happens without the link.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einmalcode': {
		subject: 'Your one-time code',
		preheader: 'The code is valid for {{expiryMinutes}} minutes.',
		headline: 'Your one-time code',
		paragraphs: ['Enter this code in {{platformName}}.'],
		code: { label: 'Code', value: '{{otpCode}}' },
		cta: { label: 'Open {{platformName}}', href: '{{loginUrl}}' },
		// Also sent when someone sets up email two-factor login, so the copy
		// names no purpose and asks for no password change.
		footnote:
			'If you did not request this code, you can ignore this email.',
		assurance: codeAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'This email contains a security code and cannot be unsubscribed from. Please do not reply to it.'
		}
	},

	'einladung-traeger': {
		subject: 'Invitation: {{tenantName}} on {{platformName}}',
		preheader: 'Set up your administration access.',
		headline: 'Welcome to {{platformName}}',
		paragraphs: [
			'An administration account for {{tenantName}} has been created on {{platformName}}.',
			'Use the link to set your password and finish setting up.'
		],
		panel: [
			{ label: 'Organisation', value: '{{tenantName}}' },
			{ label: 'Link valid until', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'Set up access', href: '{{inviteUrl}}' },
		footnote:
			'If you were not expecting this invitation, please contact the person who invited you.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einladung-fachkraft': {
		subject: 'Invitation to counsel on {{platformName}}',
		preheader: 'Set up your counsellor access.',
		headline: 'You have been invited to counsel',
		paragraphs: [
			'{{agencyName}} has invited you to {{platformName}} as a counsellor.',
			'Use the link to set your password and set up two-factor sign-in.'
		],
		panel: [
			{ label: 'Counselling service', value: '{{agencyName}}' },
			{ label: 'Link valid until', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'Set up access', href: '{{inviteUrl}}' },
		footnote:
			'Without two-factor sign-in there is no access to counselling.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'avv-unterschrift': {
		subject: 'Contract documents for {{tenantName}}',
		preheader: 'The contract documents for {{tenantName}} are ready.',
		headline: 'The contract documents are ready for confirmation',
		paragraphs: [
			'Contract documents have been prepared for {{tenantName}}.',
			'Please review the documents and confirm them digitally.'
		],
		panel: [
			{ label: 'Organisation', value: '{{tenantName}}' },
			{ label: 'Provided on', value: '{{dpaProvidedAt}}' },
			{ label: 'To be confirmed by', value: '{{dpaExpiresAt}}' }
		],
		cta: {
			label: 'Open contract',
			href: '{{dpaUrl}}',
			fallbackHint: copyLinkHint
		},
		footnote:
			'Without confirmation of the contract documents, counselling stays blocked for this organisation.',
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
		subject: 'A change in your team',
		preheader: 'Your responsibilities have changed.',
		headline: 'Something has changed in your team',
		paragraphs: [
			'{{teamChangeStatement}}',
			'You can see what this means for your responsibilities in the counselling area.'
		],
		panel: [
			{ label: 'Case', value: '{{caseReference}}' },
			{ label: 'Changed on', value: '{{teamChangedAt}}' }
		],
		cta: { label: 'Go to counselling', href: '{{appUrl}}' },
		footnote:
			'Whether this notification is sent at all is decided by your organisation.',
		assurance: staffAssurance,
		footer
	},

	'smtp-test': {
		subject: 'SMTP test successful',
		preheader: 'Sending via {{smtpHost}} works.',
		headline: 'The SMTP test arrived',
		paragraphs: [
			'If you are reading this email, sending via the configured SMTP settings works.'
		],
		panel: [
			{ label: 'Server', value: '{{smtpHost}}' },
			{ label: 'Sender', value: '{{smtpFrom}}' },
			{ label: 'Sent', value: '{{sentAt}}' }
		],
		cta: { label: 'Go to administration', href: '{{appUrl}}' },
		footnote:
			'This email is only ever sent on request from administration.',
		assurance: staffAssurance,
		footer
	},

	'email-geaendert': {
		wrapLongTokens: true,
		subject: 'Your email address has been changed',
		preheader: 'The change is active from now on.',
		headline: 'Your email address has been changed',
		paragraphs: [
			'The email address for the account {{username}} has been changed. Notifications now go to this address.',
			'If this was not you, please change your password immediately.'
		],
		cta: { label: 'Go to profile', href: '{{appUrl}}' },
		assurance: accountAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'This email reports a change to your email address and cannot be unsubscribed from. Please do not reply to it.'
		}
	},
	'anruf-erinnerung': {
		subject: 'A session is starting soon',
		preheader: 'Sign in to see the details.',
		headline: 'Your session is starting soon',
		paragraphs: [
			'A scheduled audio or video session is starting soon. You can see all further details securely after signing in.'
		],
		cta: { label: 'Open session', href: '{{callUrl}}' },
		footnote:
			'This email intentionally contains no topic, names or participant details.',
		assurance,
		footer
	},

	'anruf-einladung': {
		subject: 'You have been invited to a session',
		preheader: 'The invitation is waiting securely in your account.',
		headline: 'New invitation',
		paragraphs: [
			'You have been invited to an audio or video session. You can see the details securely after signing in.'
		],
		cta: { label: 'View invitation', href: '{{callUrl}}' },
		footnote:
			'This email intentionally contains no topic, names or participant details.',
		assurance,
		footer
	},

	'anruf-verpasst': {
		subject: 'You missed a call',
		preheader: 'Sign in to open the protected history.',
		headline: 'Missed call',
		paragraphs: [
			'An audio or video call took place while you were away. You can see further details securely after signing in.'
		],
		cta: { label: 'Open protected history', href: '{{callUrl}}' },
		footnote:
			'This email intentionally contains no topic, names or participant details.',
		assurance,
		footer
	},

	'calendar-move-proposal': {
		subject: 'Proposal: move an appointment',
		preheader:
			'{{proposerName}} suggests a new time for one of your appointments.',
		headline: 'Proposal: move an appointment',
		paragraphs: [
			'{{proposerName}} suggests moving one of your appointments. Sign in to see the current and the proposed time in your calendar.',
			'You can accept or decline the proposal in your calendar. Until then the appointment stays where it is.'
		],
		cta: { label: 'View in calendar', href: '{{calendarUrl}}' },
		assurance: staffAssurance,
		footer
	},

	// Once a year, the counselling-centre admin's list of counsellors whose
	// absence has no end date (#2500). Names counsellors only, never an
	// advice seeker; UserService builds the rows from the absence-row fragment.
	'absence-yearly-check': {
		subject: 'Counsellors with an absence without an end date',
		preheader:
			'Absences without an end date at your counselling centre: {{absentCount}}.',
		headline: 'Absences without an end date',
		paragraphs: [
			'Once a year we list the counsellors of your counselling centre whose absence has no end date. Please check whether their account should be deactivated or deleted.'
		],
		listSlot: {
			header: ['Counsellor', 'Absent since'],
			html: '{{absentCounsellorRowsHtml}}',
			text: '{{absentCounsellorRowsText}}'
		},
		cta: {
			label: 'Open the counsellors in the Admin',
			href: '{{adminUrl}}'
		},
		footnote:
			'An absence without dates extends itself by one week every Monday until it is ended.',
		assurance: staffAssurance,
		footer
	}
};
