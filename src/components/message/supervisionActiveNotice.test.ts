import { describe, expect, it } from 'vite-plus/test';
import {
	parseSupervisionActiveNotice,
	supervisionActiveNoticeText
} from './supervisionActiveNotice';
import { parseMessagePrefixes } from './messageConstants';

const translate = (key: string, options?: { agencyName: string }) =>
	[key, ...Object.values(options ?? {})].join('|');

/* ORISO-Frontend#1315: UserService tells the advice seeker once, in her own
   room, that a supervisor of the counselling centre reads along. The payload
   names the counselling centre only. */
describe('supervision active notice (#1315)', () => {
	it('reads the counselling centre; the built-in draft text is not kept', () => {
		expect(
			parseSupervisionActiveNotice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: ' Beratungsstelle Springfield ',
				description: 'In dieser Beratung liest … mit.'
			})
		).toEqual({ agencyName: 'Beratungsstelle Springfield' });
	});

	it('reads a type with surrounding whitespace, as the prefix parser does', () => {
		expect(
			parseSupervisionActiveNotice({
				type: ' SUPERVISION_ACTIVE ',
				agencyName: 'BS'
			})
		).toEqual({ agencyName: 'BS' });
	});

	it('ignores a non-string field instead of throwing', () => {
		expect(
			parseSupervisionActiveNotice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: { id: 1 },
				description: 'Approved text.',
				wording: 'STORED'
			} as never)
		).toEqual({ agencyName: '', storedWording: 'Approved text.' });
		expect(
			parseMessagePrefixes(
				'[SYSTEM_NOTIFICATION]{"type":"SUPERVISION_ACTIVE","agencyName":{"id":1},"wording":"STORED","description":"Approved text."}'
			).systemNotificationSupervisionActive
		).toEqual({ agencyName: '', storedWording: 'Approved text.' });
	});

	it('keeps a stored (approved) wording', () => {
		expect(
			parseSupervisionActiveNotice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: 'BS',
				description: ' Approved text. ',
				wording: 'STORED'
			})
		).toEqual({ agencyName: 'BS', storedWording: 'Approved text.' });
	});

	it('rejects other types and a notice without any text', () => {
		expect(
			parseSupervisionActiveNotice({
				type: 'SUPERVISOR_REPLACED',
				agencyName: 'X'
			})
		).toBeNull();
		expect(
			parseSupervisionActiveNotice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: ' ',
				description: 'draft'
			})
		).toBeNull();
	});

	it('never carries a person, even when the payload has one', () => {
		const payload = {
			type: 'SUPERVISION_ACTIVE',
			agencyName: 'Beratungsstelle Springfield',
			username: 'Mona Simpson'
		};
		const notice = parseSupervisionActiveNotice(payload);
		expect(JSON.stringify(notice)).not.toContain('Mona');
	});

	it('words it in the reader language under a translated title', () => {
		expect(
			supervisionActiveNoticeText({ agencyName: 'BS' }, translate)
		).toEqual({
			title: 'message.supervisionActive.title',
			description: 'message.supervisionActive.description|BS'
		});
	});

	it('shows a stored wording as sent', () => {
		expect(
			supervisionActiveNoticeText(
				{ agencyName: 'BS', storedWording: 'Approved text.' },
				translate
			)
		).toEqual({
			title: 'message.supervisionActive.title',
			description: 'Approved text.'
		});
	});

	it('is parsed from the [SYSTEM_NOTIFICATION] envelope', () => {
		const parsed = parseMessagePrefixes(
			'[SYSTEM_NOTIFICATION]{"type":"SUPERVISION_ACTIVE","agencyName":"BS","description":"Text."}'
		);
		expect(parsed.isSystemNotification).toBe(true);
		expect(parsed.systemNotificationSupervisionActive).toEqual({
			agencyName: 'BS'
		});
	});
});
