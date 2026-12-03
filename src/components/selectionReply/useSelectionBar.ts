import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * What a bar over marked text reacts to while it is open. Leave a handler
 * out (or pass `undefined`) and the bar does not listen for that event.
 */
export interface SelectionBarHandlers {
	/**
	 * The bar's own parts (the bar, a handle, an open field): a pointer down
	 * inside one of them is no press elsewhere.
	 */
	inside?: () => ReadonlyArray<Element | null | undefined>;
	/** A pointer down anywhere else (captured on the document). */
	onPressOutside?: (event: PointerEvent) => void;
	/** The native selection collapsed: the marking is gone. */
	onSelectionCollapse?: () => void;
	/** Escape anywhere on the page. */
	onEscape?: (event: KeyboardEvent) => void;
	/**
	 * Something scrolled (captured on the document, so an inner scroll area
	 * counts too) or the window was resized: follow the marked text, or
	 * close once it has left the visible band.
	 */
	onFollow?: () => void;
}

/**
 * The behaviour every bar over marked text shares (the chat's reply bar,
 * its blur bar, the handover search's bar, FE#2718): it belongs to the
 * marking, goes on a press elsewhere, on Escape and when the marking
 * collapses, and follows the marked text on scroll and resize.
 *
 * Each listener is attached only while its handler is given; the handlers
 * themselves are read at event time, so they always see the latest state.
 */
export const useSelectionBar = (handlers: SelectionBarHandlers) => {
	const latest = useRef(handlers);
	// Updated on every commit, before any listener below can fire again.
	useLayoutEffect(() => {
		latest.current = handlers;
	});

	const pressOn = Boolean(handlers.onPressOutside);
	const collapseOn = Boolean(handlers.onSelectionCollapse);
	const escapeOn = Boolean(handlers.onEscape);
	const followOn = Boolean(handlers.onFollow);

	useEffect(() => {
		if (!pressOn) {
			return undefined;
		}
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target;
			const parts = latest.current.inside?.() ?? [];
			if (
				target instanceof Node &&
				parts.some((part) => part?.contains(target))
			) {
				return;
			}
			latest.current.onPressOutside?.(event);
		};
		document.addEventListener('pointerdown', onPointerDown, true);
		return () =>
			document.removeEventListener('pointerdown', onPointerDown, true);
	}, [pressOn]);

	useEffect(() => {
		if (!collapseOn) {
			return undefined;
		}
		const onSelectionChange = () => {
			if (window.getSelection()?.isCollapsed) {
				latest.current.onSelectionCollapse?.();
			}
		};
		document.addEventListener('selectionchange', onSelectionChange);
		return () =>
			document.removeEventListener('selectionchange', onSelectionChange);
	}, [collapseOn]);

	useEffect(() => {
		if (!escapeOn) {
			return undefined;
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				latest.current.onEscape?.(event);
			}
		};
		document.addEventListener('keydown', onKeyDown);
		return () => document.removeEventListener('keydown', onKeyDown);
	}, [escapeOn]);

	useEffect(() => {
		if (!followOn) {
			return undefined;
		}
		const follow = () => latest.current.onFollow?.();
		document.addEventListener('scroll', follow, true);
		window.addEventListener('resize', follow);
		return () => {
			document.removeEventListener('scroll', follow, true);
			window.removeEventListener('resize', follow);
		};
	}, [followOn]);
};
