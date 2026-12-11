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
			supervisionSessionIdOf({ isGroup: false, item: { id: 42 } })
		).toBe(42);
	});

	it('accepts a numeric string id', () => {
		expect(supervisionSessionIdOf({ item: { id: '42' } })).toBe(42);
	});

	it.each([
		['self-help group / event chat', 'SELF_HELP'],
		['internal colleagues chat', 'INTERNAL_GROUP'],
		['group chat of unknown type', undefined]
	])(
		'never treats the chat id of a %s as a session id',
		(_label, conversationType) => {
			expect(
				supervisionSessionIdOf({
					isGroup: true,
					item: { id: 42, conversationType }
				})
			).toBeUndefined();
		}
	);

	it.each([undefined, null, 0, -1, Number.NaN, 'abc'])(
		'returns undefined for a missing or invalid id (%s)',
		(id) => {
			expect(
				supervisionSessionIdOf({ item: { id: id as number } })
			).toBeUndefined();
		}
	);

	it('returns undefined without an active session', () => {
		expect(supervisionSessionIdOf(undefined)).toBeUndefined();
	});
});
