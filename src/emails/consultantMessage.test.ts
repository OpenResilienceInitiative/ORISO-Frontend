import { describe, expect, it } from 'vite-plus/test';
import {
	EMAIL_AUDIENCE,
	EMAIL_CLASS,
	EMAIL_CONTENT,
	EMAIL_LOCALES,
	buildEmail,
	listEmailPlaceholders
} from './index';

const occasion = 'neue-nachricht-beratung';

describe('new message to the consultant', () => {
	it('declares an operational mail addressed to the consultant', () => {
		expect(EMAIL_AUDIENCE[occasion]).toBe('consultant');
		expect(EMAIL_CLASS[occasion]).toBe('operational');
	});

	it.each(EMAIL_LOCALES)(
		'%s keeps the mailbox subject and preview neutral with a configured product name',
		(locale) => {
			const mail = buildEmail(occasion, locale);
			const neutral = EMAIL_CONTENT[locale]['mitteilung-beratung'];
			expect(mail.subject).toBe(neutral.subject);
			expect(mail.subject).toContain('{{platformName}}');
			expect(mail.preheader).toBe(neutral.preheader);
			expect(mail.preheader).not.toContain('{{');
			expect(mail.subject).not.toMatch(
				/ORISO|{{(?:asker|consultant|topic|case|message)(?!Url)\w*}}/
			);
		}
	);

	// Product decision (ORISO-Frontend#2926): the notification subject names the
	// Träger with "bei" (at/with the organisation), never "auf" or "von".
	it.each([
		['de-sie', 'Neue Nachricht bei {{platformName}}'],
		['de-du', 'Neue Nachricht bei {{platformName}}'],
		['en', 'New message at {{platformName}}'],
		['fr', 'Nouveau message chez {{platformName}}'],
		['ru', 'Новое сообщение в {{platformName}}'],
		['ti', 'ሓድሽ መልእኽቲ ኣብ {{platformName}}'],
		['tr', '{{platformName}} bünyesinde yeni mesaj']
	] as const)(
		'%s names the Träger as the place of the new message',
		(locale, subject) => {
			for (const id of [
				occasion,
				'mitteilung-beratung',
				'rueckmeldung'
			] as const) {
				expect(buildEmail(id, locale).subject).toBe(subject);
			}
		}
	);

	it.each(EMAIL_LOCALES)(
		'%s uses consultant copy and the existing message destination in both MIME parts',
		(locale) => {
			const copy = EMAIL_CONTENT[locale][occasion];
			const seeker = EMAIL_CONTENT[locale]['neue-nachricht'];
			const mail = buildEmail(occasion, locale);
			expect(copy.paragraphs).not.toEqual(seeker.paragraphs);
			expect(copy.footnote).toBeUndefined();
			expect(copy.assurance).toBe(
				EMAIL_CONTENT[locale]['uebergabe-bestaetigt'].assurance
			);
			expect(copy.cta.href).toBe('{{messageUrl}}');
			expect(mail.html).toContain('href="{{messageUrl}}"');
			expect(mail.text).toContain('{{messageUrl}}');
			expect(copy.footer.links).toEqual(seeker.footer.links);
			expect(listEmailPlaceholders(JSON.stringify(copy)).sort()).toEqual([
				'{{imprintUrl}}',
				'{{messageUrl}}',
				'{{orgName}}',
				'{{platformName}}',
				'{{privacyUrl}}',
				'{{settingsUrl}}',
				'{{unsubscribeUrl}}'
			]);
		}
	);
});
