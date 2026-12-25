import { useCallback, useSyncExternalStore } from 'react';

const PRACTICE_CONTROLS = '[data-practice-controls]';

const currentControls = (): HTMLElement | null =>
	typeof document === 'undefined'
		? null
		: document.querySelector<HTMLElement>(PRACTICE_CONTROLS);

const subscribeToDom = (onChange: () => void) => {
	if (typeof MutationObserver === 'undefined') return () => undefined;
	const observer = new MutationObserver(onChange);
	observer.observe(document.body, { childList: true, subtree: true });
	return () => observer.disconnect();
};

const noSubscription = () => () => undefined;
const none = (): HTMLElement | null => null;

/**
 * The practice tour card (its X ends practice, its Next goes on), kept
 * current while `active`: the card is replaced on every step, so a dialog
 * that keeps it reachable (`M3Dialog` `reachableOutside`) follows the DOM.
 * Outside practice there is no such element and this returns null.
 */
export const usePracticeControlsElement = (
	active: boolean
): HTMLElement | null => {
	const subscribe = useCallback(
		(onChange: () => void) =>
			active ? subscribeToDom(onChange) : noSubscription(),
		[active]
	);
	return useSyncExternalStore(
		subscribe,
		active ? currentControls : none,
		none
	);
};
