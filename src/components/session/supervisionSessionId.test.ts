import { describe, expect, it } from 'vite-plus/test';
import { supervisionSessionIdOf } from './supervisionSessionId';

/**
 * Supervision (ADR-008) belongs to a 1:1 case: `GET /sessions/{id}/supervisors`
 * takes a SESSION id. A group chat's `item.id` is a CHAT id from a separate
 * sequence, so the same number can name an unrelated case.
 */
describe('supervisionSessionIdOf', () => {
	it('returns the session id of a 1:1 case', () => {
		expect(
			supervisionSessionIdOf({
				isSession: true,
				isGroup: false,
				item: { id: 42 }
			})
		).toBe(42);
	});

	it('accepts a numeric string id', () => {
		expect(
			supervisionSessionIdOf({ isSession: true, item: { id: '42' } })
		).toBe(42);
	});

	it('keeps the negative id of a practice case', () => {
		expect(
			supervisionSessionIdOf({ isSession: true, item: { id: -1 } })
		).toBe(-1);
	});

	it('never treats a group chat id as a session id', () => {
		expect(
			supervisionSessionIdOf({
				isGroup: true,
				isSession: false,
				item: { id: 42 }
			})
		).toBeUndefined();
	});

	it('stays closed for a group chat even if it is wrongly flagged as a session', () => {
		expect(
			supervisionSessionIdOf({
				isGroup: true,
				isSession: true,
				item: { id: 42 }
			})
		).toBeUndefined();
	});

	it('fails closed when the conversation is not flagged as a session', () => {
		expect(supervisionSessionIdOf({ item: { id: 42 } })).toBeUndefined();
	});

	it.each([undefined, null, 0, 1.5, Number.NaN, 'abc'])(
		'returns undefined for a missing or invalid id (%s)',
		(id) => {
			expect(
				supervisionSessionIdOf({
					isSession: true,
					item: { id: id as number }
				})
			).toBeUndefined();
		}
	);

	it('returns undefined without an active session', () => {
		expect(supervisionSessionIdOf(undefined)).toBeUndefined();
	});
});
