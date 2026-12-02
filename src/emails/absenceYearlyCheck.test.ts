import { describe, expect, it } from 'vite-plus/test';
import { EMAIL_LOCALES, buildEmail, emailShipsInDialect } from './index';
import { emailListRowMarkup } from './kit/emailAtoms';

/** ORISO-Frontend#2500: the yearly list of absences without an end date. */
describe('absence yearly check mail', () => {
	it.each(EMAIL_LOCALES)(
		'%s carries the row slots UserService fills, and names nobody in the inbox',
		(locale) => {
			const mail = buildEmail('absence-yearly-check', locale);
			expect(mail.html).toContain('{{absentCounsellorRowsHtml}}');
			expect(mail.html).toContain('{{adminUrl}}');
			expect(mail.text).toContain('{{absentCounsellorRowsText}}');
			expect(mail.text).toContain('{{adminUrl}}');
			expect(`${mail.subject} ${mail.preheader}`).not.toMatch(
				/\{\{counsellor/i
			);
		}
	);

	it('ships in the plain dialect only, because its rows are markup', () => {
		expect(emailShipsInDialect('absence-yearly-check', 'plain')).toBe(true);
		expect(emailShipsInDialect('absence-yearly-check', 'thymeleaf')).toBe(
			false
		);
	});

	it('renders a row whose name links and keeps the three placeholders', () => {
		const row = emailListRowMarkup(
			['{{counsellorName}}', '{{absentSince}}'],
			{
				href: '{{counsellorUrl}}'
			}
		);
		expect(row).toContain('<a href="{{counsellorUrl}}"');
		expect(row).toContain('>{{counsellorName}}</a>');
		expect(row).toContain('{{absentSince}}');
		expect(row).not.toContain('{{primaryColor}}');
	});
});
