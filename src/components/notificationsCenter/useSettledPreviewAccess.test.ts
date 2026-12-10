// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import type { ConversationPreviewAccess } from './ConversationPreview';
import {
	PREVIEW_SETTLE_FALLBACK_MS,
	useSettledPreviewAccess
} from './useSettledPreviewAccess';

const access = (
	settled: boolean | undefined,
	readOnly = false
): ConversationPreviewAccess =>
	({
		settled,
		capabilities: { readOnlyReason: readOnly ? 'sessionUnknown' : null }
	}) as unknown as ConversationPreviewAccess;

const renderLatch = (initial: {
	roomKey: string | null;
	value?: ConversationPreviewAccess;
}) =>
	renderHook(
		({ roomKey, value }) => useSettledPreviewAccess(roomKey, value),
		{ initialProps: initial }
	);

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('useSettledPreviewAccess (#2924)', () => {
	it('passes a settled answer and a caller without a lookup model through', () => {
		const settled = access(true);
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: settled
		});
		expect(result.current).toBe(settled);
		rerender({ roomKey: '!a', value: undefined });
		expect(result.current).toBeUndefined();
	});

	it('shows the pending pane first, then falls back after the bound', () => {
		const pending = access(false);
		const { result } = renderLatch({ roomKey: '!a', value: pending });
		expect(result.current?.settled).toBe(false);
		act(() => {
			vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS - 1);
		});
		expect(result.current?.settled).toBe(false);
		act(() => {
			vi.advanceTimersByTime(1);
		});
		// The lookup never answered: the fail-closed result is shown, as before.
		expect(result.current?.settled).not.toBe(false);
		expect(result.current?.capabilities).toBe(pending.capabilities);
	});

	it('a lookup re-run for the same card keeps the last decision on screen', () => {
		const first = access(true);
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: first
		});
		const shown = [result.current];
		rerender({ roomKey: '!a', value: access(false) });
		shown.push(result.current);
		const again = access(true);
		rerender({ roomKey: '!a', value: again });
		shown.push(result.current);
		// chat → chat → chat: never the blank pane in between.
		expect(shown.every((value) => value?.settled !== false)).toBe(true);
		expect(shown[1]).toBe(first);
		expect(shown[2]).toBe(again);
	});

	it('a re-run that settles differently changes the pane once', () => {
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: access(true)
		});
		rerender({ roomKey: '!a', value: access(false) });
		const changed = access(true, true);
		rerender({ roomKey: '!a', value: changed });
		expect(result.current).toBe(changed);
	});

	it('another card does not inherit the previous card’s decision', () => {
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: access(true)
		});
		rerender({ roomKey: '!b', value: access(false) });
		expect(result.current?.settled).toBe(false);
	});

	it('the fallback does not outlive the card it was for', () => {
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: access(false)
		});
		act(() => {
			vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS);
		});
		expect(result.current?.settled).not.toBe(false);
		rerender({ roomKey: '!b', value: access(false) });
		expect(result.current?.settled).toBe(false);
	});

	it('a late answer after the fallback replaces it', () => {
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: access(false)
		});
		act(() => {
			vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS);
		});
		const late = access(true);
		rerender({ roomKey: '!a', value: late });
		expect(result.current).toBe(late);
	});

	it('review: a re-run that never answers ends fail-closed after the bound, not on the old answer', () => {
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: access(true)
		});
		const hung = access(false, true);
		rerender({ roomKey: '!a', value: hung });
		expect(result.current?.settled).not.toBe(false);
		act(() => {
			vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS);
		});
		// The old writable answer is gone; the fail-closed one is shown.
		expect(result.current?.capabilities).toBe(hung.capabilities);
	});

	it('review: going A → B (pending) → A does not bring back A’s old answer', () => {
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: access(true)
		});
		rerender({ roomKey: '!b', value: access(false) });
		rerender({ roomKey: '!a', value: access(false) });
		expect(result.current?.settled).toBe(false);
	});

	it('review: a card whose earlier wait expired waits again on a later visit', () => {
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: access(false)
		});
		act(() => {
			vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS);
		});
		rerender({ roomKey: '!a', value: access(true) });
		rerender({ roomKey: '!b', value: access(true) });
		rerender({ roomKey: '!a', value: access(false) });
		expect(result.current?.settled).toBe(false);
	});

	it('#2924 review: a refreshed session is taken over, so a re-run never shows an older one', () => {
		const first = { ...access(true), session: { item: { id: 5 } } };
		const refreshed = { ...access(true), session: { item: { id: 5 } } };
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: first as ConversationPreviewAccess
		});
		rerender({
			roomKey: '!a',
			value: refreshed as ConversationPreviewAccess
		});
		rerender({ roomKey: '!a', value: access(false) });
		expect(result.current?.session).toBe(refreshed.session);
	});

	it('#2924 review: a held answer that hides the conversation stays past the bound', () => {
		const hidden = {
			settled: true,
			capabilities: { readOnlyReason: 'notJoined', contentHidden: true }
		} as unknown as ConversationPreviewAccess;
		const { result, rerender } = renderLatch({
			roomKey: '!a',
			value: hidden
		});
		rerender({ roomKey: '!a', value: access(false, true) });
		act(() => {
			vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS);
		});
		expect(result.current).toBe(hidden);
	});

	it('review: an unchanged answer in a new object does not render twice', () => {
		let renders = 0;
		const { rerender } = renderHook(
			({ value }: { value: ConversationPreviewAccess }) => {
				renders += 1;
				return useSettledPreviewAccess('!a', value);
			},
			{ initialProps: { value: access(true) } }
		);
		const before = renders;
		rerender({ value: access(true) });
		expect(renders - before).toBe(1);
	});
});
