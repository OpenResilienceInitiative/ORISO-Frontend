import { describe, expect, it } from 'vite-plus/test';
import { nextTypingUsersState } from './typingUsersState';

describe('nextTypingUsersState', () => {
	it('keeps the previous array when nobody is typing, so React skips the render', () => {
		const previous: never[] = [];
		expect(nextTypingUsersState(previous, [])).toBe(previous);
	});

	it('keeps the previous array when the same people are still typing', () => {
		const previous = [{ userId: '@a:x', name: 'Anna' }];
		expect(
			nextTypingUsersState(previous, [{ userId: '@a:x', name: 'Anna' }])
		).toBe(previous);
	});

	it('takes the new list when someone starts or stops typing', () => {
		const previous = [{ userId: '@a:x', name: 'Anna' }];
		const started = [...previous, { userId: '@b:x', name: 'Ben' }];
		expect(nextTypingUsersState(previous, started)).toBe(started);
		expect(nextTypingUsersState(started, [])).toEqual([]);
	});

	it('takes the new list when a name resolves', () => {
		const previous = [{ userId: '@a:x', name: 'a' }];
		const next = [{ userId: '@a:x', name: 'Anna' }];
		expect(nextTypingUsersState(previous, next)).toBe(next);
	});
});
