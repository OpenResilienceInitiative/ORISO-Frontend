import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiPutDearchive } from '../../api/apiPutDearchive';
import { FETCH_ERRORS } from '../../api/fetchData';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { ReadOnlyComposerNotice } from '../session/ReadOnlyComposerNotice';
import { formatDeletionDay } from './deletionWindow';
import { canUndoDeletion, PendingDeletion } from './pendingDeletion';

export const UNDO_DELETION_FAILED_ID = 'session-deletion-undo-failed';

export interface DeletionLockedComposerNoticeProps {
	pending: PendingDeletion;
	viewer: 'counsellor' | 'seeker';
	sessionId?: number;
	/** The deletion was undone; the caller reloads the session. */
	onUndone?: () => void;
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
	const [busy, setBusy] = useState(false);
	const day = formatDeletionDay(pending.dueAt, i18n.language);
	const canUndo =
		viewer === 'seeker' &&
		canUndoDeletion(pending) &&
		Boolean(sessionId) &&
		Boolean(onUndone);

	const undo = () => {
		if (!sessionId || !onUndone || busy) return;
		setBusy(true);
		appSnackbarStack.dismiss(UNDO_DELETION_FAILED_ID);
		apiPutDearchive(sessionId, [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED])
			.then(() => {
				setBusy(false);
				onUndone();
			})
			.catch(() => {
				setBusy(false);
				appSnackbarStack.enqueue(
					errorSnackbarEntry({
						id: UNDO_DELETION_FAILED_ID,
						title: translate(
							'sessionDeletion.seeker.undoFailedTitle'
						),
						text: translate(
							'sessionDeletion.seeker.undoFailedText'
						),
						t: translate
					})
				);
			});
	};

	return (
		<ReadOnlyComposerNotice
			testId="deletion-locked-notice"
			message={
				viewer === 'counsellor'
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
