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
	it('reads the counselling centre and the stored wording', () => {
		expect(
			parseSupervisionActiveNotice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: ' Beratungsstelle Springfield ',
				description: ' In dieser Beratung liest … mit. '
			})
		).toEqual({
			agencyName: 'Beratungsstelle Springfield',
			description: 'In dieser Beratung liest … mit.'
		});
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
				description: ''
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

	it('shows the stored wording under a translated title', () => {
		expect(
			supervisionActiveNoticeText(
				{ agencyName: 'BS', description: 'Stored text.' },
				translate
			)
		).toEqual({
			title: 'message.supervisionActive.title',
			description: 'Stored text.'
		});
	});

	it('words it here when the server sent no text', () => {
		expect(
			supervisionActiveNoticeText({ agencyName: 'BS' }, translate)
		).toEqual({
			title: 'message.supervisionActive.title',
			description: 'message.supervisionActive.description|BS'
		});
	});

	it('is parsed from the [SYSTEM_NOTIFICATION] envelope', () => {
		const parsed = parseMessagePrefixes(
			'[SYSTEM_NOTIFICATION]{"type":"SUPERVISION_ACTIVE","agencyName":"BS","description":"Text."}'
		);
		expect(parsed.isSystemNotification).toBe(true);
		expect(parsed.systemNotificationSupervisionActive).toEqual({
			agencyName: 'BS',
			description: 'Text.'
		});
		// The list preview reads the sentence, never the JSON.
		expect(parsed.cleanedMessage).toBe('Text.');
	});
});
