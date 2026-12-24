import { RefObject, useEffect } from 'react';
import { passageJumpRemainingMs } from '../selectionReply/passageRange';

/**
 * Keeps a reader who rests at the newest message there when the timeline
 * changes size without a scroll event: the composer dock growing over it
 * (T41), or a bar above it shrinking it.
 *
 * While a quoted passage is brought into view the pin waits (#2380), and
 * still happens if the jump left the reader at the bottom.
 */
export const useStayAtBottomOnResize = (
	containerRef: RefObject<HTMLElement>,
	isAtBottomRef: RefObject<boolean>,
	/** Re-attaches for another conversation. */
	roomKey: string | null | undefined
) => {
	useEffect(() => {
		const container = containerRef.current;
		if (!container || typeof ResizeObserver === 'undefined') {
			return undefined;
		}
		let later: number | undefined;
		const pin = () => {
			window.clearTimeout(later);
			const wait = passageJumpRemainingMs();
			if (wait > 0) {
				later = window.setTimeout(pin, wait);
			} else if (isAtBottomRef.current) {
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
		return () => {
			window.clearTimeout(later);
			observer.disconnect();
		};
	}, [containerRef, isAtBottomRef, roomKey]);
};
