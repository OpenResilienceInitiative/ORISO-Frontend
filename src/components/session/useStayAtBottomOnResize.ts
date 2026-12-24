import { RefObject, useCallback, useEffect, useRef } from 'react';
import { JUMP_HOLD_MS } from '../selectionReply/passageRange';

/**
 * Keeps a reader who rests at the newest message there when the timeline
 * changes size without a scroll event: the composer dock growing over it
 * (T41), or a bar above it shrinking it.
 *
 * `holdForJump` suspends this while a quoted passage is brought into view:
 * the smooth scroll has hardly left the bottom when the focus ring shrinks
 * the timeline, and pinning then cancelled the jump (#2380).
 */
export const useStayAtBottomOnResize = (
	containerRef: RefObject<HTMLElement>,
	isAtBottomRef: RefObject<boolean>,
	/** Re-attaches for another conversation. */
	roomKey: string | null | undefined
) => {
	const holdUntil = useRef(0);
	const holdForJump = useCallback(() => {
		holdUntil.current = Date.now() + JUMP_HOLD_MS;
	}, []);

	useEffect(() => {
		holdUntil.current = 0;
		const container = containerRef.current;
		if (!container || typeof ResizeObserver === 'undefined') {
			return undefined;
		}
		const pin = () => {
			if (isAtBottomRef.current && Date.now() >= holdUntil.current) {
				container.scrollTop = container.scrollHeight;
			}
		};
		const dock = container
			.closest('.session')
			?.querySelector<HTMLElement>('.messageSubmit__wrapper');
		let dockHeight = dock?.getBoundingClientRect().height ?? 0;
		let containerHeight = container.clientHeight;
		const observer = new ResizeObserver(() => {
			const nextDock = dock?.getBoundingClientRect().height ?? 0;
			const nextContainer = container.clientHeight;
			const changed =
				nextDock > dockHeight || nextContainer < containerHeight;
			dockHeight = nextDock;
			containerHeight = nextContainer;
			if (changed) pin();
		});
		observer.observe(container);
		if (dock) observer.observe(dock);
		return () => observer.disconnect();
	}, [containerRef, isAtBottomRef, roomKey]);

	return { holdForJump };
};
