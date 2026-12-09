import { useCallback, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRepairGroupModeratorPower } from '../../api/apiGroupChatRoles';
import { NotificationsContext } from '../../globalState';
import { NOTIFICATION_TYPE_ERROR } from '../../globalState/provider/NotificationsProvider';
import { chatTransportService } from '../../services/chatTransportService';
import { isMatrixForbiddenError } from '../../services/matrixClientService';
import { passageBlurRemovedReason } from './passageBlurEvents';
import {
	canBlurPassages,
	type PassageBlurPermissionInput
} from './passageBlurPermission';

const PASSAGE_BLUR_FAILED_NOTICE_ID = 'passage-blur-failed';

export interface UseSessionPassageBlurOptions
	extends PassageBlurPermissionInput {
	/** The conversation's Matrix room. */
	matrixRoomId: string | null | undefined;
	/** Blur event id → Matrix id of the moderator who set it. */
	blurSenders?: Map<string, string>;
}

/**
 * Moderator blur in the real chat (#2229): whether this person may blur,
 * and the handlers the selection layer needs. A blur is a position-only
 * Matrix event; lifting it redacts that event. A failure says so, and the
 * notice stays until dismissed.
 */
export const useSessionPassageBlur = ({
	matrixRoomId,
	blurSenders,
	...permission
}: UseSessionPassageBlurOptions) => {
	const { t: translate } = useTranslation();
	const addNotification = useContext(NotificationsContext)?.addNotification;
	const canBlur = canBlurPassages(permission) && Boolean(matrixRoomId);
	const groupSeriesId = permission.activeSession.isGroup
		? permission.activeSession.item?.id
		: undefined;

	// #2322: with an id the notice has no auto-close (3 s was easy to miss);
	// it stays until dismissed, and a screen reader announces it.
	const notifyFailed = useCallback(() => {
		addNotification?.({
			id: PASSAGE_BLUR_FAILED_NOTICE_ID,
			announce: 'alert',
			notificationType: NOTIFICATION_TYPE_ERROR,
			title: translate('message.selectionReply.blurFailed.title'),
			text: translate('message.selectionReply.blurFailed.text')
		});
	}, [addNotification, translate]);

	const blurPassage = useCallback(
		(
			passage: { eventId: string },
			blur: { start: number; length: number }
		) => {
			if (!matrixRoomId) {
				return;
			}
			chatTransportService
				.sendPassageBlur({
					matrixRoomId,
					targetEventId: passage.eventId,
					start: blur.start,
					length: blur.length
				})
				.catch(notifyFailed);
		},
		[matrixRoomId, notifyFailed]
	);

	const removeBlur = useCallback(
		(eventId: string, blurId: string): Promise<void> => {
			if (!matrixRoomId) {
				return Promise.resolve();
			}
			const redact = () =>
				chatTransportService.redactMessage({
					matrixRoomId,
					targetEventId: blurId,
					// #2494 *9: the chat shows "Schwärzung aufgehoben".
					reason: passageBlurRemovedReason(eventId)
				});
			return redact()
				.catch((error: Error) => {
					// #2322: every moderator may lift any blur. A group room made
					// before moderators held the Matrix level refuses someone
					// else's blur: have the levels repaired, then lift once more.
					if (!groupSeriesId || !isMatrixForbiddenError(error)) {
						throw error;
					}
					return apiRepairGroupModeratorPower(groupSeriesId).then(
						redact
					);
				})
				.then(() => undefined, notifyFailed);
		},
		[groupSeriesId, matrixRoomId, notifyFailed]
	);

	const blurredByFor = useCallback(
		(_eventId: string, blurId: string) => {
			const senderId = blurSenders?.get(blurId);
			if (!senderId || !matrixRoomId) {
				return undefined;
			}
			const member = chatTransportService
				.getMatrixRoom(matrixRoomId)
				?.getMember?.(senderId);
			return member?.name || member?.rawDisplayName || undefined;
		},
		[blurSenders, matrixRoomId]
	);

	return {
		canBlur,
		onBlurPassage: canBlur ? blurPassage : undefined,
		onRemoveBlur: canBlur ? removeBlur : undefined,
		blurredByFor
	};
};
