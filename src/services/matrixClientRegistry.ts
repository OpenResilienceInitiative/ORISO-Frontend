let _matrixClientService:
	| import('./matrixClientService').MatrixClientService
	| null = null;

/** Chat's start gave up: no client will come for a waiting send. */
let _matrixStartFailed = false;

export const setMatrixClientServiceRef = (
	service: import('./matrixClientService').MatrixClientService | null
): void => {
	_matrixClientService = service;
};

export const setMatrixStartFailed = (failed: boolean): void => {
	_matrixStartFailed = failed;
};

export const getMatrixClientService = ():
	| import('./matrixClientService').MatrixClientService
	| null => _matrixClientService;

/**
 * How long a queued send waits for chat (FE#3131). A start can take several
 * minutes: a hung one is replaced after 60 s, a throttled login is retried.
 */
export const MATRIX_CHAT_WAIT_MS = 5 * 60_000;
const MATRIX_CHAT_POLL_INTERVAL_MS = 250;

/** How long a published service may be without a client (FE#3131). */
const MATRIX_CLIENT_LOST_MS = 20_000;

/**
 * Whether chat can send: a client is published and has had its first sync.
 * Before that a send into a room it does not hold yet is refused after 20 s
 * (`matrixSendRoomGuard`). Later sync trouble does not count: the send itself
 * refreshes an expired token, so holding it back would keep chat stuck.
 */
export const isMatrixChatReady = (): boolean =>
	Boolean(_matrixClientService?.getClient?.()) &&
	_matrixClientService?.hasSynced?.() !== false;

/** A practice tour puts its own stand-in in the registry. */
export const isPracticeStandIn = (): boolean =>
	isSandboxedMatrixClient(_matrixClientService) ||
	isSandboxedMatrixClient(_matrixClientService?.getClient?.());

/**
 * The app opens after 15 s even when chat is still signing in (#2868), so a
 * page can act before chat can send. Resolves once the real chat can, once
 * its start failed or its client is lost, once the caller is `abandoned`, or
 * after `waitMs`. Never rejects: the send that follows reports what is still
 * missing.
 */
export const waitForMatrixChat = async (
	abandoned: () => boolean = () => false,
	waitMs = MATRIX_CHAT_WAIT_MS
): Promise<void> => {
	const deadline = Date.now() + waitMs;
	let lostSince: number | undefined;
	while (!abandoned() && (isPracticeStandIn() || !isMatrixChatReady())) {
		if (_matrixStartFailed && !_matrixClientService) return;
		lostSince =
			_matrixClientService && !_matrixClientService.getClient?.()
				? (lostSince ?? Date.now())
				: undefined;
		if (
			lostSince !== undefined &&
			Date.now() - lostSince >= MATRIX_CLIENT_LOST_MS
		)
			return;
		const remaining = deadline - Date.now();
		if (remaining <= 0) return;
		await new Promise<void>((resolve) =>
			setTimeout(
				resolve,
				Math.min(MATRIX_CHAT_POLL_INTERVAL_MS, remaining)
			)
		);
	}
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
