import { useEffect, useRef, useState } from 'react';

/**
 * The real steps of a password sign-in, in their order (#2446):
 * 1. `secure`  – the browser opens the encrypted (TLS) connection and sends
 *               the sign-in to Keycloak;
 * 2. `verify`  – Keycloak checks name, password and, if needed, the code;
 * 3. `keys`    – the token is accepted; the Matrix chat login is fetched;
 * 4. `decrypt` – the password is sealed for this tab, so the app can unlock
 *               the message keys and decrypt the conversations;
 * 5. `session` – the user data load and the app opens.
 * The heading shows the step's word, the button "Step n of 5".
 */
export const LOGIN_STEPS = [
	'secure',
	'verify',
	'keys',
	'decrypt',
	'session'
] as const;

export type LoginStep = (typeof LOGIN_STEPS)[number];

export const loginStepKey = (step: LoginStep) => `login.progress.${step}`;

/** Each word stays at least this long, so it can be read. */
export const LOGIN_STEP_MIN_MS = 650;

/**
 * The step to show: -1 while nothing is pending, otherwise it walks one step
 * at a time towards `reached` (the step the sign-in has really got to), each
 * word shown for at least `LOGIN_STEP_MIN_MS`. It never runs ahead of the
 * sign-in and never holds it up: the page leaves whenever the answer is there.
 */
export function useLoginSteps(pending: boolean, reached: number) {
	const [shown, setShown] = useState(-1);
	const since = useRef(0);
	const target = pending
		? Math.min(Math.max(reached, 0), LOGIN_STEPS.length - 1)
		: -1;
	const current = pending ? Math.max(shown, 0) : -1;

	useEffect(() => {
		if (!pending) {
			setShown(-1);
			return;
		}
		if (shown < 0) {
			since.current = Date.now();
			setShown(0);
			return;
		}
		if (shown >= target) return;
		const timer = window.setTimeout(
			() => {
				since.current = Date.now();
				setShown((step) => Math.min(step + 1, target));
			},
			Math.max(0, LOGIN_STEP_MIN_MS - (Date.now() - since.current))
		);
		return () => window.clearTimeout(timer);
	}, [pending, shown, target]);

	return current;
}
