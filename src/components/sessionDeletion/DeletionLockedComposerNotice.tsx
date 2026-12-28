import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiPutDearchive } from '../../api/apiPutDearchive';
import { FETCH_ERRORS } from '../../api/fetchData';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { ReadOnlyComposerNotice } from '../session/ReadOnlyComposerNotice';
import { formatDeletionMoment } from './deletionWindow';
import { canUndoDeletion, PendingDeletion } from './pendingDeletion';

export const UNDO_DELETION_FAILED_ID = 'session-deletion-undo-failed';

/** The server refuses an undo that is no longer allowed with 409 (ADR-049 D3). */
const isRefused = (error: Response | Error) =>
	error instanceof Response && error.status === 409;

/** The longest delay a browser timer takes; above it fires at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** The current time, renewed when `iso` is reached, so the end shows itself. */
const useNowUntil = (iso: string | null) => {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const end = iso ? Date.parse(iso) : NaN;
		if (!(end > now)) return undefined;
		const left = Math.max(0, end - Date.now());
		const timer = window.setTimeout(
			() => setNow(Date.now()),
			Math.min(left, MAX_TIMER_MS)
		);
		return () => window.clearTimeout(timer);
	}, [iso, now]);
	return [now, () => setNow(Date.now())] as const;
};

export interface DeletionLockedComposerNoticeProps {
	pending: PendingDeletion;
	viewer: 'counsellor' | 'seeker';
	sessionId?: number;
	/** The deletion was undone; the caller reloads the session. */
	onUndone?: () => void | Promise<void>;
}

/**
 * ORISO-Frontend#2974, ADR-049 D1/D3: takes the composer's place while a
 * deleted chat waits in the archive. Nobody writes in it any more. The
 * counsellor reads "Nur lesen"; the advice seeker who deleted the chat can
 * undo it here until the window ends. A failed undo is reported with the
 * app's error pop-up (#2322).
 */
export const DeletionLockedComposerNotice = ({
	pending,
	viewer,
	sessionId,
	onUndone
}: DeletionLockedComposerNoticeProps) => {
	const { t: translate, i18n } = useTranslation();
	// The chats whose undo runs. The notice stays mounted when the reader opens
	// another chat, whose undo must not wait for this one. A restored chat stays
	// so until the reload takes this notice away.
	const [undoing, setUndoing] = useState<readonly number[]>([]);
	const busy = sessionId !== undefined && undoing.includes(sessionId);
	const [now, checkTime] = useNowUntil(pending.dueAt);
	// The chat this notice is shown for; none once it is closed. `onUndone`
	// loads the chat it was made for, so it must not run after leaving it.
	const openSessionId = useRef<number | undefined>(undefined);
	useEffect(() => {
		openSessionId.current = sessionId;
		return () => {
			openSessionId.current = undefined;
		};
	}, [sessionId]);
	// #3120: the chat whose undo the server refused. Trying again cannot help,
	// so the button goes and the pop-up says why.
	const [refusedFor, setRefusedFor] = useState<number | null>(null);
	const day = formatDeletionMoment(
		pending.dueAt,
		i18n.language,
		translate,
		now
	);
	const canUndo =
		viewer === 'seeker' &&
		refusedFor !== sessionId &&
		canUndoDeletion(pending, now) &&
		Boolean(sessionId) &&
		Boolean(onUndone);

	const undo = () => {
		if (!sessionId || !onUndone || busy) return;
		// The timer sleeps with the device; the server would refuse by now.
		if (!canUndoDeletion(pending)) {
			checkTime();
			return;
		}
		const settled = () =>
			setUndoing((ids) => ids.filter((id) => id !== sessionId));
		setUndoing((ids) => [...ids, sessionId]);
		appSnackbarStack.dismiss(UNDO_DELETION_FAILED_ID);
		apiPutDearchive(sessionId, [
			FETCH_ERRORS.CONFLICT_WITH_RESPONSE,
			FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
		]).then(
			// Restored: the undo stays busy until the reload takes this notice
			// away. A failed reload is not a failed undo; never restore twice.
			() => {
				if (openSessionId.current !== sessionId) return undefined;
				return Promise.resolve(onUndone()).catch(() => undefined);
			},
			(error: Response | Error) => {
				settled();
				const refused = isRefused(error);
				if (refused) setRefusedFor(sessionId);
				const text = refused ? 'undoTooLate' : 'undoFailed';
				appSnackbarStack.enqueue(
					errorSnackbarEntry({
						id: UNDO_DELETION_FAILED_ID,
						title: translate(`sessionDeletion.seeker.${text}Title`),
						text: translate(`sessionDeletion.seeker.${text}Text`),
						t: translate
					})
				);
			}
		);
	};

	return (
		<ReadOnlyComposerNotice
			testId="deletion-locked-notice"
			message={
				viewer === 'counsellor' || pending.kind === 'circle'
					? translate('sessionDeletion.counsellor.readOnly')
					: day
						? translate('sessionDeletion.seeker.lockedNotice', {
								day
							})
						: translate(
								'sessionDeletion.seeker.lockedNoticeUnknown'
							)
			}
			action={
				canUndo
					? {
							label: translate('sessionDeletion.seeker.undo'),
							onClick: undo,
							busy,
							testId: 'deletion-undo'
						}
					: undefined
			}
		/>
	);
};
