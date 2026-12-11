import { describe, expect, it } from 'vite-plus/test';
import {
	channelListMaxHeight,
	KIND_DETAILS_GAP,
	KIND_DETAILS_MIN_HEIGHT,
	kindDetailsMaxHeight,
	MIN_CHANNEL_LIST_HEIGHT,
	placeChannelMenu,
	showsKindDetails
} from './channelMenuPlacement';

/**
 * Review v6 (T20): the card must never be cut by the viewport or slide
 * behind the composer — it clamps its height (the list scrolls inside) and
 * the FAB's card flips below the FAB when there is no room above.
 */
describe('placeChannelMenu', () => {
	// A 480 px tall container; the FAB sits near the bottom (y 400–456).
	const fabNearBottom = {
		anchorTop: 400,
		anchorBottom: 456,
		boundsTop: 0,
		boundsBottom: 480
	};

	it('opens on the preferred side and offers all the room there', () => {
		expect(
			placeChannelMenu({
				...fabNearBottom,
				needed: 300,
				prefer: 'up'
			})
		).toEqual({ side: 'up', maxHeight: 396 });
	});

	it('clamps to the preferred side when it does not fit but is still the larger side', () => {
		expect(
			placeChannelMenu({
				...fabNearBottom,
				needed: 600,
				prefer: 'up'
			})
		).toEqual({ side: 'up', maxHeight: 396 });
	});

	it('flips to the other side when the preferred side is too small and the other one is larger', () => {
		// FAB near the top (y 24–80): 20 px above, 396 px below.
		expect(
			placeChannelMenu({
				anchorTop: 24,
				anchorBottom: 80,
				boundsTop: 0,
				boundsBottom: 480,
				needed: 300,
				prefer: 'up'
			})
		).toEqual({ side: 'down', maxHeight: 396 });
	});

	it('never flips when the host forbids it (the header card only hangs down)', () => {
		expect(
			placeChannelMenu({
				anchorTop: 100,
				anchorBottom: 148,
				boundsTop: 0,
				boundsBottom: 400,
				needed: 500,
				prefer: 'down',
				flip: false
			})
		).toEqual({ side: 'down', maxHeight: 248 });
	});

	it('never exceeds the selected side in a tiny space', () => {
		const placement = placeChannelMenu({
			anchorTop: 60,
			anchorBottom: 116,
			boundsTop: 0,
			boundsBottom: 140,
			needed: 400,
			prefer: 'up'
		});
		expect(placement.maxHeight).toBe(56);
	});

	it('honours the gap between anchor and card', () => {
		expect(
			placeChannelMenu({
				...fabNearBottom,
				needed: 100,
				prefer: 'up',
				gap: 16
			}).maxHeight
		).toBe(384);
	});
});

/**
 * T33: the header card opens left-aligned with its trigger (the
 * "Supervision ⌄" tag under the hairline) and is clamped into the host's
 * horizontal bounds — it never sticks out of the panel.
 */
describe('placeChannelMenu — horizontal (T33)', () => {
	const vertical = {
		anchorTop: 100,
		anchorBottom: 148,
		boundsTop: 0,
		boundsBottom: 600,
		needed: 300,
		prefer: 'down' as const,
		flip: false
	};

	it('puts the card left edge on the trigger left edge when it fits', () => {
		expect(
			placeChannelMenu({
				...vertical,
				anchorLeft: 903,
				boundsLeft: 850,
				boundsRight: 1250,
				neededWidth: 301
			}).left
		).toBe(903);
	});

	it('shifts the card left so it ends inside the bounds', () => {
		expect(
			placeChannelMenu({
				...vertical,
				anchorLeft: 1100,
				boundsLeft: 850,
				boundsRight: 1250,
				neededWidth: 301
			}).left
		).toBe(949);
	});

	it('never starts before the bounds when the card is wider than them', () => {
		expect(
			placeChannelMenu({
				...vertical,
				anchorLeft: 20,
				boundsLeft: 0,
				boundsRight: 200,
				neededWidth: 301
			}).left
		).toBe(0);
	});

	it('reports no left without horizontal input (the FAB host)', () => {
		expect(placeChannelMenu(vertical).left).toBeUndefined();
	});
});

describe('channelListMaxHeight — the reason card shares the room', () => {
	it('keeps the full room when there are no details', () => {
		expect(channelListMaxHeight(300, 0)).toBe(300);
		expect(channelListMaxHeight(undefined, 64)).toBeUndefined();
	});

	it('subtracts the details card and its gap so the stack ends above the composer', () => {
		expect(channelListMaxHeight(300, 64)).toBe(300 - 64 - KIND_DETAILS_GAP);
	});

	it('keeps usable rows for the list when the reason fills the room', () => {
		// 100 px above the composer, a 104 px reason (CodeRabbit, PR #2847):
		// less than the reservation, so the whole room stays the list's.
		expect(channelListMaxHeight(100, 104)).toBe(100);
		expect(kindDetailsMaxHeight(100, true)).toBe(0);
		expect(channelListMaxHeight(40, 64)).toBe(40);
	});

	it('the reservation covers the card chrome and two rows', () => {
		// With 300 px and a long reason the card keeps room for rows,
		// not just its header (CodeRabbit, PR #2847).
		expect(MIN_CHANNEL_LIST_HEIGHT).toBeGreaterThanOrEqual(99 + 2 * 48);
		expect(channelListMaxHeight(300, 400)).toBe(MIN_CHANNEL_LIST_HEIGHT);
	});
});

describe('kindDetailsMaxHeight — the reason card gives way to the list', () => {
	it('leaves the list its reserved rows and the gap', () => {
		expect(kindDetailsMaxHeight(300, true)).toBe(
			300 - MIN_CHANNEL_LIST_HEIGHT - KIND_DETAILS_GAP
		);
	});

	it('takes the whole room when no channel list follows', () => {
		expect(kindDetailsMaxHeight(300, false)).toBe(300);
		expect(kindDetailsMaxHeight(undefined, true)).toBeUndefined();
	});

	it('never goes negative', () => {
		expect(kindDetailsMaxHeight(60, true)).toBe(0);
	});
});

describe('showsKindDetails — the reason card never renders cut off', () => {
	it('steps aside when its budget is below one readable line (code review, PR #2847)', () => {
		// Phone, keyboard open: 210 px above the composer, channels present.
		// The card's budget would be 7 px, but its padding alone is 24 px —
		// the stack ran 17 px behind the composer with no text visible.
		expect(kindDetailsMaxHeight(210, true)).toBeLessThan(
			KIND_DETAILS_MIN_HEIGHT
		);
		expect(showsKindDetails(210, true)).toBe(false);
		expect(channelListMaxHeight(210, 0)).toBe(210);
	});

	it('shows once one line fits beside the reserved rows', () => {
		const enough =
			MIN_CHANNEL_LIST_HEIGHT +
			KIND_DETAILS_GAP +
			KIND_DETAILS_MIN_HEIGHT;
		expect(showsKindDetails(enough, true)).toBe(true);
		expect(showsKindDetails(enough - 1, true)).toBe(false);
		expect(showsKindDetails(undefined, true)).toBe(true);
	});

	it('always shows when the pennant has no channels: the card is all it opens', () => {
		expect(showsKindDetails(30, false)).toBe(true);
	});
});
