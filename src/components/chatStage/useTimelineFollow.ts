/**
 * "Follow the newest message" for the side panels' timelines (supervision,
 * Teamberatung, thread) — the same rule as the main chat
 * (`timelineFollow.ts`, Frank 14.09.):
 *
 * - a reader resting at the end is carried along to each new message;
 * - a reader who scrolled into the history stays where they are;
 * - the reader's OWN sent message is always brought into view.
 *
 * It reacts to what changed in the timeline (a new last row, a row or the
 * pane growing), never to a React re-render. The old effect in `SidePanel`
 * ran on every render of the session and pulled anyone within 120 px of
 * the end back down — plus once more 400 ms later without asking — which
 * made a two-finger swipe snap back (2026-12-04, Staging).
 */
import { passageJumpRemainingMs } from '../selectionReply/passageRange';
import { useEffect } from 'react';
import type { RefObject } from 'react';
import {
	isTimelineAtBottom,
	shouldFollowNewMessage,
	type TimelineScrollMetrics
} from '../messageSubmitInterface/timelineFollow';

/** A message row; the anchor `?at=` uses the same attribute. */
export const TIMELINE_ROW_SELECTOR = '.messageItem[data-message-id]';
/** The reader's own row (`MessageItemComponent`). */
export const OWN_ROW_CLASS = 'messageItem--right';
/**
 * Rows animate in (`.messageItem` enters at scale 0.98) and the composer
 * mounts late: one more scroll after they have settled — only if the
 * reader has not moved in the meantime.
 */
export const SETTLE_DELAY_MS = 400;

/**
 * After a scroll event: is the reader still "at the end"?
 *
 * - at the true end (≤ 1 px, also after the browser clamped a shrinking
 *   timeline): yes;
 * - moved towards the history by any amount: no — a swipe up must win
 *   even inside the bottom tolerance;
 * - moved towards the end: yes once inside the main chat's tolerance;
 * - did not move, or only moved because content above grew and the
 *   browser's scroll anchoring kept the reader's place (`scrollTop` rose
 *   exactly as much as `scrollHeight`): unchanged.
 */
export const isStillAttached = (
	metrics: TimelineScrollMetrics,
	previousScrollTop: number,
	wasAttached: boolean,
	previousScrollHeight: number = metrics.scrollHeight
): boolean => {
	const distance =
		metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight;
	if (distance <= 1) {
		return true;
	}
	if (metrics.scrollTop < previousScrollTop) {
		return false;
	}
	if (metrics.scrollTop > previousScrollTop) {
		const grown = metrics.scrollHeight - previousScrollHeight;
		const moved = metrics.scrollTop - previousScrollTop;
		if (grown > 0 && Math.abs(moved - grown) <= 1) {
			return wasAttached;
		}
		return isTimelineAtBottom(metrics);
	}
	return wasAttached;
};

const rowsIn = (node: Node): HTMLElement[] => {
	if (!(node instanceof HTMLElement)) {
		return [];
	}
	const rows = Array.from(
		node.querySelectorAll<HTMLElement>(TIMELINE_ROW_SELECTOR)
	);
	return node.matches(TIMELINE_ROW_SELECTOR) ? [node, ...rows] : rows;
};

const allRows = (node: HTMLElement): HTMLElement[] =>
	Array.from(node.querySelectorAll<HTMLElement>(TIMELINE_ROW_SELECTOR));

export interface TimelineAnchors {
	/** The oldest row before the mutations; older history loads above it. */
	oldest: HTMLElement | null;
	/** All rows before the mutations, oldest first. */
	rows?: HTMLElement[];
	/** `data-message-id` of the newest row before the mutations. */
	newestId: string | null;
	/**
	 * Every message already in the timeline before the mutations — shown
	 * as a row or folded into a missing-key notice. A row coming back with
	 * one of these ids (a key recovered, a row re-mounted) is no arrival.
	 */
	knownIds?: ReadonlySet<string>;
}

/** A missing-key notice lists the ids of the messages it stands for. */
const PLACEHOLDER_IDS_SELECTOR = '[data-message-ids]';

const knownIdsIn = (node: HTMLElement, rows: HTMLElement[]): Set<string> => {
	const ids = new Set<string>();
	rows.forEach((row) => {
		if (row.dataset.messageId) {
			ids.add(row.dataset.messageId);
		}
	});
	node.querySelectorAll<HTMLElement>(PLACEHOLDER_IDS_SELECTOR).forEach(
		(placeholder) =>
			placeholder.dataset.messageIds
				?.split(' ')
				.filter(Boolean)
				.forEach((id) => ids.add(id))
	);
	return ids;
};

export const anchorsOf = (node: HTMLElement): TimelineAnchors => {
	const rows = allRows(node);
	return {
		oldest: rows[0] ?? null,
		rows,
		newestId: rows[rows.length - 1]?.dataset.messageId ?? null,
		knownIds: knownIdsIn(node, rows)
	};
};

/**
 * The rows a batch of mutations ADDED as arrivals — a send or a reply.
 * Rows added above the oldest one (older history loading) and removals (a
 * deleted or hidden message) are not arrivals. A send can land above a
 * failed-send card that stays at the very end, so "below the oldest row"
 * is the test, not "below the newest". When the oldest row itself went
 * away, the oldest row that survived takes its place; when the timeline
 * was rebuilt and none survived, only a changed newest row counts. A
 * message that was already there — its key recovered, its placeholder
 * replaced — is never an arrival (CodeRabbit, PR #2847).
 */
