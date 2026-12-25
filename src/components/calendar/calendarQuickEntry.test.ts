import { describe, expect, it } from 'vite-plus/test';
import de from '../../resources/i18n/de/common.json';
import en from '../../resources/i18n/en/common.json';
import fr from '../../resources/i18n/fr/common.json';
import ru from '../../resources/i18n/ru/common.json';
import ti from '../../resources/i18n/ti/common.json';
import tr from '../../resources/i18n/tr/common.json';
import {
	entryFitsNames,
	fieldsFromEntry,
	durationChoices,
	nameFits,
	parseQuickEntry,
	quickEntryGaps,
	rangeFromFields
} from './calendarQuickEntry';

// Monday 16 November 2026, 09:50.
const now = new Date(2026, 10, 16, 9, 50);
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m);
const conversations = [
	{ sessionId: 4401, username: 'ruhiges_yak' },
	{ sessionId: 4402, username: 'mutige_eule' }
];

describe('parseQuickEntry', () => {
	it('reads weekday, hour and kind in German', () => {
		const entry = parseQuickEntry('Do 14 Uhr Video', { now });
		expect(entry).toEqual({
			kind: 'video',
			start: at(19, 14),
			end: at(19, 15)
		});
	});

	it('reads the free-hour pills in both languages', () => {
		expect(parseQuickEntry('morgen 9:00', { now }).start).toEqual(
			at(17, 9)
		);
		expect(parseQuickEntry('tomorrow 9:00', { now }).start).toEqual(
			at(17, 9)
		);
		expect(parseQuickEntry('Mi 9:00', { now }).start).toEqual(at(18, 9));
		expect(parseQuickEntry('Wed 09:00', { now }).start).toEqual(at(18, 9));
	});

	it('reads a range, a date and a conversation', () => {
		expect(
			parseQuickEntry('18.11. 10-11:30 Telefon mutige', {
				now,
				conversations
			})
		).toEqual({
			kind: 'phone',
			start: at(18, 10),
			end: at(18, 11, 30),
			sessionId: 4402,
			endGiven: true,
			nameWords: ['mutige']
		});
	});

	it('rejects minutes past 59 instead of rolling them over (review 4574775701)', () => {
		expect(parseQuickEntry('morgen 9:90 blocker', { now }).start).toBe(
			undefined
		);
		expect(parseQuickEntry('morgen 9:00-10:75 blocker', { now }).end).toBe(
			undefined
		);
	});

	it('prefers the exact username and refuses an ambiguous part (review 4574775704)', () => {
		const owls = [
			{ sessionId: 1, username: 'mutige_eule' },
			{ sessionId: 2, username: 'eule' },
			{ sessionId: 3, username: 'stille_eule' }
		];
		expect(
			parseQuickEntry('morgen 10 Video eule', {
				now,
				conversations: owls
			}).sessionId
		).toBe(2);
		expect(
			parseQuickEntry('morgen 10 Video mutige', {
				now,
				conversations: owls
			}).sessionId
		).toBe(1);
		expect(
			parseQuickEntry('morgen 10 Video _eule', {
				now,
				conversations: owls.filter((c) => c.sessionId !== 2)
			}).sessionId
		).toBeUndefined();
	});

	it('never finds a person through a filler word (review 4577586483)', () => {
		const entry = parseQuickEntry('Video mit Eule morgen 14 Uhr', {
			now,
			conversations: [{ sessionId: 88, username: 'schmitt88' }]
		});
		expect(entry.sessionId).toBeUndefined();
		expect(entry.ambiguous).toBeUndefined();
		// Day, time and kind still read.
		expect(entry.kind).toBe('video');
		expect(entry.start).toEqual(at(17, 14));
	});

	it('skips the words it read as day, time or kind (review 4577586483)', () => {
		const people = [
			{ sessionId: 1, username: 'telefonmann' },
			{ sessionId: 2, username: 'morgenstern' },
			{ sessionId: 3, username: 'uhrwerk' },
			{ sessionId: 4, username: 'mutige_eule' }
		];
		expect(
			parseQuickEntry('Telefon morgen 10 Uhr mit eule', {
				now,
				conversations: people
			}).sessionId
		).toBe(4);
		expect(
			parseQuickEntry('tomorrow 2pm call with mutige', {
				now,
				conversations: people
			}).sessionId
		).toBe(4);
	});

	it('gives a chat half an hour and moves a past hour to tomorrow', () => {
		const entry = parseQuickEntry('8 Uhr chat', { now });
		expect(entry.start).toEqual(at(17, 8));
		expect(entry.end).toEqual(at(17, 8, 30));
	});

	it('understands pm and a picked kind', () => {
		const entry = parseQuickEntry('tomorrow 2pm', { now, kind: 'blocker' });
		expect(entry.kind).toBe('blocker');
		expect(entry.start).toEqual(at(17, 14));
	});
});

