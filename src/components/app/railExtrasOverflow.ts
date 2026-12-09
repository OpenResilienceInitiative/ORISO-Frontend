import { RefObject, useLayoutEffect, useRef, useState } from 'react';

/**
 * Desktop rail: when the rail is too short, the optional account items
 * (notification status, Live-Chat, Sprache) move into a "Mehr" menu, so
 * "Anzeige" and "Abmelden" always stay in the rail (Frank, 2026-12-04).
 *
 * Heights in CSS pixels; `extras` and `more` include the gap before them.
 */
export interface RailHeights {
	/** Inner height of the rail. */
	available: number;
	/** Height the navigation items above need without scrolling. */
	top: number;
	/** "Anzeige" and "Abmelden" with their group's padding. */
	core: number;
	/** What the optional items take in the rail. */
	extras: number;
	/** What the "Mehr" button would take instead. */
	more: number;
}

/** Half a pixel of slack: sub-pixel rounding must not flip the menu. */
const ROUNDING_SLACK = 0.5;

/**
 * Collapse only when the optional items do not fit and "Mehr" is smaller
 * than what it replaces: a lone notification bell stays in the rail.
 */
export const shouldCollapseRailExtras = ({
	available,
	top,
	core,
	extras,
	more
}: RailHeights): boolean =>
	extras > more && top + core + extras > available + ROUNDING_SLACK;

/**
 * Whether an open "Mehr" is to be forgotten, comparing the last overflow
 * state with the new one: once the extras are back in the rail for good
 * (a real breakpoint or height change, or a re-measurement that confirmed
 * they fit), but not while they only came back to be measured.
 */
export const shouldForgetRailMore = (
	previous: RailExtrasOverflow,
	next: RailExtrasOverflow
): boolean =>
	!next.collapsed &&
	!next.remeasuring &&
	(previous.collapsed || previous.remeasuring);

const RAIL_TOP = '.navigation__item__top';
const RAIL_BOTTOM = '.navigation__item__bottom';
const RAIL_EXTRAS = ':scope > .navigation__item__extras';
const RAIL_MORE = ':scope > .navigation__railMore';
/** "Mehr" follows the rail item recipe; Abmelden is its size reference. */
const RAIL_MORE_REFERENCE = ':scope > .navigation__item--nav-logout';

/**
 * What the top group's items need, without the space the rail gives it:
 * on desktop the group grows into the room the collapsed extras free, so
 * its own height (or scrollHeight) would keep "Mehr" collapsed for good.
 */
const intrinsicHeight = (group: HTMLElement): number => {
	const items = Array.from(group.children).filter(
		(child) => child.getClientRects().length > 0
	);
	const style = window.getComputedStyle(group);
	const padding =
		(parseFloat(style.paddingTop) || 0) +
		(parseFloat(style.paddingBottom) || 0);
	if (items.length === 0) return padding;
	return (
		items[items.length - 1].getBoundingClientRect().bottom -
		items[0].getBoundingClientRect().top +
		padding
	);
};

const measureRail = (
	rail: HTMLElement,
	lastExtras: number
): (RailHeights & { measuredExtras: number }) | null => {
	const top = rail.querySelector<HTMLElement>(RAIL_TOP);
	const bottom = rail.querySelector<HTMLElement>(RAIL_BOTTOM);
	if (!top || !bottom) return null;
	const railStyle = window.getComputedStyle(rail);
	const gap = parseFloat(window.getComputedStyle(bottom).rowGap) || 0;
	const withGap = (element: HTMLElement | null) =>
		element ? element.getBoundingClientRect().height + gap : 0;
	const extrasElement = bottom.querySelector<HTMLElement>(RAIL_EXTRAS);
	const moreElement = bottom.querySelector<HTMLElement>(RAIL_MORE);
	const extras = extrasElement ? withGap(extrasElement) : lastExtras;
	return {
		available:
			rail.clientHeight -
			(parseFloat(railStyle.paddingTop) || 0) -
			(parseFloat(railStyle.paddingBottom) || 0),
		top: intrinsicHeight(top),
		core:
			bottom.getBoundingClientRect().height -
			withGap(extrasElement) -
			withGap(moreElement),
		extras,
		more: withGap(
			moreElement ??
				bottom.querySelector<HTMLElement>(RAIL_MORE_REFERENCE)
		),
		measuredExtras: extrasElement ? extras : lastExtras
	};
};

export interface RailExtrasOverflow {
	/** The optional items are in "Mehr". */
	collapsed: boolean;
	/**
	 * They only came back to be measured again (new `contentKey` while in
	 * "Mehr"); the next measurement decides. Not a sign the rail has room.
	 */
	remeasuring: boolean;
}

/**
 * Measures the desktop rail and says whether the optional items go into
 * "Mehr". While they are in the menu their rail height cannot be measured,
 * so the last measured one is kept; a new `contentKey` (other pins, other
 * items) forgets it, so the items return once to be measured again.
 */
export const useRailExtrasOverflow = (
	railRef: RefObject<HTMLElement | null>,
	enabled: boolean,
	contentKey: string
): RailExtrasOverflow => {
	const [collapsed, setCollapsed] = useState(false);
	const [remeasuring, setRemeasuring] = useState(false);
	const extrasHeightRef = useRef(0);
	const collapsedRef = useRef(false);

	useLayoutEffect(() => {
		extrasHeightRef.current = 0;
		const rail = railRef.current;
		if (!enabled || !rail) {
			collapsedRef.current = false;
			return;
		}
		// Collapsed before this new measurement: a first "fits" only means
		// the extras are out of the rail, until they are measured there.
		let comingBack = collapsedRef.current;
		const measure = () => {
			const heights = measureRail(rail, extrasHeightRef.current);
			if (!heights) return;
			extrasHeightRef.current = heights.measuredExtras;
			const next = shouldCollapseRailExtras(heights);
			collapsedRef.current = next;
			setCollapsed(next);
			setRemeasuring(comingBack && !next);
			comingBack = false;
		};
		measure();
		if (typeof ResizeObserver === 'undefined') return;
		// The rail for the window height; its groups for content that grows
		// inside them (a longer language name, a badge, a late entry).
		const observer = new ResizeObserver(measure);
		const observeGroups = () => {
			observer.disconnect();
			observer.observe(rail);
			rail.querySelectorAll(`${RAIL_TOP} > *, ${RAIL_BOTTOM}`).forEach(
				(element) => observer.observe(element)
			);
		};
		observeGroups();
		// An item that appears later in the top group (e.g. /tools once its
		// check resolves) changes no observed box: watch the list itself.
		const topGroup = rail.querySelector<HTMLElement>(RAIL_TOP);
		const mutations =
			topGroup && typeof MutationObserver !== 'undefined'
				? new MutationObserver(() => {
						observeGroups();
						measure();
					})
				: null;
		mutations?.observe(topGroup!, { childList: true });
		return () => {
			observer.disconnect();
			mutations?.disconnect();
		};
	}, [railRef, enabled, contentKey]);

	return {
		collapsed: enabled && collapsed,
		remeasuring: enabled && remeasuring
	};
};
