/**
 * Tigrinya. Machine-translated from `de-sie`, not yet read by a native speaker.
 *
 * Of the five languages this is the one with the widest gap between "a machine
 * produced it" and "a person can vouch for it": there is no fallback reviewer
 * on the team, and no member of the team can spot a wrong claim by reading it.
 * Treat every string here as unverified until `translationReview.json` says
 * otherwise. See `translationManifest.json` for what this was translated from.
 *
 * Script and direction: Ge'ez (Ethiopic), written **left to right**. Tigrinya
 * is not an RTL language, so nothing in the kit needs a mirrored layout — see
 * `EMAIL_LOCALE_DIR` in the catalogue, which states that for every locale
 * rather than leaving it assumed.
 *
 * Terminology, decided once so the 22 occasions agree with each other:
 *   Beratung            → ኣገልግሎት ምኽሪ (the relationship), ምኽሪ (the session)
 *   Beratungsstelle     → ማእከል ምኽሪ
 *   Fachkraft           → ክኢላ
 *   Träger              → ትካል
 *   ratsuchende Person  → ምኽሪ ዝሓትት ሰብ
 *   Fachaustausch       → ሞያዊ ልውውጥ
 *   AVV                 → ውዕል ኣተሓሕዛ ዳታ
 *
 * The address form is the formal plural throughout.
 */

import { EmailContent } from '../kit/emailTemplate';
import { EmailId } from './emailCatalogue';
import { selfHelpAppointmentContent } from './selfHelpAppointments';

/** Lead-in for a URL spelled out under a button, for mail clients that break the button. */
const copyLinkHint = 'እታ መጠወቒ እንተዘይሰሪሓ፣ ነዚ መላግቦ ናብ መርበብ መርኣዪኹም ቅድሑዎ፦';

const footer = {
	offeredBy: '{{platformName}} ብ{{orgName}} ዝቐርብ ኣገልግሎት እዩ።',
	links: [
		{ label: 'ቅንብራት', href: '{{settingsUrl}}' },
		{ label: 'ሓለዋ ዳታ', href: '{{privacyUrl}}' },
		{ label: 'ሕጋዊ ሓበሬታ', href: '{{imprintUrl}}' },
		{ label: 'መፍለጢታት ሰርዙ', href: '{{unsubscribeUrl}}' }
	],
	automatedNote: 'እዛ ኢመይል ብስርዓት ብቐጥታ ተላኢኻ እያ። በጃኹም ኣይትምለስዋ።'
};

const assurance =
	'መልእኽትታትኩም ካብ ጫፍ ናብ ጫፍ ተመስጢሮም እዮም። ብጀካኹምን ኣገልግሎት ምኽርኹምን ዝኾነ ሰብ ከንብቦም ኣይክእልን – ንሕና እውን ኣይንኽእልን።';

/** See `de-sie` — no unsubscribe link, because nothing switches these off. */
const securityFooter = {
	offeredBy: '{{platformName}} ብ{{orgName}} ዝቐርብ ኣገልግሎት እዩ።',
	links: [
		{ label: 'ሓለዋ ዳታ', href: '{{privacyUrl}}' },
		{ label: 'ሕጋዊ ሓበሬታ', href: '{{imprintUrl}}' }
	],
	automatedNote: 'እዛ ኢመይል ናይ ምእታው ኣካል ስለዝኾነት ክትስረዝ ኣይትኽእልን። በጃኹም ኣይትምለስዋ።'
};

const legalFooter = {
	...securityFooter,
	automatedNote: 'እዛ ኢመይል ናይ ውዕላዊ ርክብ ኣካል ስለዝኾነት ክትስረዝ ኣይትኽእልን። በጃኹም ኣይትምለስዋ።'
};

const staffAssurance =
	'ትሕዝቶ ምኽሪ ፈጺሙ ኣብ ኢመይል ኣይስፍርን። ድሕሪ ምእታውኩም ጥራይ ተመስጢሩ ትርእይዎ።';

const securityAssurance =
	'መሕለፊ ቃልኩም ብኢመይል ፈጺምና ኣይንሓትትን። ነዚ መላግቦ ንዝኾነ ሰብ ኣይትሃብዎ።';

/**
 * Data-protection notice for invitees (US#1029), Art. 14 GDPR / § 16 KDG.
 * PROVISIONAL, pending legal review (Daniel): Frank chose to ship this draft
 * on 10 Dec 2026. This constant is the one place to swap the wording for
 * this language; translated from the German source; pending human language review.
 */
