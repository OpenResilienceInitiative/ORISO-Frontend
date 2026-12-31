let _matrixClientService:
	| import('./matrixClientService').MatrixClientService
	| null = null;

export const setMatrixClientServiceRef = (
	service: import('./matrixClientService').MatrixClientService | null
): void => {
	_matrixClientService = service;
};

export const getMatrixClientService = ():
	| import('./matrixClientService').MatrixClientService
	| null => _matrixClientService;

/** As long as a send waits for its room to sync (`matrixSendRoomGuard`). */
export const MATRIX_CLIENT_WAIT_MS = 20_000;
const MATRIX_CLIENT_POLL_INTERVAL_MS = 250;

/** Whether a signed-in Matrix client is published to the app. */
export const isMatrixClientPublished = (): boolean =>
	Boolean(_matrixClientService?.getClient?.());

/**
 * The app opens after 15 s even when chat is still signing in (#2868), so a
 * page can act before a client is published. Resolves once one is, or after
 * `waitMs` without one; `true` when a client is there. Never rejects: the
 * send that follows reports the missing client itself.
 */
export const waitForMatrixClientService = async (
	waitMs = MATRIX_CLIENT_WAIT_MS
): Promise<boolean> => {
	const deadline = Date.now() + waitMs;
	while (!isMatrixClientPublished()) {
		const remaining = deadline - Date.now();
		if (remaining <= 0) return false;
		await new Promise<void>((resolve) =>
			setTimeout(
				resolve,
				Math.min(MATRIX_CLIENT_POLL_INTERVAL_MS, remaining)
			)
		);
	}
	return true;
};

// Practice mode (FE#1622): a sandboxed client serves one subtree only and must
// never be attached to app-wide singletons that outlive it.
const sandboxedClients = new WeakSet<object>();

export const markSandboxedMatrixClient = (client: object): void => {
	sandboxedClients.add(client);
};

export const isSandboxedMatrixClient = (client: unknown): boolean =>
	typeof client === 'object' &&
	client !== null &&
	sandboxedClients.has(client);
