import {
	RefObject,
	useCallback,
	useLayoutEffect,
	useRef,
	useState
} from 'react';

interface PendingPage {
	container: HTMLElement;
	stopTracking: () => void;
	generation: number;
	/** The first row when the position was taken; undefined in an empty chat. */
	oldestId?: string;
	anchorId?: string;
	anchorTop?: number;
	top: number;
	height: number;
	completed: boolean;
	hasMore: boolean;
}

const captureReadingPosition = (container: HTMLElement) => {
	const visibleTop = container.getBoundingClientRect().top;
	const rows = Array.from(
		container.querySelectorAll<HTMLElement>('[data-message-id]')
	);
	const anchor = rows.find(
		(message) => message.getBoundingClientRect().bottom > visibleTop
	);
	return {
		oldestId: rows[0]?.dataset.messageId,
		anchorId: anchor?.dataset.messageId,
		anchorTop: anchor?.getBoundingClientRect().top,
		top: container.scrollTop,
		height: container.scrollHeight
	};
};

/** Keep the visible message anchored after React commits an older SDK page. */
export const useChatHistoryPagination = (
	timeline: RefObject<HTMLElement>,
	sessionId: number,
	messageCount: number | undefined,
	loadEarlier?: () => Promise<boolean>,
	/**
	 * Whether the synced window may end just short of a message although it
	 * fills the screen (room state took message places, see the opening page
	 * below). Asked once when a conversation opens.
	 */
	windowMayEndShort?: () => boolean
) => {
	const busy = useRef(false);
	const exhausted = useRef(false);
	const generation = useRef(0);
	const pending = useRef<PendingPage | null>(null);
	const openingPageAsked = useRef(false);
	// True only while the opening page is asked for (see below).
	const anywhereInTimeline = useRef(false);
	const loadAtStartRef = useRef<() => void>(() => {});
	const [completedPage, setCompletedPage] = useState(0);
	useLayoutEffect(() => {
		generation.current += 1;
		busy.current = false;
		exhausted.current = false;
		openingPageAsked.current = false;
		pending.current?.stopTracking();
		pending.current = null;
		return () => {
			pending.current?.stopTracking();
			generation.current += 1;
		};
	}, [sessionId, loadEarlier]);

	useLayoutEffect(() => {
		const page = pending.current;
		const container = timeline.current;
		if (!page?.completed || page.generation !== generation.current) return;
		if (!container || container !== page.container) {
			page.stopTracking();
			pending.current = null;
			busy.current = false;
			return; // A replacement card owns its own reading position.
		}
		const anchor = Array.from(
			container.querySelectorAll<HTMLElement>('[data-message-id]')
		).find((message) => message.dataset.messageId === page.anchorId);
		// Geometry changes before the browser delivers its scroll event. With
		// native anchoring paused, this delta is navigation since the last sample,
		// even when the event is still queued when React prepends the page.
		const navigationDelta = container.scrollTop - page.top;
		if (anchor && page.anchorTop !== undefined) {
			container.scrollTop +=
				anchor.getBoundingClientRect().top -
				(page.anchorTop - navigationDelta);
		} else {
			container.scrollTop =
				container.scrollTop + container.scrollHeight - page.height;
		}
		page.stopTracking();
		pending.current = null;
		busy.current = false;
		// Metadata-only pages may add no visible height. Keep going until
		// a message or the start of history makes further scrolling possible.
		if (page.hasMore && container.scrollTop <= 48) {
			queueMicrotask(() => loadAtStartRef.current());
		}
	}, [messageCount, completedPage, timeline]);

	const loadAtStart = useCallback(() => {
		const container = timeline.current;
		if (
			!container ||
			!loadEarlier ||
			busy.current ||
			exhausted.current ||
			(!anywhereInTimeline.current && container.scrollTop > 48)
		)
			return;
		const previousAnchoring =
			container.style.getPropertyValue('overflow-anchor');
		const previousPriority =
			container.style.getPropertyPriority('overflow-anchor');
		// Let this hook own prepend correction. Otherwise browser anchoring and
		// user navigation both change scrollTop and cannot be distinguished.
		container.style.setProperty('overflow-anchor', 'none');
		let tracking = true;
		const page: PendingPage = {
			container,
			stopTracking: () => {
				if (!tracking) return;
				tracking = false;
				container.removeEventListener('scroll', trackNavigation);
				if (previousAnchoring) {
					container.style.setProperty(
						'overflow-anchor',
						previousAnchoring,
						previousPriority
					);
				} else {
					container.style.removeProperty('overflow-anchor');
				}
			},
			generation: generation.current,
			...captureReadingPosition(container),
			completed: false,
			hasMore: false
		};
		const trackNavigation = () => {
			if (pending.current !== page) return;
			// Rebase until the older page stands above the rows. A scroll caused by
			// native anchoring after prepend must not replace this chosen position.
			// The height is no sign of it: rows grow when they are decrypted, and
			// the page may have been asked for before the first row was there.
			const position = captureReadingPosition(container);
			if (page.oldestId && position.oldestId !== page.oldestId) return;
			Object.assign(page, position);
		};
		pending.current = page;
		container.addEventListener('scroll', trackNavigation);
		busy.current = true;
		void loadEarlier()
			.then((hasMore) => {
				if (generation.current !== page.generation) return;
				exhausted.current = !hasMore;
				page.hasMore = hasMore;
				page.completed = true;
				setCompletedPage((count) => count + 1);
			})
			.catch(() => {
				page.stopTracking();
				// Retain loaded history and allow the next normal scroll to retry.
				if (generation.current === page.generation) {
					pending.current = null;
					busy.current = false;
				}
			});
	}, [timeline, loadEarlier]);
	loadAtStartRef.current = loadAtStart;
	useLayoutEffect(() => {
		const container = timeline.current;
		// The sync window is a number of events, not of messages: membership
		// and power-level changes (a case handover writes several) can end
		// it just short of the first message (Dev test 2 Dec 2026). Only such
		// a window asks for one older page when it opens. A window of plain
		// messages that fills the screen waits for the reader's top-scroll
		// (#1718 contract, playwright/history-pagination-1718).
		if (
			messageCount !== undefined &&
			container &&
			!openingPageAsked.current
		) {
			openingPageAsked.current = true;
			if (!windowMayEndShort?.()) return;
			queueMicrotask(() => {
				anywhereInTimeline.current = true;
				loadAtStartRef.current();
				anywhereInTimeline.current = false;
			});
		}
	}, [messageCount, loadEarlier, timeline, windowMayEndShort]);
	useLayoutEffect(() => {
		const container = timeline.current;
		// A resolved empty/underfilled window cannot produce a top-scroll.
		// The SDK may have older messages behind recent room metadata.
		if (
			messageCount !== undefined &&
			container &&
			(messageCount === 0 ||
				container.scrollHeight <= container.clientHeight)
		) {
			queueMicrotask(() => loadAtStartRef.current());
		}
	}, [messageCount, loadEarlier, timeline]);
	return loadAtStart;
};