describe('quickEntryGaps', () => {
	it('names what is missing', () => {
		expect(quickEntryGaps({})).toEqual(['when', 'kind']);
		expect(
			quickEntryGaps({ kind: 'video', start: at(17, 9), end: at(17, 10) })
		).toEqual(['who']);
		expect(
			quickEntryGaps({
				kind: 'blocker',
				start: at(17, 9),
				end: at(17, 10)
			})
		).toEqual([]);
	});
});

describe('quick entry fields', () => {
	it('prefills only what the line names', () => {
		expect(fieldsFromEntry({})).toEqual({});
		expect(
			fieldsFromEntry({
				start: at(19, 14),
				end: at(19, 15),
				endGiven: true
			})
		).toEqual({ date: '2026-11-19', time: '14:00', duration: 60 });
		// 14:00–15:20 stays 80 minutes, not the nearest choice (test C2).
		expect(
			fieldsFromEntry({
				start: at(19, 14),
				end: at(19, 15, 20),
				endGiven: true
			}).duration
		).toBe(80);
		expect(fieldsFromEntry({ start: at(19, 14) })).toEqual({
			date: '2026-11-19',
			time: '14:00'
		});
	});

	it('keeps the chosen duration when the line names only a start (review 4574775708)', () => {
		const typed = parseQuickEntry('morgen 14 Uhr', { now });
		expect(fieldsFromEntry(typed)).toEqual({
			date: '2026-11-17',
			time: '14:00'
		});
	});

	it('saves from the fields, with the chosen duration', () => {
		expect(
			rangeFromFields({ date: '2026-11-19', time: '14:00', duration: 45 })
		).toEqual({ start: at(19, 14), end: at(19, 14, 45) });
		expect(
			rangeFromFields({ date: '2026-11-19', time: '' })
		).toBeUndefined();
		expect(rangeFromFields({ time: '14:00' })).toBeUndefined();
	});

	it('keeps a typed range longer than two hours whole (test C2)', () => {
		const typed = parseQuickEntry('2.12. 9-12:30 Sperrzeit', { now });
		const fields = fieldsFromEntry(typed);
		expect(fields.duration).toBe(210);
		const range = rangeFromFields(fields)!;
		expect(range.end.getHours()).toBe(12);
		expect(range.end.getMinutes()).toBe(30);
	});

	it('offers a typed length beside the five choices, in order', () => {
		expect(durationChoices(60)).toEqual([30, 45, 60, 90, 120]);
		expect(durationChoices(210)).toEqual([30, 45, 60, 90, 120, 210]);
		expect(durationChoices(80)).toEqual([30, 45, 60, 80, 90, 120]);
	});
});

