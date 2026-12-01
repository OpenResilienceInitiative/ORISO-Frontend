// Timing of the sign-in feedback, kept apart from the scene code so the
// press itself never has to load or build the scene (#2688).

/** Milliseconds on one timeline, before `--login-matrix-pace` stretches it. */
export const LOGIN_MATRIX_TIMING = {
	// The button answers the press first, then the heading names the step;
	// only then does the form start to encrypt, a little at a time.
	values: 700,
	lead: 1000,
	drift: 70,
	scatter: 1400,
	letters: 500,
	field: 200,
	outline: 900,
	turn: 520,
	settle: 700,
	/** How often a turning sign changes: slow enough to read as calm. */
	rattle: 150,
	wave: 1800,
	/** The fade back into the page once the answer is there. */
	out: 320
};

/**
 * The scene is built this long after the press, shortly before its first
 * sign shows (`values`). Most answers arrive earlier (about 250 ms on Dev):
 * then nothing is built and the main thread stays free on the click.
 */
export const LOGIN_MATRIX_BUILD_AFTER_MS = 500;
