/**
 * How long the server keeps someone "typing" without a new announcement.
 * The sender re-announces every second while keys keep coming
 * (useMatrixTyping), so this only matters when a tab vanishes without
 * sending `typing: false`. Kept dependency-free so the hook's tests can pin
 * it against the sender's own timings.
 */
export const MATRIX_TYPING_SERVER_TIMEOUT_MS = 6000;
