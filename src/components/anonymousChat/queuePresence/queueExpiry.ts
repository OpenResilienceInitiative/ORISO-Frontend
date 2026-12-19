import { FETCH_ERRORS } from '../../../api/fetchData';
import { appConfig } from '../../../utils/appConfig';
import { logout } from '../../logout/logout';
import { stopOrisoTones } from '../../../utils/sound/orisoTones';

/** The notice the first screen shows after the throw-out. */
export const QUEUE_EXPIRED_NOTICE = 'liveChatInactive';
export const QUEUE_NOTICE_PARAM = 'notice';

/** Same prefix `inviteSessionReuse` records the invite link's session under. */
const INVITE_SESSION_PREFIX = 'oriso.invite.session.';

const GONE_ERRORS: string[] = [
	FETCH_ERRORS.UNAUTHORIZED,
	FETCH_ERRORS.FORBIDDEN,
	FETCH_ERRORS.NO_MATCH
];

/**
 * The place in the queue ran out (Staging demo, Dec 2026): the server says
 * so (`queueExpired`), or the access is already deleted and the enquiry
 * answers no more — the same answers `inviteSessionReuse` reads as "gone".
 */
export const isQueueGone = ({
	answer,
	error
}: {
	answer?: { queueExpired?: boolean | null } | null;
	error?: unknown;
}): boolean => {
	if (answer?.queueExpired === true) return true;
	return error instanceof Error && GONE_ERRORS.includes(error.message);
};

const inviteTokenOf = (sessionId: number): string | null => {
	try {
		for (let index = 0; index < localStorage.length; index += 1) {
			const key = localStorage.key(index);
			if (
				key?.startsWith(INVITE_SESSION_PREFIX) &&
				localStorage.getItem(key) === String(sessionId)
			)
				return key.slice(INVITE_SESSION_PREFIX.length);
		}
	} catch {
		// Storage blocked: fall back below.
	}
	return null;
};

/**
 * The first screen the guest came from: their invite link, read before
 * sign-out purges the browser storage; otherwise the entry page.
 */
export const expiredQueueStartPath = (
	sessionId: number,
	currentPath: string = window.location.pathname,
	entryPath?: string
): string => {
	const token = inviteTokenOf(sessionId);
	const start = token
		? `/invite/${token}`
		: currentPath.startsWith('/invite/')
			? currentPath
			: (entryPath ?? appConfig?.urls?.toEntry ?? '/');
	const glue = start.includes('?') ? '&' : '?';
	return `${start}${glue}${QUEUE_NOTICE_PARAM}=${QUEUE_EXPIRED_NOTICE}`;
};

/**
 * Throws the guest out: the server already deleted (or is deleting) the
 * access, so this signs out and opens the first screen with the notice to
 * register again.
 */
export const leaveExpiredQueue = async (
	sessionId: number,
	currentPath?: string
): Promise<void> => {
	stopOrisoTones();
	await logout(true, expiredQueueStartPath(sessionId, currentPath));
};
