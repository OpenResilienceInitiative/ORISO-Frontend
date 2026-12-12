import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRepairGroupModeratorPower } from '../../api/apiGroupChatRoles';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { chatTransportService } from '../../services/chatTransportService';
import { isMatrixForbiddenError } from '../../services/matrixClientService';
import { passageBlurRemovedReason } from './passageBlurEvents';
import {
	canBlurPassages,
	type PassageBlurPermissionInput
} from './passageBlurPermission';

const PASSAGE_BLUR_FAILED_ID = 'passage-blur-failed';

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
 * Matrix event; lifting it redacts that event. A failure says so.
 */
export const useSessionPassageBlur = ({
	matrixRoomId,
	blurSenders,
	...permission
}: UseSessionPassageBlurOptions) => {
	const { t: translate } = useTranslation();
	const canBlur = canBlurPassages(permission) && Boolean(matrixRoomId);
	const groupSeriesId = permission.activeSession.isGroup
		? permission.activeSession.item?.id
		: undefined;

	// #2322: the app's error pop-up (M3 snackbar), which stays until it is
	// dismissed and is announced as an alert.
	const notifyFailed = useCallback(() => {
		appSnackbarStack.enqueue(
			errorSnackbarEntry({
				id: PASSAGE_BLUR_FAILED_ID,
				title: translate('message.selectionReply.blurFailed.title'),
				text: translate('message.selectionReply.blurFailed.text'),
				t: translate
			})
		);
	}, [translate]);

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
