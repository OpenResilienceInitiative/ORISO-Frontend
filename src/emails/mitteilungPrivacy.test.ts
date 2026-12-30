import { describe, expect, it } from 'vite-plus/test';
import { EMAIL_LOCALES, buildEmail } from './index';

describe('automatic message to a seeker', () => {
	it.each(EMAIL_LOCALES)(
		'%s keeps automatic message content out of the designed title and preview',
		(locale) => {
			const mail = buildEmail('mitteilung', locale);
			// Others may see the preview on a phone: no Träger, agency or
			// counselling name, the same subject as the new-message mail.
			expect(mail.subject).toBe(
				buildEmail('neue-nachricht', locale).subject
			);
			expect(mail.subject).not.toContain('{{');
			expect(mail.preheader).not.toContain('{{');
			expect(mail.preheader.trim()).not.toBe('');
			expect(mail.html).toContain('{{messageBody}}');
			expect(mail.text).toContain('{{messageBody}}');
		}
	);
});

describe('automatic message to a counsellor', () => {
	it.each(EMAIL_LOCALES)(
		'%s names the Träger in the subject and keeps the body of the message',
		(locale) => {
			const mail = buildEmail('mitteilung-beratung', locale);
			expect(mail.subject).toContain('{{platformName}}');
			expect(mail.preheader).toBe(
				buildEmail('mitteilung', locale).preheader
			);
			expect(mail.html).toContain('{{messageBody}}');
			expect(mail.text).toContain('{{messageBody}}');
		}
	);
});
