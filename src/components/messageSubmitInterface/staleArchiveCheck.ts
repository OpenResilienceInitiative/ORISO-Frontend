import { apiPutDearchive } from '../../api/apiPutDearchive';
import { apiGetSessionRoomBySessionId } from '../../api/apiGetSessionRooms';
import { FETCH_ERRORS } from '../../api/fetchData';
import { withTimeout } from '../../utils/promiseTimeout';
import { getModality, Modality } from '../session/getModality';
import { STATUS_ACTIVE, STATUS_ARCHIVED } from '../../globalState/interfaces';

/**
 * #2345: a tab that was open while the other side archived the case still
 * shows it as active, so its send skips the re-open and the case stays in the
 * counsellor's archive. After a new message from an active 1:1 case has gone
 * out, the tab asks the server once and re-opens the case if it is archived.
 * The message itself is never delayed or held back by this.
 *
 * A live chat is never re-opened (Frank, 11 Dec 2026): an archived live chat,
 * whether the guest is anonymous or registered, stays ended and read-only.
 */
export const shouldCheckArchiveAfterSend = ({
	allowDearchive,
	isLiveChat,
	isGroup,
	status,
	toSideRoom = false
}: {
	allowDearchive: boolean;
	isLiveChat: boolean;
	isGroup?: boolean;
	status?: unknown;
	/** The message went to a side room, not to the client. */
	toSideRoom?: boolean;
}): boolean =>
	allowDearchive &&
	!toSideRoom &&
	!isLiveChat &&
	!isGroup &&
	Number(status) === STATUS_ACTIVE;

/**
 * Whether the server has the case archived and it may be re-opened. The
 * server's own copy of the session decides whether it is a live chat, so a
 * local copy without the conversation type cannot re-open one. A failed read
 * answers "no".
 */
export const isArchivedOnServer = (
	sessionId: number,
	fetchSession: typeof apiGetSessionRoomBySessionId = apiGetSessionRoomBySessionId
): Promise<boolean> =>
	fetchSession(sessionId)
		.then((response) => {
			const fresh = response?.sessions?.[0];
			return (
				Number(fresh?.session?.status) === STATUS_ARCHIVED &&
				getModality(fresh) !== Modality.LIVE_CHAT
			);
		})
		.catch(() => false);

/** Why a re-open failed, read from the thrown value. */
export type ReopenFailure = { message: string };

type ReopenDeps = {
	fetchSession?: typeof apiGetSessionRoomBySessionId;
	dearchive?: typeof apiPutDearchive;
	onError?: (failure: ReopenFailure) => void;
};

/**
 * Re-opens the case when the server has it archived. Resolves true only when
 * it re-opened it. A failed re-open is reported through onError and never
 * leaves the page (no error-page redirect).
 */
export const reopenIfArchivedOnServer = async (
	sessionId: number,
	{
		fetchSession = apiGetSessionRoomBySessionId,
		dearchive = apiPutDearchive,
		onError
	}: ReopenDeps = {}
): Promise<boolean> => {
	if (!(await isArchivedOnServer(sessionId, fetchSession))) {
		return false;
	}
	try {
		await dearchive(sessionId, [
			FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
		]);
		return true;
	} catch (error) {
		onError?.({
			message: error instanceof Error ? error.message : String(error)
		});
		return false;
	}
};

type ScheduleOptions = ReopenDeps & {
	/** Called once the case was re-opened. */
	onReopened?: () => void;
	/** How long one check may take before it is given up (ms). */
	timeoutMs?: number;
};

const CHECK_TIMEOUT_MS = 15_000;

// One running check per case, shared by every composer and passage reply on
// the page, so two sends never re-open the same case twice.
const runningChecks = new Map<
	number,
	{ again: boolean; options: ScheduleOptions }
>();

/** Test helper: forget running checks between tests. */
export const resetArchiveChecks = () => runningChecks.clear();

const CHECK_TIMED_OUT = 'Archive check timed out';

/**
 * Checks after a send whether the case is archived and re-opens it. While a
 * check for the case runs, a further send only asks for one more check when
 * it is done, because the running one may have read the status before that
 * message; the latest sender's callbacks are the ones used. A check that
 * hangs is given up after a timeout. Never rejects.
 */
export const scheduleArchiveCheck = (
	sessionId: number,
	options: ScheduleOptions = {}
): Promise<void> => {
	const running = runningChecks.get(sessionId);
	if (running) {
		running.again = true;
		running.options = options;
		return Promise.resolve();
	}
	const check = { again: false, options };
	runningChecks.set(sessionId, check);
	const run = async (): Promise<void> => {
		const {
			fetchSession,
			dearchive,
			onError,
			timeoutMs = CHECK_TIMEOUT_MS
		} = check.options;
		// A check that hangs is given up and counts as "not re-opened".
		const reopened = await withTimeout(
			reopenIfArchivedOnServer(sessionId, {
				fetchSession,
				dearchive,
				onError
			}),
			timeoutMs,
			CHECK_TIMED_OUT
		).catch(() => false);
		// Decide and release in the same step, so a send that lands now is
		// either seen here or starts its own check.
		if (!reopened && check.again) {
			check.again = false;
			return run();
		}
		runningChecks.delete(sessionId);
		if (reopened) {
			try {
				check.options.onReopened?.();
			} catch {
				// The case is open again; a failed refresh only shows it late.
			}
		}
	};
	return run();
};
