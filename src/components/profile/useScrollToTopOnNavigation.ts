import { RefObject, useLayoutEffect } from 'react';
import type { useLocation } from 'react-router-dom';

/**
 * Starts every profile page at the top.
 *
 * A layout effect on purpose: it runs before the effects of the page inside, so
 * a page that scrolls to a row of its own (the `?mail=` link of a notification
 * mail) keeps that position. As a plain effect the reset ran last and undid it.
 */
export const useScrollToTopOnNavigation = (
	scrollContainer: RefObject<HTMLElement | null>,
	location: ReturnType<typeof useLocation>
) => {
	useLayoutEffect(() => {
		const container = scrollContainer.current;
		container?.scrollTo(0, 0);
		// On desktop the first child is the scrolling region.
		container?.firstElementChild?.scrollTo(0, 0);
	}, [scrollContainer, location]);
};
