import { describe, expect, it } from 'vite-plus/test';
import type { ListItemInterface } from '../interfaces/SessionsDataInterface';
import { mergeEnquiryRows, mergeSessionRows } from './mergeSessionRows';

/** #3138: only the live queue knows why a counsellor cannot accept a row. */
describe('the accept block of a waiting live chat', () => {
	const session = {
		id: 91,
		status: 1,
		conversationType: 'LIVE_CHAT'
	};
	const registeredRow = { session } as ListItemInterface;
	const queueRow = {
		session,
		queuePresence: { asleep: false, secondsUntilRemoved: 700 },
		acceptBlockedReason: 'CENTRE_INACTIVE'
	} as ListItemInterface;

	it.each([
		['the queue answers last', [registeredRow], [queueRow]],
		['the queue answers first', [queueRow], [registeredRow]]
	])('stays on a guest listed in both feeds: %s', (_, first, next) => {
		expect(mergeEnquiryRows(first, next)).toMatchObject([
			{ acceptBlockedReason: 'CENTRE_INACTIVE' }
		]);
	});

	it('ends with the first fresh answer without it', () => {
		const [row] = mergeSessionRows([queueRow], [registeredRow]);

		expect(row.queuePresence).toEqual(queueRow.queuePresence);
		expect(row.acceptBlockedReason).toBeUndefined();
	});
});
