import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiPutDearchive } from '../../api/apiPutDearchive';
import { FETCH_ERRORS } from '../../api/fetchData';
import { formatDeletionDay } from './deletionWindow';
import { canUndoDeletion, PendingDeletion } from './pendingDeletion';
import './sessionDeletion.styles.scss';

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
 * undo it here until the window ends.
 */
export const DeletionLockedComposerNotice = ({
	pending,
	viewer,
	sessionId,
	onUndone
}: DeletionLockedComposerNoticeProps) => {
	const { t: translate, i18n } = useTranslation();
	const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
	const day = formatDeletionDay(pending.dueAt, i18n.language);
	const canUndo =
		viewer === 'seeker' &&
		canUndoDeletion(pending) &&
		Boolean(sessionId) &&
		Boolean(onUndone);

	const undo = () => {
		if (!sessionId || !onUndone) return;
		setState('busy');
		apiPutDearchive(sessionId, [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED])
			.then(() => {
				setState('idle');
				onUndone();
			})
			.catch(() => setState('failed'));
	};

	return (
		<div className="session__pseudonymActionBarSlot">
			<output
				className="session__readOnlyNote deletionLockedNotice"
				data-cy="deletion-locked-notice"
			>
				{viewer === 'counsellor'
					? translate('sessionDeletion.counsellor.readOnly')
					: day
						? translate('sessionDeletion.seeker.lockedNotice', {
								day
							})
						: translate(
								'sessionDeletion.seeker.lockedNoticeUnknown'
							)}
				{state === 'failed' && (
					<span className="session__readOnlyNoteDetail" role="alert">
						{' '}
						{translate('sessionDeletion.seeker.undoFailed')}
					</span>
				)}
			</output>
			{canUndo && (
				<button
					type="button"
					className="session__readOnlyExtend"
					onClick={undo}
					disabled={state === 'busy'}
					aria-busy={state === 'busy'}
					data-cy="deletion-undo"
				>
					{translate('sessionDeletion.seeker.undo')}
				</button>
			)}
		</div>
	);
};