export const arrivedRows = (
	records: Pick<MutationRecord, 'addedNodes'>[],
	before: TimelineAnchors,
	node: HTMLElement
): HTMLElement[] => {
	const added = records
		.flatMap((record) => Array.from(record.addedNodes).flatMap(rowsIn))
		.filter(
			(row) =>
				row.isConnected &&
				!before.knownIds?.has(row.dataset.messageId ?? '')
		);
	const { oldest, newestId } = before;
	const anchor = oldest?.isConnected
		? oldest
		: before.rows?.find((row) => row.isConnected && !added.includes(row));
	if (anchor) {
		return added.filter(
			(row) =>
				(anchor.compareDocumentPosition(row) &
					Node.DOCUMENT_POSITION_FOLLOWING) !==
				0
		);
	}
	const rows = allRows(node);
	const newest = rows[rows.length - 1];
	return newest &&
		newest.dataset.messageId !== newestId &&
		added.includes(newest)
		? [newest]
		: [];
};

/**
 * Attach to a scrollable timeline element. A new `resetKey` (another room
 * in the same panel) starts over at the newest message.
 */
export const useTimelineFollow = (
	ref: RefObject<HTMLElement | null>,
	resetKey: string
): void => {
	useEffect(() => {
		const node = ref.current;
		if (!node) {
			return undefined;
		}
		let attached = true;
		let previousTop = node.scrollTop;
		let previousHeight = node.scrollHeight;
		let anchors = anchorsOf(node);

		const toEnd = () => {
			node.scrollTop = node.scrollHeight;
			previousTop = node.scrollTop;
			previousHeight = node.scrollHeight;
			attached = true;
		};
		const keepAtEnd = () => {
			if (attached) {
				toEnd();
			}
		};

		// Growth only counts as the browser's scroll anchoring within the
		// frame it happened in: a reader who scrolls down later, by chance
		// exactly as far as the timeline grew, moved on purpose
		// (CodeRabbit, PR #2847). Scroll events run before animation-frame
		// callbacks, so an anchoring scroll has been seen by then.
		let layoutFrame = 0;
		const forgetGrowthNextFrame = () => {
			if (layoutFrame || typeof requestAnimationFrame === 'undefined') {
				return;
			}
			layoutFrame = requestAnimationFrame(() => {
				layoutFrame = 0;
				previousTop = node.scrollTop;
				previousHeight = node.scrollHeight;
			});
		};
		let later = 0;
		const onLayout = () => {
			// A running quote jump must not be pinned away (#2380).
			window.clearTimeout(later);
			const wait = passageJumpRemainingMs();
			if (wait > 0) {
				later = window.setTimeout(onLayout, wait);
				return;
			}
			keepAtEnd();
			forgetGrowthNextFrame();
		};

		const onScroll = () => {
			attached = isStillAttached(
				{
					scrollTop: node.scrollTop,
					scrollHeight: node.scrollHeight,
					clientHeight: node.clientHeight
				},
				previousTop,
				attached,
				previousHeight
			);
			previousTop = node.scrollTop;
			previousHeight = node.scrollHeight;
		};

		// Content growth that adds no row — a decrypted text replacing its
		// placeholder, an image or a font loading, a card expanding — shows
		// up as a resize of the scroller's children; the scroller itself
		// changes size when the pane or the composer does.
		const resizes =
			typeof ResizeObserver !== 'undefined'
				? new ResizeObserver(onLayout)
				: null;
		// Children that left the timeline are let go, or the observer would
		// hold them (and their subtrees) until the panel closes.
		const observed = new Set<Element>();
		const observeChildren = () => {
			if (!resizes) {
				return;
			}
			const current = new Set(Array.from(node.children));
			observed.forEach((child) => {
				if (!current.has(child)) {
					resizes.unobserve(child);
					observed.delete(child);
				}
			});
			current.forEach((child) => {
				if (!observed.has(child)) {
					resizes.observe(child);
					observed.add(child);
				}
			});
		};
		resizes?.observe(node);
		observeChildren();

		const onMutations = (records: MutationRecord[]) => {
			observeChildren();
			const arrived = arrivedRows(records, anchors, node);
			anchors = anchorsOf(node);
			forgetGrowthNextFrame();
			if (arrived.length === 0) {
				keepAtEnd();
				return;
			}
			if (
				shouldFollowNewMessage({
					isOwnMessage: arrived.some((row) =>
						row.classList.contains(OWN_ROW_CLASS)
					),
					atBottom: attached,
					// The side panels have no unread arrow on their
					// composer: a reader at the end is always carried.
					isComposing: false
				})
			) {
				toEnd();
			}
		};
		const mutations =
			typeof MutationObserver !== 'undefined'
				? new MutationObserver(onMutations)
				: null;
		// A missing-key notice can take in one more message without a
		// child-list change; its id list must reach the snapshot, or that
		// message would count as an arrival once its key is recovered.
		mutations?.observe(node, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ['data-message-ids']
		});

		toEnd();
		const settle = window.setTimeout(keepAtEnd, SETTLE_DELAY_MS);
		node.addEventListener('scroll', onScroll, { passive: true });

		return () => {
			window.clearTimeout(settle);
			if (layoutFrame) {
				cancelAnimationFrame(layoutFrame);
			}
			node.removeEventListener('scroll', onScroll);
			mutations?.disconnect();
			resizes?.disconnect();
		};
	}, [ref, resetKey]);
};
