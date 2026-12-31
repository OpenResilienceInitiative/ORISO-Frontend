import { describe, expect, it } from 'vite-plus/test';
import type { TFunction } from 'i18next';
import de from '../../../resources/i18n/de/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';
import { parseMessagePrefixes } from '../../message/messageConstants';
import {
	buildDeclineReplyPayload,
	callBackChoices,
	callBackTime,
	DECLINE_REPLY_CODES,
	declineReplyFields,
	declineReplyFrom,
	declineReplyText,
	stepCallBack
} from './declineReply';

const at = (hours: number, minutes = 0, day = 25) =>
	new Date(2026, 11, day, hours, minutes).getTime();

const t = ((key: string, values?: { time?: string }) =>
	values?.time ? `${key} ${values.time}` : key) as unknown as TFunction;

describe('quick replies to a call (FE#2584)', () => {
	it('carries code and time to the server and back', () => {
		const reply = { code: 'IN_MEETING', callBackAt: at(15, 30) } as const;
		expect(declineReplyFrom(declineReplyFields(reply))).toEqual(reply);
		expect(
			declineReplyFields({ code: 'CALL_LATER', callBackAt: null })
		).toEqual({ replyCode: 'CALL_LATER' });
	});

	it('takes no reply and an unknown one as none', () => {
		expect(declineReplyFrom({ replyCode: null })).toBeNull();
		expect(declineReplyFrom({ replyCode: 'NEW_ONE' })).toBeNull();
		expect(declineReplyFrom(undefined)).toBeNull();
	});

	it('steps in quarters of an hour, never into the past, up to tomorrow', () => {
		const now = at(14, 2);
		expect(stepCallBack(null, 'up', now)).toBe(at(14, 15));
		expect(stepCallBack(at(14, 15), 'up', now)).toBe(at(14, 30));
		expect(stepCallBack(at(14, 15), 'down', now)).toBeNull();
		expect(stepCallBack(null, 'down', now)).toBeNull();
		expect(stepCallBack(at(23, 45), 'up', now)).toBe(at(0, 0, 26));
		expect(stepCallBack(at(23, 45, 26), 'up', now)).toBe(at(23, 45, 26));
	});

	it('offers coming times only, each once, tomorrow included late in the evening', () => {
		for (const now of [at(7, 59), at(14, 2), at(23, 50)]) {
			const [none, ...times] = callBackChoices(now);
			expect(none).toBeNull();
			const sorted = [...(times as number[])].sort((a, b) => a - b);
			expect(times).toEqual(sorted);
			expect(new Set(times).size).toBe(times.length);
			expect(sorted[0]).toBeGreaterThan(now);
			expect(times).toContain(at(9, 0, 26));
		}
	});

	it('names the day only when it is not today, also for "de@informal"', () => {
		expect(callBackTime(at(15, 30), 'de@informal', at(14))).toBe('15:30');
		expect(callBackTime(at(9, 0, 26), 'de', at(14))).toMatch(/26.*09:00/);
	});

	it('words the sentence and adds the time only when there is one', () => {
		expect(
			declineReplyText(t, 'de', { code: 'CANNOT_TALK', callBackAt: null })
		).toBe('calls.declineReply.CANNOT_TALK');
		expect(
			declineReplyText(
				t,
				'de',
				{ code: 'CANNOT_TALK', callBackAt: at(15, 30) },
				at(14)
			)
		).toBe(
			'calls.declineReply.CANNOT_TALK calls.declineReply.suggestion 15:30'
		);
	});

	it('is read from a chat message, with its sentence as the preview', () => {
		const reply = { code: 'CALL_LATER', callBackAt: at(15, 30) } as const;
		const parsed = parseMessagePrefixes(
			`[SYSTEM_NOTIFICATION]${buildDeclineReplyPayload(reply, 'Später bitte.')}`
		);
		expect(parsed.systemNotificationDeclineReply).toEqual(reply);
		expect(parsed.cleanedMessage).toBe('Später bitte.');
		expect(
			parseMessagePrefixes(
				'[SYSTEM_NOTIFICATION]{"type":"OTHER","declineReply":{"replyCode":"CALL_LATER"}}'
			).systemNotificationDeclineReply
		).toBeNull();
	});

	it('has every reply in every language', () => {
		for (const locale of [de, en, fr, ru, ti, tr]) {
			const words: Record<string, string> = locale.calls.declineReply;
			DECLINE_REPLY_CODES.forEach((code) =>
				expect(words[code]).toBeTruthy()
			);
			expect(words.suggestion).toContain('{{time}}');
		}
	});
});
