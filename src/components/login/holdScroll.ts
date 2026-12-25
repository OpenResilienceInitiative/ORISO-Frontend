/**
 * Keeps the login page where it was while sign-in is pending (#2774). The
 * form is inert then, so nobody scrolls it on purpose; yet a focus restore
 * on the now disabled button could scroll its scroll boxes to the end on a
 * phone, and the curtain would be captured from that shifted page. Returns
 * a function that lets go.
 */
export const holdScroll = (from: HTMLElement): (() => void) => {
	const held = new Map<Element, number>();
	for (let node: Element | null = from; node; node = node.parentElement)
		held.set(node, node.scrollTop);
	const scroller = document.scrollingElement;
	if (scroller) held.set(scroller, scroller.scrollTop);
	const onScroll = (event: Event) => {
		const target =
			event.target instanceof Element
				? event.target
				: event.target === document
					? scroller
					: null;
		const top = target && held.get(target);
		if (target && top !== undefined && target.scrollTop !== top)
			target.scrollTop = top;
	};
	document.addEventListener('scroll', onScroll, true);
	return () => document.removeEventListener('scroll', onScroll, true);
};
