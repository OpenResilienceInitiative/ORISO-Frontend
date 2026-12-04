// Timing of the sign-in feedback, kept apart from the scene code so the
// press itself never has to load the scene (#2688).

/** Milliseconds on one timeline, before `--login-matrix-pace` stretches it. */
export const LOGIN_MATRIX_TIMING = {
	// The button answers the press, and right after it the form starts to
	// encrypt: what is sent first, then the words, a little at a time (#2774).
	values: 120,
	lead: 300,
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
