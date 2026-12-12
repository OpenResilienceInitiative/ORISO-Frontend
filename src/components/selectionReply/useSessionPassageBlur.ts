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

/**
 * The failure notice on screen, if any, and what it is about.
 *
 * - Each failure gets a stack entry id of its own, so the host treats a
 *   repeat as a new arrival: it slides in and is announced again instead of
 *   being replaced silently. The one before is taken away first, so there is
 *   never more than one notice.
 * - Only a later attempt at the same thing (same room, same passage or blur)
 *   that works takes it away; an older attempt that finishes late does not.
 */
let shownFailure: { entryId: string; key: string; attempt: number } | null =
	null;
let attemptCount = 0;

const dismissShownFailure = () => {
	if (shownFailure) {
		appSnackbarStack.dismiss(shownFailure.entryId);
		shownFailure = null;
	}
};

const clearFailureAfter = (key: string, attempt: number) => {
	if (shownFailure?.key === key && shownFailure.attempt < attempt) {
		dismissShownFailure();
	}
};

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
	// dismissed and is announced as an alert. A later attempt at the same
	// thing that works takes it away again.
	const notifyFailed = useCallback(
		(key: string, attempt: number) => {
			dismissShownFailure();
			const entryId = appSnackbarStack.enqueue({
				// Rendered with the stable test id; only the entry id is new.
				...errorSnackbarEntry({
					id: PASSAGE_BLUR_FAILED_ID,
					title: translate('message.selectionReply.blurFailed.title'),
					text: translate('message.selectionReply.blurFailed.text'),
					t: translate
				}),
				id: `${PASSAGE_BLUR_FAILED_ID}-${attempt}`
			});
			shownFailure = { entryId, key, attempt };
		},
		[translate]
	);

	const blurPassage = useCallback(
		(
			passage: { eventId: string },
			blur: { start: number; length: number }
		) => {
			if (!matrixRoomId) {
				return;
			}
			const key = `blur ${matrixRoomId} ${passage.eventId} ${blur.start} ${blur.length}`;
			const attempt = ++attemptCount;
			chatTransportService
				.sendPassageBlur({
					matrixRoomId,
					targetEventId: passage.eventId,
					start: blur.start,
					length: blur.length
				})
				.then(
					() => clearFailureAfter(key, attempt),
					() => notifyFailed(key, attempt)
				);
		},
		[matrixRoomId, notifyFailed]
	);

	const removeBlur = useCallback(
		(eventId: string, blurId: string): Promise<void> => {
			if (!matrixRoomId) {
				return Promise.resolve();
			}
			const key = `lift ${matrixRoomId} ${blurId}`;
			const attempt = ++attemptCount;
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
				.then(
					() => clearFailureAfter(key, attempt),
					() => notifyFailed(key, attempt)
				);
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
