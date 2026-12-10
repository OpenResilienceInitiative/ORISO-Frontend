import { describe, expect, it } from 'vite-plus/test';
import {
	EMAIL_AUDIENCE,
	EMAIL_CLASS,
	EMAIL_CONTENT,
	EMAIL_LOCALES,
	buildEmail
} from './index';

const occasions = [
	'bestaetigt',
	'verschoben',
	'abgesagt',
	'erinnerung'
] as const;
const roles = ['teilnahme', 'beratung'] as const;
/** What e-mail must not carry: it is not end-to-end encrypted. */
const appointmentDetail =
	/\{\{(?:appointment(?:Date|Time|Type)|location|mapUrl|current(?:Date|Time)|proposed(?:Date|Time))/;
const identifyingPlaceholder =
	/\{\{(?:group|topic|participant|counselor|consultant|location)/i;

describe('self-help appointment mail', () => {
	it.each(EMAIL_LOCALES)(
		'%s keeps inbox metadata neutral for every event and role',
		(locale) => {
			for (const occasion of occasions) {
				for (const role of roles) {
					const id =
						`selbsthilfe-termin-${occasion}-${role}` as const;
					const content = EMAIL_CONTENT[locale][id];
					const built = buildEmail(id, locale);
					expect(
						`${content.subject} ${content.preheader}`
					).not.toMatch(identifyingPlaceholder);
					if (role === 'teilnahme') {
						expect(`${built.html} ${built.text}`).not.toMatch(
							identifyingPlaceholder
						);
					}
					// ORISO-UserService#1874: no date or time anywhere.
					expect(
						`${content.subject} ${content.preheader} ${built.html} ${built.text}`
					).not.toMatch(appointmentDetail);
					expect(content.panel).toBeUndefined();
					expect(content.cta?.href).toBe('{{appointmentUrl}}');
					expect(EMAIL_AUDIENCE[id]).toBe(
						role === 'teilnahme' ? 'asker' : 'consultant'
					);
					expect(EMAIL_CLASS[id]).toBe(
						role === 'teilnahme' ? 'personal' : 'operational'
					);
					expect(built.text).toContain('{{appointmentUrl}}');
				}
			}
		}
	);
});

describe('appointment mails without appointment details (ORISO-UserService#1874)', () => {
	it.each(EMAIL_LOCALES)(
		'%s: termin and calendar-move-proposal name no date, time, type or place',
		(locale) => {
			for (const id of ['termin', 'calendar-move-proposal'] as const) {
				const content = EMAIL_CONTENT[locale][id];
				const built = buildEmail(id, locale);
				expect(
					`${content.subject} ${content.preheader} ${built.html} ${built.text}`
				).not.toMatch(appointmentDetail);
				expect(content.panel).toBeUndefined();
			}
			expect(buildEmail('termin', locale).text).toContain(
				'{{appointmentUrl}}'
			);
			expect(buildEmail('calendar-move-proposal', locale).text).toContain(
				'{{calendarUrl}}'
			);
		}
	);
});
