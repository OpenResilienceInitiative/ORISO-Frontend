// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vite-plus/test';
import {
	PANE_PENDING_LIMIT_MS,
	PaneModeInput,
	useStablePaneMode
} from './useStablePaneMode';

const base: PaneModeInput = {
	selectedId: 'a',
	wantsConversation: true,
	keepsDetailWhenHidden: true,
	settled: false,
	hidesContent: false
};

/** Renders the hook through a sequence of inputs and records every mode. */
const modesThrough = (steps: Partial<PaneModeInput>[]) => {
	const { result, rerender } = renderHook(
		(input: PaneModeInput) => useStablePaneMode(input).mode,
		{ initialProps: { ...base, ...steps[0] } }
	);
	const modes = [result.current];
	steps.slice(1).forEach((step) => {
		rerender({ ...base, ...step });
		modes.push(result.current);
	});
	return modes;
};

/** The distinct modes in order, i.e. what the person sees change. */
const visibleChanges = (modes: string[]) =>
	modes.filter((mode, index) => index === 0 || modes[index - 1] !== mode);

describe('useStablePaneMode (#2924 R: one pane change per click)', () => {
	it('shows the text view when the card does not want its conversation', () => {
		expect(modesThrough([{ wantsConversation: false }])).toEqual([
			'details'
		]);
	});

	it('waits for the lookups instead of guessing the conversation first', () => {
		expect(
			modesThrough([
				{ settled: false },
				{ settled: true, hidesContent: false }
			])
		).toEqual(['pending', 'conversation']);
	});

	it('goes straight from waiting to the text view for a hidden call entry', () => {
		// Before: conversation → hidden → conversation (673 ms, measured on Dev).
		expect(
			visibleChanges(
				modesThrough([
					{ settled: false },
					{ settled: true, hidesContent: true }
				])
			)
		).toEqual(['pending', 'details']);
	});

	it('keeps a message entry in its conversation even when it hides content', () => {
		// Message entries keep their notice in the conversation pane (#2226).
		expect(
			modesThrough([
				{
					keepsDetailWhenHidden: false,
					settled: true,
					hidesContent: true
				}
			])
		).toEqual(['conversation']);
	});

	it('does not make a message entry wait for the lookups', () => {
		expect(
			modesThrough([{ keepsDetailWhenHidden: false, settled: false }])
		).toEqual(['conversation']);
	});

	it('falls back to the conversation when a lookup never answers', () => {
		vi.useFakeTimers();
		try {
			const { result } = renderHook(() =>
				useStablePaneMode({ ...base, settled: false })
			);
			expect(result.current.mode).toBe('pending');
			act(() => {
				vi.advanceTimersByTime(PANE_PENDING_LIMIT_MS - 1);
			});
			expect(result.current.mode).toBe('pending');
			act(() => {
				vi.advanceTimersByTime(1);
			});
			expect(result.current.mode).toBe('conversation');
		} finally {
			vi.useRealTimers();
		}
	});

	it('holds the decided pane while a refresh re-runs the lookups', () => {
		// A poll, a mark-as-read reconciliation or a Matrix room update makes
		// the lookups briefly unsettled again; the pane must not flip back.
		const modes = modesThrough([
			{ settled: false },
			{ settled: true, hidesContent: true },
			{ settled: false },
			{ settled: false, hidesContent: false },
			{ settled: true, hidesContent: true }
		]);
		expect(visibleChanges(modes)).toEqual(['pending', 'details']);
	});

	it('follows a real change once the lookups settle again', () => {
		// Access granted later (e.g. a knock accepted): one change, no flicker.
		const modes = modesThrough([
			{ settled: true, hidesContent: true },
			{ settled: false },
			{ settled: true, hidesContent: false }
		]);
		expect(visibleChanges(modes)).toEqual(['details', 'conversation']);
	});

	it('does not carry a decision over to another card', () => {
		const modes = modesThrough([
			{ selectedId: 'a', settled: true, hidesContent: true },
			{ selectedId: 'b', settled: false }
		]);
		expect(modes).toEqual(['details', 'pending']);
	});

	it('switches at once when the person toggles to the text view and back', () => {
		const modes = modesThrough([
			{ settled: true },
			{ settled: true, wantsConversation: false },
			{ settled: true, wantsConversation: true }
		]);
		expect(modes).toEqual(['conversation', 'details', 'conversation']);
	});

	it('keeps the hint of a held text view while a refresh re-runs the lookups', () => {
		// While unsettled the preview fails closed with another reason; the
		// hint must not jump to "not your case" and back.
		const { result, rerender } = renderHook(
			(input: PaneModeInput) => useStablePaneMode(input),
			{
				initialProps: {
					...base,
					settled: true,
					hidesContent: true,
					hiddenReason: 'notJoined'
				}
			}
		);
		expect(result.current).toEqual({
			mode: 'details',
			hiddenReason: 'notJoined'
		});
		rerender({
			...base,
			settled: false,
			hidesContent: true,
			hiddenReason: 'sessionUnknown'
		});
		expect(result.current).toEqual({
			mode: 'details',
			hiddenReason: 'notJoined'
		});
	});

	it('changes at most once for a click on a call card while lookups trickle in', () => {
		// The Dev measurement for "Case handover offer": four pane states.
		const modes = modesThrough([
			{ selectedId: 'offer', settled: false },
			{ selectedId: 'offer', settled: false, hidesContent: true },
			{ selectedId: 'offer', settled: true, hidesContent: false },
			{ selectedId: 'offer', settled: false, hidesContent: false },
			{ selectedId: 'offer', settled: true, hidesContent: false }
		]);
		expect(visibleChanges(modes)).toEqual(['pending', 'conversation']);
	});
});
