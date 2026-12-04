import type { MouseEvent, PointerEvent } from 'react';

/**
 * Focus the session/enquiry chrome on pointer-down outside the composer so
 * `:focus-within:not(:has(.textarea__wrapper-send-message--selected))` can
 * drive the #597 active border. Leaves native focus alone for the composer
 * and other interactive controls.
 */
const COMPOSER_FOCUS_GUARD =
	'.textarea, .messageSubmit__wrapper, .textarea__wrapper-send-message, [contenteditable="true"], [role="textbox"]';

const NATIVE_FOCUS_TARGET =
	'a, button, input, textarea, select, summary, [tabindex]:not([tabindex="-1"])';

export const focusSessionChromeOnPointerDown = (
	event: PointerEvent<HTMLElement> | MouseEvent<HTMLElement>
): void => {
	const target = event.target as HTMLElement | null;
	if (!target?.closest) {
		return;
	}
	/* React lets a press inside a portal bubble up here: a dialog's menu
	   opened from the session ("+" → "Beratung übergeben" → the person list).
	   Taking the focus then closed that list before the click picked anyone
	   (Dev, 2026-12-03). Only presses on the session itself count. */
	if (!event.currentTarget.contains(target)) {
		return;
	}
	if (target.closest(COMPOSER_FOCUS_GUARD)) {
		return;
	}
	if (target.closest(NATIVE_FOCUS_TARGET)) {
		return;
	}
	event.currentTarget.focus({ preventScroll: true });
};
