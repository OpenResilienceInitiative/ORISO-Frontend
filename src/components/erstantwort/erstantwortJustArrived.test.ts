import { describe, expect, it } from 'vitest';
import { isJustArrived, JUST_ARRIVED_MS } from './erstantwortJustArrived';

describe('isJustArrived', () => {
	const now = 1_765_000_000_000;

	it('is true for a first answer sent moments ago', () => {
		expect(isJustArrived(String(now - 2_000), now)).toBe(true);
	});

	it('is false once the answer is a minute old', () => {
		expect(isJustArrived(String(now - JUST_ARRIVED_MS), now)).toBe(false);
	});

	it('is false for a missing or unreadable time', () => {
		expect(isJustArrived(undefined, now)).toBe(false);
		expect(isJustArrived('not a time', now)).toBe(false);
	});

	it('is false for a time in the future (clock skew)', () => {
		expect(isJustArrived(String(now + 5_000), now)).toBe(false);
	});
});
