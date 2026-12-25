import { describe, expect, it } from 'vite-plus/test';
import { EMAIL_DIALECTS, EMAIL_LOCALES, buildEmail } from './index';

/**
 * The DPA signing mail (UserService sends it from the `plain` dialect). Its
 * link is a single-use contract link: a recipient whose client breaks the
 * button must still be able to copy it, and the inbox line must say which
 * Träger the contract is for.
 */
describe('avv-unterschrift', () => {
	const COPY_HINT = {
		'de-sie':
			'Falls der Button nicht funktioniert, kopieren Sie diesen Link in Ihren Browser:',
		'de-du':
			'Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:',
		'en': 'If the button does not work, copy this link into your browser:',
		'fr': 'Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :',
		'ru': 'Если кнопка не работает, скопируйте эту ссылку в браузер:',
		'ti': 'እታ መጠወቒ እንተዘይሰሪሓ፣ ነዚ መላግቦ ናብ መርበብ መርኣዪኹም ቅድሑዎ፦',
		'tr': 'Düğme çalışmazsa bu bağlantıyı tarayıcınıza kopyalayın:'
	} as const;

	it.each(EMAIL_LOCALES)(
		'%s offers the sign link as button and as visible copy-link fallback',
		(locale) => {
			const { html } = buildEmail('avv-unterschrift', locale, {
				dialect: 'plain'
			});
			expect(html).toContain(COPY_HINT[locale]);
			expect(html).toContain('>{{dpaUrl}}</a>');
			expect(html.split('href="{{dpaUrl}}"')).toHaveLength(3);
		}
	);

	// ORISO-Admin#842: the name typed in the forward dialog reaches the mail.
	// The sender fills the suffix including its separator (" Erika Muster"), or
	// leaves it empty, so a missing name still reads as a complete greeting.
	it.each([
		['de-sie', 'Guten Tag{{recipientNameSuffix}},'],
		['de-du', 'Hallo{{recipientNameSuffix}},'],
		['en', 'Hello{{recipientNameSuffix}},'],
		['fr', 'Bonjour{{recipientNameSuffix}},'],
		['ru', 'Здравствуйте{{recipientNameSuffix}}!'],
		['ti', 'ሰላም{{recipientNameSuffix}}፣'],
		['tr', 'Merhaba{{recipientNameSuffix}},']
	] as const)('%s opens with a salutation', (locale, salutation) => {
		const { html, text } = buildEmail('avv-unterschrift', locale, {
			dialect: 'plain'
		});
		expect(html).toContain(salutation);
		expect(text).toContain(salutation);
	});

	it('names the Träger in the subject', () => {
		const subject = (locale: (typeof EMAIL_LOCALES)[number]) =>
			buildEmail('avv-unterschrift', locale, { dialect: 'plain' })
				.subject;
		expect(subject('de-sie')).toBe('Vertragsunterlagen für {{tenantName}}');
		expect(subject('de-du')).toBe('Vertragsunterlagen für {{tenantName}}');
		expect(subject('en')).toBe('Contract documents for {{tenantName}}');
	});

	it.each(EMAIL_DIALECTS)(
		'keeps the text part free of the hint, the URL line is the copy link (%s)',
		(dialect) => {
			const { text } = buildEmail('avv-unterschrift', 'de-sie', {
				dialect
			});
			expect(text).not.toContain(COPY_HINT['de-sie']);
		}
	);

	// Frank, 2026-09-23: the mail says "Vertragsunterlagen" / "contract
	// documents", never "AVV" or "Auftragsverarbeitungsvertrag".
	it.each(EMAIL_LOCALES)(
		'%s never says AVV or Auftragsverarbeitungsvertrag',
		(locale) => {
			const mail = buildEmail('avv-unterschrift', locale, {
				dialect: 'plain'
			});
			for (const part of [
				mail.subject,
				mail.preheader,
				mail.html,
				mail.text
			]) {
				expect(part).not.toMatch(
					/AVV|Auftragsverarbeitungsvertrag|data processing agreement/i
				);
			}
		}
	);

	// Frank, 2026-09-25: the documents are confirmed ("bestätigt"), not signed.
	it.each(EMAIL_LOCALES)(
		'%s asks for confirmation, not a signature',
		(locale) => {
			const mail = buildEmail('avv-unterschrift', locale, {
				dialect: 'plain'
			});
			for (const part of [
				mail.subject,
				mail.preheader,
				mail.html,
				mail.text
			]) {
				expect(part).not.toMatch(
					/unterschr|unterzeichn|zeichnen|\bsign(ed|ature)?\b/i
				);
			}
		}
	);

	it.each([
		[
			'de-sie',
			'Ohne die Bestätigung der Vertragsunterlagen bleibt die Beratung für diesen Träger gesperrt.'
		],
		[
			'de-du',
			'Ohne die Bestätigung der Vertragsunterlagen bleibt die Beratung für diesen Träger gesperrt.'
		],
		[
			'en',
			'Without confirmation of the contract documents, counselling stays blocked for this organisation.'
		]
	] as const)('%s keeps the blocked-counselling line', (locale, line) => {
		const { html, text } = buildEmail('avv-unterschrift', locale, {
			dialect: 'plain'
		});
		expect(html).toContain(line);
		expect(text).toContain(line);
	});

	// The Träger brands the header (`platformName`) and may overlay the sender
	// block (`orgName`), but "X ist ein Angebot von Y" describes the platform
	// and its operator (Frank, 2026-09-23) — both must be values no sender
	// overlays with a Träger name.
	it.each(EMAIL_LOCALES)(
		'%s names the platform and its operator, not the Träger, in the offered-by line',
		(locale) => {
			const { html, text } = buildEmail('avv-unterschrift', locale, {
				dialect: 'plain'
			});
			const offeredBy: Record<string, string> = {
				'de-sie':
					'{{offeringName}} ist ein Angebot von {{operatorName}}.',
				'de-du':
					'{{offeringName}} ist ein Angebot von {{operatorName}}.',
				'en': '{{offeringName}} is a service provided by {{operatorName}}.',
				'fr': '{{offeringName}} est un service proposé par {{operatorName}}.',
				'ru': '{{offeringName}} предоставляется организацией {{operatorName}}.',
				'ti': '{{offeringName}} ብ{{operatorName}} ዝቐርብ ኣገልግሎት እዩ።',
				'tr': '{{offeringName}}, {{operatorName}} tarafından sunulur.'
			};
			for (const part of [html, text]) {
				expect(part).toContain(offeredBy[locale]);
				expect(part).not.toMatch(
					/\{\{platformName\}\} (ist ein Angebot|is a service)/
				);
				expect(part).not.toMatch(
					/(ist ein Angebot von|is a service provided by) \{\{orgName\}\}/
				);
			}
		}
	);

	// "zwischen … und" takes the dative: a sender without a Träger name
	// writes "Ihrer Organisation" there, while the subject keeps "für Ihre".
	it.each(['de-sie', 'de-du'] as const)(
		'%s names the Träger in the dative in the fine print',
		(locale) => {
			const { html, text } = buildEmail('avv-unterschrift', locale, {
				dialect: 'plain'
			});
			const finePrint =
				'Diese E-Mail gehört zum Vertragsverhältnis zwischen {{orgName}} und {{tenantNameDative}}.';
			expect(html).toContain(finePrint);
			expect(text).toContain(finePrint);
		}
	);
});
