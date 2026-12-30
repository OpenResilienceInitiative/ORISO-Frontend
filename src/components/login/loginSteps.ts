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
 * Read out by assistive tech; the calm button shows the step's word.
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
	// Steps walked past the first one in the current attempt. Each attempt
	// starts at the first word: the count belongs to the attempt it was made in.
	const [walked, setWalked] = useState({ attempt: 0, steps: 0 });
	const [attempt, setAttempt] = useState(0);
	const [wasPending, setWasPending] = useState(pending);
	const since = useRef(0);

	// A new attempt starts when `pending` turns on (state derived during render).
	if (pending !== wasPending) {
		setWasPending(pending);
		if (pending) setAttempt((value) => value + 1);
	}

	const steps = walked.attempt === attempt ? walked.steps : 0;
	const target = Math.min(Math.max(reached, 0), LOGIN_STEPS.length - 1);
	const current = pending ? Math.min(steps, target) : -1;

	// The first word of an attempt is shown from now on.
	useEffect(() => {
		since.current = Date.now();
	}, [attempt]);

	useEffect(() => {
		if (!pending || steps >= target) return;
		const timer = window.setTimeout(
			() => {
				since.current = Date.now();
				setWalked({ attempt, steps: steps + 1 });
			},
			Math.max(0, LOGIN_STEP_MIN_MS - (Date.now() - since.current))
		);
		return () => window.clearTimeout(timer);
	}, [pending, attempt, steps, target]);

	return current;
}
