import { useCallback, useEffect, useState, type RefObject } from 'react';

import { normalizePassage } from './passageRange';
import { passageBlurFromRange } from './passageBlur';

/** A passage someone marked in one message of the timeline. */
export interface MarkedPassage {
	eventId: string;
	/** Display name of the message's author. */
	author: string;
	/** The marked text, whitespace collapsed. */
	text: string;
	/**
	 * Where the passage starts in the message's collapsed text, so a text
	 * that repeats is found again where it was marked.
	 */
	start?: number | null;
}

/** Where the passage sits, in px relative to the selection layer. */
export interface PassageAnchor {
	top: number;
	bottom: number;
	centerX: number;
	/** Right edge of the passage (FE#2494: the bubble handle sits there). */
	right?: number;
	layerWidth: number;
	/**
	 * The band of the layer the reader actually sees, in layer coordinates:
	 * the scroll area minus what the docked composer covers (its reserve is
	 * the scroll area's bottom padding).
	 */
	visibleTop: number;
	visibleBottom: number;
}

const scrollParentOf = (element: HTMLElement): HTMLElement | null => {
	let current = element.parentElement;
	while (current) {
		const { overflowY } = getComputedStyle(current);
		if (overflowY === 'auto' || overflowY === 'scroll') {
			return current;
		}
		current = current.parentElement;
	}
	return null;
};

export interface MessageSelection {
	passage: MarkedPassage;
	anchor: PassageAnchor;
	/** A copy of the selected range, kept after the native selection goes. */
	range: Range;
	/**
	 * Marked in an older message sent to only some people. A reply copies
	 * its excerpt into a message for a whole room, so it may only be
	 * blurred, never answered.
	 */
	restricted?: boolean;
}

const MIN_PASSAGE_LENGTH = 2;
// The answers shown above a bubble (passage replies) are not part of its
// text mapping, so a passage marked there could not be blurred or found
// again: they are no place to mark a passage.
/** Marks the bubble of an older message sent to only some people. */
export const RESTRICTED_AUDIENCE_CLASS =
	'messageItem__message--restrictedAudience';

const QUOTE_OR_CONTROL =
	'.messageItem__replyQuote, .messageItem__passageReplies, button, input, textarea, [contenteditable="true"]';

/**
 * The band of the page the reader actually sees around `element`, in
 * viewport coordinates: its scroll area minus what a docked bar covers (the
 * scroll area's bottom padding), or the window without a scroll area.
 */
export interface VisibleBand {
	top: number;
	bottom: number;
}

export const visibleBandOf = (element: HTMLElement): VisibleBand => {
	const scroller = scrollParentOf(element);
	const view = scroller
		? scroller.getBoundingClientRect()
		: { top: 0, bottom: window.innerHeight };
	const reserve = scroller
		? parseFloat(getComputedStyle(scroller).paddingBottom) || 0
		: 0;
	return { top: Math.max(view.top, 0), bottom: view.bottom - reserve };
};

export const anchorFor = (rect: DOMRect, layer: HTMLElement): PassageAnchor => {
	const box = layer.getBoundingClientRect();
	const band = visibleBandOf(layer);
	return {
		top: rect.top - box.top,
		bottom: rect.bottom - box.top,
		centerX: rect.left - box.left + rect.width / 2,
		right: rect.right - box.left,
		layerWidth: box.width,
		visibleTop: band.top - box.top,
		visibleBottom: band.bottom - box.top
	};
};

/**
 * Reads what the user marked inside a message bubble of the timeline under
 * `layerRef`. Only a selection that starts and ends in the text of ONE
 * message counts; a selection across messages, in the composer, or in a
 * reply's own quote or in the answers above a bubble is ignored.
 */
export const useMessageSelection = (
	layerRef: RefObject<HTMLElement | null>,
	{
		enabled,
		authorFor
	}: {
		enabled: boolean;
		/** Display name of the author of message `eventId`. */
		authorFor: (eventId: string) => string;
	}
) => {
	const [selection, setSelection] = useState<MessageSelection | null>(null);

	const read = useCallback(() => {
		const layer = layerRef.current;
		const native = window.getSelection();
		if (
			!layer ||
			!native ||
			native.rangeCount === 0 ||
			native.isCollapsed
		) {
			return null;
		}
		const range = native.getRangeAt(0);
		const startEl =
			range.startContainer instanceof Element
				? range.startContainer
				: range.startContainer.parentElement;
		const endEl =
			range.endContainer instanceof Element
				? range.endContainer
				: range.endContainer.parentElement;
		const bubble = startEl?.closest<HTMLElement>('.messageItem__message');
		if (
			!bubble ||
			!layer.contains(bubble) ||
			bubble !== endEl?.closest('.messageItem__message') ||
			startEl?.closest(QUOTE_OR_CONTROL) ||
			endEl?.closest(QUOTE_OR_CONTROL)
		) {
			return null;
		}
		const eventId =
			bubble
				.closest<HTMLElement>('[data-message-id]')
				?.getAttribute('data-message-id') || '';
		const text = normalizePassage(native.toString());
		if (!eventId || text.length < MIN_PASSAGE_LENGTH) {
			return null;
		}
		return {
			passage: {
				eventId,
				author: authorFor(eventId),
				text,
				start: passageBlurFromRange(bubble, range)?.start ?? null
			},
			anchor: anchorFor(range.getBoundingClientRect(), layer),
			range: range.cloneRange(),
			restricted: bubble.classList.contains(RESTRICTED_AUDIENCE_CLASS)
		};
	}, [layerRef, authorFor]);

	useEffect(() => {
		const layer = layerRef.current;
		if (!enabled || !layer) {
			return undefined;
		}
		// Read after the browser has settled the selection for this event.
		const onRelease = () =>
			window.setTimeout(() => {
				const next = read();
				if (next) {
					setSelection(next);
				} else if (window.getSelection()?.isCollapsed === false) {
					// The marking grew into a place no passage can come
					// from (another message, a quote): Reply and Blur must
					// not act on the passage marked before.
					setSelection(null);
				}
			}, 0);
		const onKeyUp = (event: KeyboardEvent) => {
			if (event.shiftKey || event.key === 'Shift') {
				onRelease();
			}
		};
		layer.addEventListener('mouseup', onRelease);
		layer.addEventListener('touchend', onRelease);
		layer.addEventListener('keyup', onKeyUp);
		return () => {
			layer.removeEventListener('mouseup', onRelease);
			layer.removeEventListener('touchend', onRelease);
			layer.removeEventListener('keyup', onKeyUp);
		};
	}, [enabled, layerRef, read]);

	const clear = useCallback(() => setSelection(null), []);

	return { selection, setSelection, clear };
};
