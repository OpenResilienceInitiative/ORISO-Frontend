import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import {
	ADVICE_SEEKER_SWITCHES,
	CONSULTANT_SWITCHES,
	switchForOccasion
} from '../components/profile/EmailNotifications/notificationMatrix';
import {
	EMAIL_AUDIENCE,
	EMAIL_CLASS,
	emailIsUnsubscribable
} from './content/emailCatalogue';
import { EMAIL_CONTENT, EMAIL_IDS, EMAIL_LOCALES, buildEmail } from './index';

/**
 * `addon-nachricht` is the ORISO frame around a notification an add-on wrote
 * (ADR-034, contract oriso-addon/v1). UserService fills subject, body and the
 * action block after checking the add-on's text; this kit only owns the frame.
 * Unlike `einladung-freitext` it is an ordinary service mail to advice seekers
 * and counsellors, so it keeps the unsubscribe link and resolves to the
 * new-message switch UserService sends it under.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = (dialect: string, locale: string, file: string): string =>
	path.join(here, 'dist', dialect, locale, file);

describe('addon-nachricht', () => {
	it('is an unsubscribable service mail in the catalogue', () => {
		expect(EMAIL_IDS).toContain('addon-nachricht');
		expect(EMAIL_CLASS['addon-nachricht']).toBe('service');
		expect(EMAIL_AUDIENCE['addon-nachricht']).toBe('asker');
		expect(emailIsUnsubscribable('addon-nachricht')).toBe(true);
	});

	it('unsubscribes through the new-message switch of either role', () => {
		expect(
			switchForOccasion(ADVICE_SEEKER_SWITCHES, 'addon-nachricht')?.id
		).toBe('newMessage');
		expect(
			switchForOccasion(CONSULTANT_SWITCHES, 'addon-nachricht')?.id
		).toBe('newMessage');
	});

	describe.each([...EMAIL_LOCALES])('%s', (locale) => {
		it('leaves subject, body and button to the sender', () => {
			const { subject, html, text } = buildEmail(
				'addon-nachricht',
				locale
			);
			expect(subject).toBe('{{subject}}');
			for (const part of [html, text]) {
				expect(part).toContain('{{actionLabel}}');
				expect(part).toContain('{{actionUrl}}');
				expect(part).toContain('{{unsubscribeUrl}}');
				expect(part).not.toContain('{{ctaBlock}}');
			}
			// The whole link stays visible under the button (delphi: survey
			// invitations show the URL), with the kit's copy-link lead-in.
			expect(html.split('{{actionUrl}}').length).toBeGreaterThanOrEqual(
				3
			);
			expect(html).toContain('{{bodyHtml}}');
			expect(html).toContain('{{preheader}}');
			expect(text).toContain('{{bodyText}}');
		});

		it('carries no fixed button and no invitation wording', () => {
			const { html, text } = buildEmail('addon-nachricht', locale);
			expect(html).not.toContain('{{loginUrl}}');
			expect(text).not.toContain('{{loginUrl}}');
			expect(html).not.toContain('{{assuranceBlock}}');
			expect(html).not.toContain('{{dataNoticeBlock}}');
		});

		it('makes no encryption promise, which holds for chat messages only', () => {
			const { html, text } = buildEmail('addon-nachricht', locale);
			const promise = EMAIL_CONTENT[locale]['neue-nachricht'].assurance;
			expect(promise).toBeTruthy();
			expect(html).not.toContain(promise);
			expect(text).not.toContain(promise);
		});

		it('is in the committed plain build output', () => {
			const built = buildEmail('addon-nachricht', locale);
			expect(
				readFileSync(
					dist('plain', locale, 'addon-nachricht.html'),
					'utf8'
				)
			).toBe(built.html);
			expect(
				readFileSync(
					dist('plain', locale, 'addon-nachricht.txt'),
					'utf8'
				)
			).toBe(built.text);
		});

		it('ships in no engine dialect, whose escaping would print the body as text', () => {
			expect(
				existsSync(dist('thymeleaf', locale, 'addon-nachricht.html'))
			).toBe(false);
			expect(
				existsSync(
					dist('freemarker', locale, 'addon-nachricht.html.ftl')
				)
			).toBe(false);
		});
	});
});
