import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import {
	EMAIL_CONTENT,
	EMAIL_INVITE_IDS,
	EMAIL_LOCALES,
	buildEmail,
	emailProtectedPaths
} from './index';
import { EMAIL_DATA_NOTICE_MARKER } from './kit/emailMolecules';

/**
 * US#1029: an invitation reaches a person whose name and work address an
 * administrator entered, so Art. 14 GDPR / § 16 KDG require a data-protection
 * notice in that first mail. This suite fails as soon as one invite mail, in
 * one language, lacks it.
 *
 * `konto-einrichten` carries the notice itself. `einladung-freitext` is also
 * the frame for plain notices without an invitation (e.g. "contract
 * signed"), so it carries a `{{dataNoticeBlock}}` slot that UserService fills
 * only for an invitation, from the fragment it exports out of the same copy.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = (locale: string, file: string): string =>
	readFileSync(path.join(here, 'dist', 'plain', locale, file), 'utf8');

describe('invite data-protection notice (US#1029)', () => {
	it('covers both invite mails', () => {
		expect([...EMAIL_INVITE_IDS].sort()).toEqual([
			'einladung-freitext',
			'konto-einrichten'
		]);
	});

	describe.each([...EMAIL_LOCALES])('%s', (locale) => {
		describe.each([...EMAIL_INVITE_IDS])('%s', (id) => {
			const content = EMAIL_CONTENT[locale][id];

			it('has the notice copy: controller, source, purpose, rights and the full notice', () => {
				const notice = content.dataNotice;
				expect(
					notice,
					`${locale}/${id} has no dataNotice`
				).toBeDefined();
				expect(notice!.heading).toMatch(/Art\. 14/);
				expect(notice!.heading).toMatch(/§ 16 KDG/);
				expect(notice!.text).toContain('{{dataControllerName}}');
				expect(notice!.text).toContain('{{offeringName}}');
				expect(notice!.link.href).toBe('{{privacyUrl}}');
				expect(notice!.link.label.trim()).not.toBe('');
			});

			it('shares heading, controller, rights and link with the other invite mail', () => {
				const invitation =
					EMAIL_CONTENT[locale]['einladung-freitext'].dataNotice!;
				expect(content.dataNotice!.heading).toBe(invitation.heading);
				expect(content.dataNotice!.link).toEqual(invitation.link);
			});

			it('protects the notice like the other privacy claims', () => {
				expect(emailProtectedPaths(id)).toEqual(
					expect.arrayContaining([
						'dataNotice.heading',
						'dataNotice.text',
						'dataNotice.link.label'
					])
				);
			});
		});

		it('konto-einrichten shows the notice in both parts', () => {
			const { html, text } = buildEmail('konto-einrichten', locale);
			const notice =
				EMAIL_CONTENT[locale]['konto-einrichten'].dataNotice!;
			expect(html).toContain(EMAIL_DATA_NOTICE_MARKER);
			expect(text).toContain(notice.heading);
			expect(text).toContain(`${notice.link.label}: {{privacyUrl}}`);
		});

		// An invitation that is not accepted is purged after the retention
		// period (account-invite.retention.days); an account an administrator
		// already created stays, so its setup mail must not promise deletion.
		it('promises the invitation retention only where it applies', () => {
			expect(
				EMAIL_CONTENT[locale]['einladung-freitext'].dataNotice!.text
			).toContain('90');
			expect(
				EMAIL_CONTENT[locale]['konto-einrichten'].dataNotice!.text
			).not.toContain('90');
		});

		it('einladung-freitext leaves the slot for UserService in both parts', () => {
			const { html, text } = buildEmail('einladung-freitext', locale);
			expect(html).toContain('{{dataNoticeBlock}}');
			expect(text).toContain('{{dataNoticeBlock}}');
			expect(html).not.toContain(EMAIL_DATA_NOTICE_MARKER);
		});

		it('is in the committed plain build output', () => {
			expect(dist(locale, 'konto-einrichten.html')).toContain(
				EMAIL_DATA_NOTICE_MARKER
			);
			expect(dist(locale, 'einladung-freitext.html')).toContain(
				'{{dataNoticeBlock}}'
			);
			expect(dist(locale, 'einladung-freitext.txt')).toContain(
				'{{dataNoticeBlock}}'
			);
		});
	});
});
