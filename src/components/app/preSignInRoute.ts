/**
 * The pages someone sees before signing in: login, registration (with or
 * without a topic slug), invitation links, password reset, legal pages.
 * They follow the device's colour scheme the same way, so going from the
 * login to the topics or opening a Gesprächskreis invitation never jumps
 * between dark and light (W2/W8, Frank, 1 Dec 2026). After sign-in the
 * personal display settings take over.
 *
 * `src/pages/app.html` repeats this pattern for its first paint, before any
 * script loads; a test keeps the two identical.
 */
export const PRE_SIGN_IN_PATH =
	/^\/(login|themen|impressum|datenschutz|password-reset(\/confirm)?|registration(\/[^/]+)?|[^/]+\/registration(\/[^/]+)?|invite\/[^/]+(\/[^/]+)?|account-invite\/[^/]+|dpa-sign\/[^/]+)$/;

export const isPreSignInPath = (pathname: string): boolean =>
	PRE_SIGN_IN_PATH.test(pathname.replace(/\/+$/, '').toLowerCase());
