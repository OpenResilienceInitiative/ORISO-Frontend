import type { FocusTrap } from 'focus-trap';

/**
 * The one focus-trap stack every `focus-trap-react` trap in the app shares
 * (pass it as `focusTrapOptions.trapStack`). focus-trap keeps only the top
 * trap listening and pauses the rest; that is unchanged from its built-in
 * stack, except that this one is reachable, so Overlay can find and pause
 * its own trap the moment focus moves into a foreign MUI modal (#1326).
 */
export const appFocusTrapStack: FocusTrap[] = [];
