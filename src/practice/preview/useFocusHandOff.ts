import { useCallback, useRef } from 'react';

const FOCUSABLE = 'button, [href], input, [tabindex]:not([tabindex="-1"])';

/**
 * When the user acts on a phone control that the next step removes (Answer,
 * the notification), the keyboard focus moves to the control that replaces
 * it (Hang up, Play) instead of falling out of the phone. `handOff` marks
 * the user's action; `landing` is the ref of what replaces it. A step the
 * preview advances on its own moves no focus.
 */
export const useFocusHandOff = () => {
	const pending = useRef(false);
	const handOff = useCallback(() => {
		pending.current = true;
	}, []);
	const landing = useCallback((element: HTMLElement | null) => {
		if (!element || !pending.current) return;
		pending.current = false;
		const target = element.matches(FOCUSABLE)
			? element
			: element.querySelector<HTMLElement>(FOCUSABLE);
		target?.focus();
	}, []);
	return { handOff, landing };
};