describe('quick entry placeholder examples (review 4574779949)', () => {
	const LANGUAGES = { de, en, fr, ru, ti, tr } as Record<
		string,
		{
			calendar: {
				quick: { placeholder: string };
				kinds: Record<string, string>;
			};
		}
	>;
	/** Languages whose weekday names the parser does not read. */
	const OTHER = { fr: 'fr-FR', ru: 'ru-RU', ti: 'ti-ER', tr: 'tr-TR' };
	const words = (text: string) =>
		text
			.toLowerCase()
			.split(/[\s,]+/)
			.map((w) => w.replace(/\.$/, ''))
			.filter(Boolean);

	it.each(Object.entries(OTHER))(
		'%s names no weekday the parser cannot read',
		(language, locale) => {
			const names = [15, 16, 17, 18, 19, 20, 21].flatMap((day) =>
				(['short', 'long'] as const).map((weekday) =>
					new Intl.DateTimeFormat(locale, { weekday })
						.format(new Date(2026, 10, day))
						.toLowerCase()
						.replace(/\.$/, '')
				)
			);
			const example = words(
				LANGUAGES[language].calendar.quick.placeholder
			);
			expect(example.filter((w) => names.includes(w))).toEqual([]);
		}
	);

	it.each(Object.keys(LANGUAGES))(
		'%s names only kinds the parser reads, at 14:00',
		(language) => {
			const { placeholder } = LANGUAGES[language].calendar.quick;
			const parsed = parseQuickEntry(placeholder, { now });
			expect(parsed.start?.getHours()).toBe(14);
			Object.entries(LANGUAGES[language].calendar.kinds)
				.filter(([, label]) =>
					words(placeholder).includes(label.toLowerCase())
				)
				.forEach(([kind]) => expect(parsed.kind).toBe(kind));
		}
	);
});

describe('parseQuickEntry — four digits as a time (test finding C9)', () => {
	const now = new Date(2026, 10, 16, 9, 50);
	it('reads "1030" as 10:30 and "930" as 9:30', () => {
		expect(parseQuickEntry('morgen 1030 Video', { now }).start).toEqual(
			new Date(2026, 10, 17, 10, 30)
		);
		expect(parseQuickEntry('morgen 930 Video', { now }).start).toEqual(
			new Date(2026, 10, 17, 9, 30)
		);
	});
	it('reads no time from "2575"', () => {
		expect(
			parseQuickEntry('morgen 2575 Video', { now }).start
		).toBeUndefined();
	});
});

describe('names typed in "Mit wem?" (#2744)', () => {
	it('keeps what is left of the line as name words', () => {
		expect(
			parseQuickEntry('Do 14 Uhr Video mut', { now, conversations })
				.nameWords
		).toEqual(['mut']);
		expect(
			parseQuickEntry('morgen 9 Uhr', { now, conversations }).nameWords
		).toBeUndefined();
	});

	it('narrows entries to the name typed', () => {
		expect(entryFitsNames({ title: 'mutige_eule' }, ['mut'])).toBe(true);
		expect(entryFitsNames({ title: 'stiller_fuchs' }, ['mut'])).toBe(false);
		expect(entryFitsNames({ title: 'stiller_fuchs' }, [])).toBe(true);
		expect(
			entryFitsNames(
				{
					title: undefined,
					meeting: {
						colleagueId: 'kaya',
						colleagueName: 'A. Kaya',
						status: 'confirmed',
						invited: false
					}
				},
				['kaya']
			)
		).toBe(true);
	});

	it('fits a name by any typed word, as the parser does', () => {
		expect(nameFits('mutige_eule', ['mut'])).toBe(true);
		expect(nameFits('A. Kaya', ['xyz'])).toBe(false);
		expect(nameFits('A. Kaya', [])).toBe(true);
	});

	it('counts a picked colleague as "with whom"', () => {
		expect(
			quickEntryGaps({
				kind: 'video',
				start: new Date(2026, 10, 19, 14),
				end: new Date(2026, 10, 19, 15),
				colleagueId: 'kaya'
			})
		).toEqual([]);
	});
});
