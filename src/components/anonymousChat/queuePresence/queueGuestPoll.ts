import { apiGetAskerSessionList } from '../../../api/apiGetAskerSessionList';
import { STATUS_ACTIVE } from '../../../globalState/interfaces/SessionsDataInterface';

/** While away, the page asks this often whether a counsellor took the guest. */
export const HIDDEN_CHECK_MS = 30 * 1000;

interface QueueGuestPollOptions {
	/** The sign-of-life poll (enquiry details): only while the page is shown. */
	poll: () => void;
	intervalMs: number;
	/** A check without a sign of life, while the page is hidden. */
	checkWhileAway: () => void;
}

/**
 * The waiting page's schedule (Staging demo, Dec 2026). The poll is the
 * guest's sign of life, so it pauses while the page is hidden and the server
 * calls the guest asleep. Back on the page it polls at once, so an accept
 * that happened meanwhile shows without delay; while away it checks now and
 * then, without a sign of life, so the guest learns of an accept and the
 * warnings stop.
 *
 * @returns stops the schedule
 */
export const startQueueGuestPoll = ({
	poll,
	intervalMs,
	checkWhileAway
}: QueueGuestPollOptions): (() => void) => {
	const refresh = () => {
		if (!document.hidden) poll();
	};
	const checkAway = () => {
		if (document.hidden) checkWhileAway();
	};
	refresh();
	const pollTimer = window.setInterval(refresh, intervalMs);
	const awayTimer = window.setInterval(checkAway, HIDDEN_CHECK_MS);
	document.addEventListener('visibilitychange', refresh);
	return () => {
		window.clearInterval(pollTimer);
		window.clearInterval(awayTimer);
		document.removeEventListener('visibilitychange', refresh);
	};
};

interface AskerSessionEntry {
	session?: { id?: number; status?: number };
}

/** Did a counsellor take this enquiry? Read from the guest's own sessions. */
export const acceptedWhileAway = (sessionId: number): Promise<boolean> =>
	apiGetAskerSessionList({ strict: true })
		.then((answer: { sessions?: AskerSessionEntry[] } | null) =>
			(answer?.sessions ?? []).some(
				(entry) =>
					entry.session?.id === sessionId &&
					entry.session?.status === STATUS_ACTIVE
			)
		)
		.catch(() => false);