const inviteDataNotice = {
	heading: 'ሓበሬታ ብዛዕባ ምሕላው ውልቃዊ ሓበሬታ (Art. 14 GDPR / § 16 KDG)',
	text: '{{dataControllerName}} ኣብ {{offeringName}} ሕሳብ ክትረኽቡ ስምኩምን ናይ ስራሕ ኢመይል ኣድራሻኹምን ሂቡና። ነዚ ኣሰራርሓ ሓላፍነት ዘለዎ {{dataControllerName}} እዩ። ነዚ ሓበሬታ ነዚ ዕድመ ክንሰደልኩምን ሕሳብኩም ክንከፍተልኩምን ጥራይ ኢና እንጥቀመሉ። ነቲ ዕድመ እንተዘይተቐቢልኩሞ፣ ሓበሬታ ዕድመ ግዜኡ ካብ ዝሓለፈ ድሕሪ 90 መዓልቲ ይድምሰስ። ሓበሬታ ናይ ምሕታት፣ ናይ ምእራም፣ ናይ ምድምሳስ፣ ኣሰራርሓ ናይ ምድራትን ናይ ምቅዋምን መሰል ኣለኩም፣ ከምኡ’ውን ናብ ብቑዕ ተቖጻጻሪ ኣካል ምሕላው ሓበሬታ ጥርዓን ናይ ምቕራብ መሰል ኣለኩም።',
	link: {
		href: '{{privacyUrl}}',
		label: 'ተወሳኺ ሓበሬታ ኣብ ፖሊሲ ብሕትነት'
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
	text: '{{dataControllerName}} ኣብ {{offeringName}} ሕሳብ ክትረኽቡ ስምኩምን ናይ ስራሕ ኢመይል ኣድራሻኹምን ሂቡና። ነዚ ኣሰራርሓ ሓላፍነት ዘለዎ {{dataControllerName}} እዩ። ነዚ ሓበሬታ ነዛ ኢመይል ክንሰደልኩምን ሕሳብኩም ከነቕርበልኩምን ኢና እንጥቀመሉ። ክንደይ ግዜ ከም ዝዕቀብ ኣብ ፖሊሲ ብሕትነት ተገሊጹ ኣሎ። ሓበሬታ ናይ ምሕታት፣ ናይ ምእራም፣ ናይ ምድምሳስ፣ ኣሰራርሓ ናይ ምድራትን ናይ ምቅዋምን መሰል ኣለኩም፣ ከምኡ’ውን ናብ ብቑዕ ተቖጻጻሪ ኣካል ምሕላው ሓበሬታ ጥርዓን ናይ ምቕራብ መሰል ኣለኩም።'
};

const codeAssurance = 'መሕለፊ ቃልኩም ብኢመይል ፈጺምና ኣይንሓትትን። ነዚ ኮድ ንዝኾነ ሰብ ኣይትሃብዎ።';

const accountAssurance =
	'መሕለፊ ቃልኩም ብኢመይል ፈጺምና ኣይንሓትትን። ኣብ መእተዊኹም ዝግበር ለውጢ ወትሩ ንሕብረኩም።';

const legalAssurance =
	'እዛ ኢመይል ናይ {{orgName}}ን {{tenantNameDative}}ን ውዕላዊ ርክብ ኣካል እያ።';

export const ti: Record<EmailId, EmailContent> = {
	...selfHelpAppointmentContent('ti', footer, assurance, staffAssurance),
	'neue-nachricht': {
		subject: 'ሓድሽ መልእኽቲ በጺሑኩም ኣሎ',
		preheader: 'ኣብ ምኽርኹም ሓድሽ መልእኽቲ ይጽበየኩም ኣሎ።',
		headline: 'ሓድሽ መልእኽቲ በጺሑኩም ኣሎ',
		paragraphs: [
			'ኣብ {{platformName}} ዘሎ ኣገልግሎት ምኽርኹም ሓድሽ መልእኽቲ ይጽበየኩም ኣሎ።',
			'ብምኽንያት ሓለዋ ዳታ ኣብዚ ትሕዝቶ ኮነ ስም ኣይነርእን። ነቲ መልእኽቲ ድሕሪ ምእታውኩም ተመስጢሩ ተንብብዎ።'
		],
		cta: { label: 'ናብቲ መልእኽቲ', href: '{{messageUrl}}' },
		footnote: 'ብኡንብኡ ክትምልሱ ኣየድልየኩምን። እቲ መልእኽቲ ክሳብ ዘድልየኩም ኣብ ሳጹንኩም ይጸንሕ።',
		assurance,
		footer
	},

	'neue-nachricht-beratung': {
		subject: 'ሓድሽ መልእኽቲ ኣብ {{platformName}}',
		preheader: 'በጃኹም እተዉ።',
		headline: 'ሓድሽ መልእኽቲ ንዓኹም',
		paragraphs: [
			'ኣብ ሓደ ካብቶም እትከታተልዎም ጉዳያት ምኽሪ ሓድሽ መልእኽቲ ኣሎ።',
			'ነቲ መልእኽቲ ኣብ ውሑስ ቦታ ንምንባብ እተዉ።'
		],
		cta: { label: 'መልእኽቲ ክፈቱ', href: '{{messageUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'willkommen': {
		subject: 'እንኳዕ ናብ {{platformName}} ብደሓን መጻእኩም',
		preheader: 'ስም ኣልቦ መእተዊኹም ተዳልዩ ኣሎ – ቀጺሉ ዘሎ ስጉምቲ እዚ እዩ።',
		headline: 'መእተዊኹም ተዳልዩ ኣሎ',
		paragraphs: [
			'ኣብ {{platformName}} ብስም ኣልቦ ተመዝጊብኩም ኣለኹም። ብምምጻእኩም ተሓጒስና።',
			'በጃኹም ስም ተጠቃሚኹም ብጥንቃቐ ሓዝዎ። ብምኽንያት ሓለዋ ዳታ ክንመልሶ ኣይንኽእልን።'
		],
		panel: [{ label: 'ስም ተጠቃሚ', value: '{{username}}' }],
		cta: { label: 'ናብ ምኽሪ እቶዉ', href: '{{loginUrl}}' },
		footnote: 'ኣማኻሪኹም ኣብ ውሽጢ 2 ናይ ስራሕ መዓልትታት ይምልሰልኩም።',
		assurance,
		footer
	},

	'passwort-zuruecksetzen': {
		subject: 'ሓድሽ መሕለፊ ቃል ኣቐምጡ',
		preheader: 'እቲ መላግቦ ን{{expiryHours}} ሰዓታት ይሰርሕ።',
		headline: 'ሓድሽ መሕለፊ ቃል ኣቐምጡ',
		paragraphs: [
			'ኣብ {{platformName}} ንዘለኩም መእተዊ ሓድሽ መሕለፊ ቃል ሓቲትኩም ኣለኹም።',
			'እቲ መላግቦ ን{{expiryHours}} ሰዓታት ይሰርሕ፣ ሓንሳብ ጥራይ ድማ ክውዕል ይኽእል።'
		],
		cta: { label: 'መሕለፊ ቃል ኣሐድሱ', href: '{{resetUrl}}' },
		footnote: 'ንስኹም ዘይሓተትኩምዎ እንተኾይኑ፣ ነዛ ኢመይል ግደፍዋ። መሕለፊ ቃልኩም ከምዘሎ ይጸንሕ።',
		assurance,
		footer: {
			...securityFooter,
			automatedNote:
				'እዛ ኢመይል ንምሕዳስ መሕለፊ ቃል እያ፣ ክትስረዝ ኣይትኽእልን። በጃኹም ኣይትምለስዋ።'
		}
	},

	'termin': {
		subject: 'ቆጸራኹም ተረጋጊጹ ኣሎ',
		preheader: 'ዕለት፣ ሰዓትን ቦታን ድሕሪ ምእታው ክትርእዩ ኢኹም።',
		headline: 'ቆጸራኹም ተረጋጊጹ ኣሎ',
		paragraphs: ['ቆጸራኹም መዝጊብናዮ ኣለና። ዕለት፣ ሰዓትን ቦታን ድሕሪ ምእታው ክትርእዩ ኢኹም።'],
		cta: { label: 'ቆጸራ ተመልከቱ', href: '{{appointmentUrl}}' },
		footnote: 'ቅድሚ 24 ሰዓታት መዘኻኸሪ ይመጸኩም። ኣብ ዝኾነ እዋን ክትስርዝዎ ትኽእሉ።',
		assurance,
		footer
	},

	'beraterin-kontakt': {
		subject: 'ንኣገልግሎት ምኽርኹም ብኸመይ ትረኽብዎ',
		preheader: 'ናይ ኣገልግሎት ምኽርኹም ርክብ ሓበሬታ።',
		headline: 'ንኣገልግሎት ምኽርኹም ብኸመይ ትረኽብዎ',
		paragraphs: [
			'ናይ ኣገልግሎት ምኽርኹም ርክብ ሓበሬታ ሓቲትኩም ኣለኹም። ዘሎ መገድታት ርክብ ኣብ ታሕቲ ተገሊጹ ኣሎ።'
		],
		panel: [
			{ label: 'ኣገልግሎት ምኽሪ', value: '{{consultantName}}' },
			{ label: 'ቀጥታዊ ስልኪ', value: '{{consultantPhone}}' },
			{ label: 'ናይ ስራሕ ሰዓታት', value: '{{consultantHours}}' },
			{ label: 'ኢመይል', value: '{{consultantEmail}}' }
		],
		cta: { label: 'ናብቲ ውሑስ ዕላል', href: '{{messageUrl}}' },
		assurance,
		footer
	},

	'anfrage-zugewiesen': {
		subject: 'ሓድሽ ሕቶ ምኽሪ',
		preheader: 'ሓድሽ ሕቶ ይጽበየኩም ኣሎ።',
		headline: 'ሓድሽ ሕቶ ይጽበየኩም ኣሎ',
		paragraphs: [
			'ሓድሽ ሕቶ ምኽሪ ተመዲቡልኩም ኣሎ። ዝርዝሩ ድሕሪ ምእታውኩም ኣብ ክፍሊ ምኽሪ ትርእይዎ።'
		],
		panel: [
			{ label: 'ኣርእስቲ', value: '{{requestTopic}}' },
			{ label: 'ፖስጣ ኮድ', value: '{{requestPostcode}}' },
			{ label: 'ዝኣተወሉ', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'ሕቶ ክፈቱ', href: '{{requestUrl}}' },
		footnote: 'በጃኹም ነቲ ሕቶ ኣብ ውሽጢ 2 ናይ ስራሕ መዓልትታት ተቐበልዎ።',
		assurance,
		footer
	},

	'systemhinweis': {
		subject: 'ብመደብ ዝተታሕዘ ጽገና ኣብ {{maintenanceDate}}',
		preheader: 'ካብ {{maintenanceStart}} ክሳብ {{maintenanceEnd}} ኣይርከብን።',
		headline: 'ሓጺር ናይ ጽገና ዕረፍቲ',
		paragraphs: [
			'ኣብ {{maintenanceDate}}፣ {{platformName}} ካብ {{maintenanceStart}} ክሳብ {{maintenanceEnd}} ኣይርከብን።',
			'ድሕሪኡ ከም ልሙድ ክትጽሕፉ ትኽእሉ።'
		],
		cta: { label: 'ገጽ ኩነታት ተመልከቱ', href: '{{statusUrl}}' },
		footnote: 'ቅድሚ ሕጂ ዝጸሓፍኩምዎም መልእኽትታት ኣይጠፍኡን።',
		assurance,
		footer
	},

	'neue-anfrage': {
		subject: 'ኣብ ማእከል ምኽርኹም ሓድሽ ሕቶ',
		preheader: 'ሓደ ሕቶ ክቕበሎ ዝጽበ ኣሎ።',
		headline: 'ሓድሽ ሕቶ ኣትዩ ኣሎ',
		paragraphs: [
			'ኣብ ማእከል ምኽርኹም ሓድሽ ሕቶ ምኽሪ ኣትዩ ኣሎ። ገና ንዝኾነ ሰብ ኣይተመደበን።',
			'ዝተቐበሎ ሰብ ነቲ ምኽሪ ይርከቦ።'
		],
		panel: [
			{ label: 'ኣርእስቲ', value: '{{requestTopic}}' },
			{ label: 'ፖስጣ ኮድ', value: '{{requestPostcode}}' },
			{ label: 'ዝኣተወሉ', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'ሕቶ ተመልከቱ', href: '{{requestUrl}}' },
		footnote: 'በጃኹም ነቲ ሕቶ ኣብ ውሽጢ 2 ናይ ስራሕ መዓልትታት ተቐበልዎ።',
		assurance: staffAssurance,
		footer
	},

	'direkte-anfrage': {
		subject: 'ሓደ ሕቶ ብቐጥታ ናባኹም ዝቐንዐ እዩ',
		preheader: 'እዚ ሕቶ ንዓኹም ተጻሒፉ።',
		headline: 'ሓደ ሕቶ ብቐጥታ ናባኹም ዝቐንዐ እዩ',
		paragraphs: [
			'ሓደ ምኽሪ ዝሓትት ሰብ፣ ሕቶኡ ክጽሕፍ ከሎ ብንጹር ንዓኹም መሪጹ።',
			'ነቲ ሕቶ ክትርከብዎ እንተዘይክኢልኩም፣ ከይተርፍ በጃኹም ናብ ማእከል ምኽሪ መልስዎ።'
		],
		panel: [
			{ label: 'ኣርእስቲ', value: '{{requestTopic}}' },
			{ label: 'ዝኣተወሉ', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'ሕቶ ክፈቱ', href: '{{requestUrl}}' },
		footnote: 'በጃኹም ኣብ ውሽጢ 2 ናይ ስራሕ መዓልትታት መልሱ።',
		assurance: staffAssurance,
		footer
	},

	'tagesuebersicht': {
		subject: 'መዓልታዊ ጽማቕኩም',
		preheader: 'ኣብ ማእከል ምኽርኹም ዘለዉ ክፉታት ሕቶታት።',
		headline: 'መዓልታዊ ጽማቕኩም',
		paragraphs: ['ኣብ ማእከል ምኽርኹም ክቕበሉ ዝጽበዩ ክፉታት ሕቶታት ኣለዉ።'],
		panel: [
			{ label: 'ክፉታት ሕቶታት', value: '{{openRequestCount}}' },
			{ label: 'ዝነውሐ ጽበት', value: '{{oldestRequestAge}}' },
			{ label: 'ኩነታት ኣብ', value: '{{digestGeneratedAt}}' }
		],
		cta: { label: 'ሕቶታት ተመልከቱ', href: '{{requestUrl}}' },
		footnote: 'እዚ ጽማቕ ኣብ መዓልቲ ሓንሳብ ይመጽእ። ኣብ ቅንብራት ክትስርዝዎ ትኽእሉ።',
		assurance: staffAssurance,
		footer
	},

	'einsicht-angefragt': {
		subject: 'ሓድሽ ምልክታ',
		preheader: 'በጃኹም እተዉ።',
		headline: 'ሕቶ ብዛዕባ ምኽርኹም',
		paragraphs: [
			'ካልእ ክኢላ ናይ ማእከል ምኽርኹም ንግዝያዊ ምርኣይ ዝርርብኩም ፍቓድኩም ይሓትት።',
			'ነቲ ሕቶ ኣብቲ ዝተሓለወ ቦታ መርምሩ። ናይ ሕጂ ክኢላኹም ሓላፍነት ምኽርኹም ይቕጽል።'
		],
		cta: { label: 'ሕቶ ርኣዩ', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-angefragt': {
		subject: 'ሓድሽ ምልክታ',
		preheader: 'በጃኹም እተዉ።',
		headline: 'ሕቶ ብዛዕባ ምኽርኹም',
		paragraphs: [
			'ሓደ ኣማኻሪ ንለውጢ ኣብ ምኽርኹም ፍቓድኩም ይሓትት ኣሎ።',
			'ነቲ ሕቶ ኣብ ውሑስ ቦታ ንምርኣይ እተዉ።'
		],
		cta: { label: 'ሕቶ ርኣዩ', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-bestaetigt': {
		subject: 'እቲ ምትሕልላፍ ተረጋጊጹ',
		preheader: 'እቲ ምትሕልላፍ ተረጋጊጹ',
		headline: 'እቲ ምትሕልላፍ ተረጋጊጹ',
		paragraphs: [
			'ካብ ሕጂ ንደሓር ነዚ ምኽሪ እዚ ሓላፍነት ትወስዱ።',
			'ነቲ ጉዳይ ኣብ ውሑስ ቦታ ክፈቱ።'
		],
		cta: { label: 'ጉዳይ ክፈቱ', href: '{{requestUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'rueckmeldung': {
		subject: 'ሓድሽ መልእኽቲ ኣብ {{platformName}}',
		preheader: 'በጃኹም እተዉ።',
		headline: 'ኣብ ሞያዊ ልውውጥ ሓድሽ ግብረ መልሲ',
		paragraphs: [
			'ብዛዕባ ሓደ ካብ ምኽርታትኩም ኣብ ዝካየድ ውሑስ ሞያዊ ልውውጥ ሓድሽ ግብረ መልሲ ኣሎ።',
			'ትሕዝቶኡ ድሕሪ ምእታውኩም ተመስጢሩ ትርእይዎ።'
		],
		cta: { label: 'ግብረ መልሲ ኣንብቡ', href: '{{messageUrl}}' },
		footnote: 'እቲ ሞያዊ ልውውጥ ነቲ ምኽሪ ዝሓተተ ሰብ ኣይረአን።',
		assurance: staffAssurance,
		footer
	},

	'mitteilung': {
		subject: 'ሓድሽ መልእኽቲ በጺሑኩም ኣሎ',
		preheader: 'በጃኹም እተዉ።',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: { label: 'ናብ {{platformName}}', href: '{{loginUrl}}' },
		assurance,
		footer
	},

	'mitteilung-beratung': {
		subject: 'ሓድሽ መልእኽቲ ኣብ {{platformName}}',
		preheader: 'በጃኹም እተዉ።',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: { label: 'ናብ {{platformName}}', href: '{{loginUrl}}' },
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
		subject: 'ናብ {{platformName}} ዘሎ መእተዊኹም ኣዳልዉ',
		preheader: 'ናይ ገዛእ ርእስኹም ቃል ምስጢር ምረጹ።',
		headline: 'ሕሳብኩም ድሮ ተፈጢሩ ኣሎ',
		paragraphs: [
			'ኣብ {{platformName}} ንዓኹም ሕሳብ ድሮ ተፈጢሩ ኣሎ።',
			'ነዚ መላግቦ ተጠቒምኩም ናይ ገዛእ ርእስኹም ቃል ምስጢር ምረጹ። ድሕሪኡ ከም ልሙድ እተዉ፤ ኣድለይቲ ናይ ድሕነት ምርመራታት ይቕጽሉ።'
		],
		panel: [{ label: 'መላግቦ ክሳብ ዝሰርሓሉ', value: '{{inviteExpiresAt}}' }],
		cta: { label: 'ቃል ምስጢር ምረጹ', href: '{{setupUrl}}' },
		footnote: 'ነዚ ምድላው እንተዘይተጸበኹምዎ፣ ነቲ መላግቦ ኣይትጠቐሙሉ፣ ምስ ኣመሓዳሪኹም ተራኸቡ።',
		dataNotice: accountSetupDataNotice,
		assurance: securityAssurance,
		footer: {
			...securityFooter,
			offeredBy: securityFooter.offeredBy
				.replace('{{platformName}}', '{{offeringName}}')
				.replace('{{orgName}}', '{{operatorName}}')
		}
	},

	'anmeldelink': {
		subject: 'ናይ {{platformName}} መእተዊ መላግቦኹም',
		preheader: 'እቲ መላግቦ ን{{expiryMinutes}} ደቓይቕ ይሰርሕ።',
		headline: 'መእተዊ መላግቦኹም',
		paragraphs: [
			'በዚ መላግቦ ብዘይ መሕለፊ ቃል ትኣትዉ።',
			'እቲ መላግቦ ን{{expiryMinutes}} ደቓይቕ ይሰርሕ፣ ሓንሳብ ጥራይ ድማ ይሰርሕ።'
		],
		cta: { label: 'ሕጂ እቶዉ', href: '{{loginUrl}}' },
		footnote:
			'ክትኣትዉ ዘይደለኹም እንተኾይኑ፣ ነዛ ኢመይል ግደፍዋ። ብዘይቲ መላግቦ ዝኾነ ነገር ኣይፍጸምን።',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einmalcode': {
		subject: 'ናይ ሓደ ግዜ ኮድኩም',
		preheader: 'እቲ ኮድ ን{{expiryMinutes}} ደቓይቕ ይሰርሕ።',
		headline: 'ናይ ሓደ ግዜ ኮድኩም',
		paragraphs: ['ነዚ ኮድ ኣብ {{platformName}} ኣእትውዎ።'],
		code: { label: 'ኮድ', value: '{{otpCode}}' },
		cta: { label: '{{platformName}} ክፈቱ', href: '{{loginUrl}}' },
		footnote: 'ነዚ ኮድ ዘይሓተትኩምዎ እንተኾይኑ፣ ነዛ ኢመይል ግደፍዋ።',
		assurance: codeAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'እዛ ኢመይል ናይ ድሕንነት ኮድ ስለዘለዋ ክትስረዝ ኣይትኽእልን። በጃኹም ኣይትምለስዋ።'
		}
	},

	'einladung-traeger': {
		subject: 'ዕድመ፦ {{tenantName}} ኣብ {{platformName}}',
		preheader: 'ናይ ምምሕዳር መእተዊኹም ኣዳልዉ።',
		headline: 'እንኳዕ ናብ {{platformName}} ብደሓን መጻእኩም',
		paragraphs: [
			'ን{{tenantName}} ናብ ምምሕዳር {{platformName}} መእተዊ ተዳልዩ ኣሎ።',
			'በቲ መላግቦ መሕለፊ ቃልኩም ተቐምጡ፣ ነቲ ምድላው ድማ ትውድእዎ።'
		],
		panel: [
			{ label: 'ትካል', value: '{{tenantName}}' },
			{ label: 'መላግቦ ዝሓልፈሉ', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'መእተዊ ኣዳልዉ', href: '{{inviteUrl}}' },
		footnote: 'ነዚ ዕድመ ዘይትጽበይዎ እንተነይርኩም፣ በጃኹም ነቲ ዝዓደመኩም ሰብ ርኸብዎ።',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einladung-fachkraft': {
		subject: 'ኣብ {{platformName}} ናብ ምኽሪ ዕድመ',
		preheader: 'ከም ክኢላ መእተዊኹም ኣዳልዉ።',
		headline: 'ናብ ምኽሪ ተዓዲምኩም ኣለኹም',
		paragraphs: [
			'{{agencyName}} ከም ክኢላ ናብ {{platformName}} ዓዲሙኩም ኣሎ።',
			'በቲ መላግቦ መሕለፊ ቃልኩም ተቐምጡ፣ ክልተ-ደረጃ መእተዊ ድማ ተዳልዉ።'
		],
		panel: [
			{ label: 'ማእከል ምኽሪ', value: '{{agencyName}}' },
			{ label: 'መላግቦ ዝሓልፈሉ', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'መእተዊ ኣዳልዉ', href: '{{inviteUrl}}' },
		footnote: 'ብዘይ ክልተ-ደረጃ መእተዊ ናብ ምኽርታት ምእታው ኣይከኣልን።',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'avv-unterschrift': {
		subject: 'ናይ ውዕል ሰነዳት ን{{tenantName}}',
		preheader: 'ናይ ውዕል ሰነዳት ን{{tenantName}} ተዳልዮም ኣለዉ።',
		headline: 'ናይ ውዕል ሰነዳት ንምርግጋጽ ተዳልዮም ኣለዉ',
		paragraphs: [
			'ን{{tenantName}} ናይ ውዕል ሰነዳት ተዳልዮም ኣለዉ።',
			'በጃኹም ነቶም ሰነዳት መርምሩዎም እሞ ብዲጂታል ኣረጋግጹዎም።'
		],
		panel: [
			{ label: 'ትካል', value: '{{tenantName}}' },
			{ label: 'ዝቐረበሉ', value: '{{dpaProvidedAt}}' },
			{ label: 'ክሳብ ዝረጋገጽ', value: '{{dpaExpiresAt}}' }
		],
		cta: {
			label: 'ውዕል ክፈቱ',
			href: '{{dpaUrl}}',
			fallbackHint: copyLinkHint
		},
		footnote: 'ብዘይ ምርግጋጽ ናይ ውዕል ሰነዳት፣ ነዚ ትካል ምኽሪ ተዓጽዩ ይጸንሕ።',
		assurance: legalAssurance,
		footer: {
			...legalFooter,
			offeredBy: '{{offeringName}} ብ{{operatorName}} ዝቐርብ ኣገልግሎት እዩ።'
		}
	},

	'einladung-freitext': {
		subject: '{{subject}}',
		preheader: '{{preheader}}',
		headline: '{{subject}}',
		paragraphs: [],
		authoredBody: { html: '{{bodyHtml}}', text: '{{bodyText}}' },
		actionSlot: '{{ctaBlock}}',
		// US#1029: UserService fills this with the notice below for an
		// invitation only; a plain notice in this frame gets nothing.
		dataNotice: inviteDataNotice,
		dataNoticeSlot: '{{dataNoticeBlock}}',
		assuranceSlot: '{{assuranceBlock}}',
		footer: {
			...securityFooter,
			offeredBy: '{{offeringName}} ብ{{operatorName}} ዝቐርብ ኣገልግሎት እዩ።',
			automatedNote: '{{footerNote}}'
		}
	},
	'team-aenderung': {
		subject: 'ኣብ ጋንታኹም ለውጢ',
		preheader: 'ሓላፍነታትኩም ተቐዪሮም።',
		headline: 'ኣብ ጋንታኹም ገለ ተቐዪሩ',
		paragraphs: [
			'{{teamChangeStatement}}',
			'ንሓላፍነታትኩም እንታይ ማለት ምዃኑ ኣብ ክፍሊ ምኽሪ ትርእይዎ።'
		],
		panel: [
			{ label: 'ጉዳይ', value: '{{caseReference}}' },
			{ label: 'ዝተቐየረሉ', value: '{{teamChangedAt}}' }
		],
		cta: { label: 'ናብ ክፍሊ ምኽሪ', href: '{{appUrl}}' },
		footnote: 'እዚ መፍለጢ ይለኣኽ ዶ ኣይለኣኽን ትካልኩም ይውስን።',
		assurance: staffAssurance,
		footer
	},

	'smtp-test': {
		subject: 'ናይ SMTP ፈተነ ተዓዊቱ',
		preheader: 'ብ{{smtpHost}} ምልኣኽ ይሰርሕ ኣሎ።',
		headline: 'ናይ SMTP ፈተነ በጺሑ',
		paragraphs: [
			'ነዛ ኢመይል እንተነቢብኩም፣ በቲ ዝተመዝገበ ናይ SMTP ሓበሬታ ምልኣኽ ይሰርሕ ኣሎ ማለት እዩ።'
		],
		panel: [
			{ label: 'ሰርቨር', value: '{{smtpHost}}' },
			{ label: 'ላኣኺ', value: '{{smtpFrom}}' },
			{ label: 'ዝተላእከሉ', value: '{{sentAt}}' }
		],
		cta: { label: 'ናብ ምምሕዳር', href: '{{appUrl}}' },
		footnote: 'እዛ ኢመይል ካብ ምምሕዳር ምስ እትሕተት ጥራይ እያ እትለኣኽ።',
		assurance: staffAssurance,
		footer
	},

	'email-geaendert': {
		wrapLongTokens: true,
		subject: 'ኢመይል ኣድራሻኹም ተቐዪሩ',
		preheader: 'እቲ ለውጢ ካብ ሕጂ ጀሚሩ ይሰርሕ።',
		headline: 'ኢመይል ኣድራሻኹም ተቐዪሩ',
		paragraphs: [
			'ናይ መእተዊ {{username}} ኢመይል ኣድራሻ ተቐዪሩ። ካብ ሕጂ ጀሚሮም መፍለጢታት ናብዚ ኣድራሻ ይኸዱ።',
			'ንስኹም ዘይኮንኩም እንተኾይኑ፣ በጃኹም ብኡንብኡ መሕለፊ ቃልኩም ቀይሩ።'
		],
		cta: { label: 'ናብ ፕሮፋይል', href: '{{appUrl}}' },
		assurance: accountAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'እዛ ኢመይል ብዛዕባ ለውጢ ናይ ኢመይል ኣድራሻኹም ትሕብር። ነዚ ናይ ድሕነት መፍለጢ ክትስርዝዎ ኣይትኽእሉን። በጃኹም ኣይትምለስዋ።'
		}
	},
	'anruf-erinnerung': {
		subject: 'እቲ ክፍለ ጊዜ ቀልጢፉ ክጅምር እዩ',
		preheader: 'ዝርዝር ንምርኣይ እቶ።',
		headline: 'ክፍለ ጊዜኹም ቀልጢፉ ክጅምር እዩ',
		paragraphs: [
			'ዝተመደበ ናይ ድምጺ ወይ ቪድዮ ክፍለ ጊዜ ቀልጢፉ ክጅምር እዩ። ኩሉ ተወሳኺ ዝርዝር ድሕሪ ምእታውኩም ብውሑስ መንገዲ ትርእይዎ።'
		],
		cta: { label: 'ክፍለ ጊዜ ክፈት', href: '{{callUrl}}' },
		footnote: 'እዚ ኢመይል ብፍላጥ ኣርእስቲ፣ ስማት ወይ ዝርዝር ተሳተፍቲ ኣይሓዘን።',
		assurance,
		footer
	},

	'anruf-einladung': {
		subject: 'ናብ ክፍለ ጊዜ ተዓዲምኩም',
		preheader: 'እቲ ዕድመ ኣብ መለያኹም ብውሑስ መንገዲ ይጽበየኩም ኣሎ።',
		headline: 'ሓድሽ ዕድመ',
		paragraphs: [
			'ናብ ናይ ድምጺ ወይ ቪድዮ ክፍለ ጊዜ ተዓዲምኩም። ዝርዝር ድሕሪ ምእታውኩም ብውሑስ መንገዲ ትርእይዎ።'
		],
		cta: { label: 'ዕድመ ርአ', href: '{{callUrl}}' },
		footnote: 'እዚ ኢመይል ብፍላጥ ኣርእስቲ፣ ስማት ወይ ዝርዝር ተሳተፍቲ ኣይሓዘን።',
		assurance,
		footer
	},

	'anruf-verpasst': {
		subject: 'ጻውዒት ሓሊፉኩም',
		preheader: 'ዝተሓለወ ታሪኽ ንምኽፋት እቶ።',
		headline: 'ዝሓለፈ ጻውዒት',
		paragraphs: [
			'ኣብ ዘይነበርኩምሉ ግዜ ናይ ድምጺ ወይ ቪድዮ ጻውዒት ተኻይዱ። ተወሳኺ ዝርዝር ድሕሪ ምእታውኩም ብውሑስ መንገዲ ትርእይዎ።'
		],
		cta: { label: 'ዝተሓለወ ታሪኽ ክፈት', href: '{{callUrl}}' },
		footnote: 'እዚ ኢመይል ብፍላጥ ኣርእስቲ፣ ስማት ወይ ዝርዝር ተሳተፍቲ ኣይሓዘን።',
		assurance,
		footer
	},

	'calendar-move-proposal': {
		subject: 'ሓሳብ ምቕያር ግዜ ቆጸራ',
		preheader: '{{proposerName}} ንሓደ ካብ ቆጸራታትኩም ሓድሽ ግዜ የቕርብ ኣሎ።',
		headline: 'ሓሳብ ምቕያር ግዜ ቆጸራ',
		paragraphs: [
			'{{proposerName}} ንሓደ ካብ ቆጸራታትኩም ክቕየር ሓሳብ የቕርብ ኣሎ። ነቲ ዘሎን ዝቐረበን ግዜ ድሕሪ ምእታው ኣብ ካላንደርኩም ክትርእይዎ ኢኹም።',
			'ነዚ ሓሳብ ኣብ ካላንደርኩም ክትቕበልዎ ወይ ክትነጽግዎ ትኽእሉ ኢኹም። ክሳብ ሽዑ ቆጸራ ኣብ ቦታኡ ይጸንሕ።'
		],
		cta: { label: 'ኣብ ካላንደር ርኣዩ', href: '{{calendarUrl}}' },
		assurance: staffAssurance,
		footer
	},

	// Once a year, the counselling-centre admin's list of counsellors whose
	// absence has no end date (#2500). Names counsellors only, never an
	// advice seeker; UserService builds the rows from the absence-row fragment.
	'absence-yearly-check': {
		subject: 'መዕለቢ ዕለት ዘይብሉ ዘይምህላው ዘለዎም ሰራሕተኛታት',
		preheader: 'ኣብ ማእከል ምኽርኹም መዕለቢ ዕለት ዘይብሉ ዘይምህላው: {{absentCount}}።',
		headline: 'መዕለቢ ዕለት ዘይብሉ ዘይምህላው',
		paragraphs: [
			'ኣብ ዓመት ሓደ ግዜ፣ ዘይምህላዎም መዕለቢ ዕለት ዘይብሉ ሰራሕተኛታት ማእከል ምኽርኹም ንዝርዝር። ኣካውንቶም ክጠፍእ ወይ ክድምሰስ ከም ዘለዎ በጃኹም መርምሩ።'
		],
		listSlot: {
			header: ['ሰራሕተኛ', 'ዘይምህላው ካብ'],
			html: '{{absentCounsellorRowsHtml}}',
			text: '{{absentCounsellorRowsText}}'
		},
		cta: { label: 'ሰራሕተኛታት ኣብ Admin ክፈቱ', href: '{{adminUrl}}' },
		footnote: 'ዕለት ዘይብሉ ዘይምህላው ኣብ ነፍሲ ወከፍ ሰኑይ ብሓደ ሰሙን ይናዋሕ፣ ክሳብ ዝውዳእ።',
		assurance: staffAssurance,
		footer
	}
};
