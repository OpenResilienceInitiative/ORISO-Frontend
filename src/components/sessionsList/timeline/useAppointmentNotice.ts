/**
 * The line a 1:1 appointment change leaves in its conversation (FE#1960). It
 * goes through the normal send path, so the room's encryption covers it, and
 * it is refused when the room is not encrypted (#2337). The appointment
 * already changed: a failed notice only tells the person, in the app's error
 * pop-up, which stays until closed (FE#2376: the send can take 20 s to fail,
 * and the old toast left after 3 s).
 *
 * A notice sent before chat finished signing in stays queued until chat can
 * send (FE#2376, FE#3131): the calendar is usable before that (#2868). The
 * caller is not held up meanwhile, unless it is `quiet`, and closing or
 * reloading the page asks first, as the queue lives only in this page.
 * Notices of one conversation leave in the order they were asked for, and a
 * notice whose sender signed out meanwhile is dropped without a pop-up: the
 * room is looked up here so that check is the last thing before the send.
 *
 * It carries the slot as data (`appointmentNotice.ts`), so the chat draws it
 * as an appointment card in the reader's language, with the old slot of a
 * move; the sentence stays as its description for previews.
 */
import type { AppointmentKind } from '../../calendar/calendarModel';
import { useCallback, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { apiGetSessionRoomBySessionId } from '../../../api/apiGetSessionRooms';
import { apiSendMessage } from '../../../api/apiSendMessage';
import { UserDataContext } from '../../../globalState';
import {
	isMatrixChatReady,
	isPracticeStandIn,
	waitForMatrixChat
} from '../../../services/matrixClientRegistry';
import { resolveSessionRoomRouteId } from '../../../utils/matrixRoomUtils';
import { errorSnackbarEntry } from '../../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../../m3Snackbar/snackbarStack';
import {
	buildAppointmentNoticePayload,
	isCardNoticeKind
} from '../../message/appointmentNotice';
import { SYSTEM_NOTIFICATION_PREFIX } from '../../message/messageConstants';
import { normalizeTimelineLocale } from '../futureTimelineTime';
import {
	appointmentNoticeKey,
	type AppointmentNoticeKind
} from './conversationAppointments';
import { holdPageForNotice } from './holdPageForNotice';
import { formatEntrySlot } from './timelineModel';

export interface AppointmentNotice {
	kind: AppointmentNoticeKind;
	start: Date;
	end?: Date;
	sessionId: number;
	appointmentId?: string;
	matrixRoomId?: string;
	/** A move: the slot it had before, shown struck through. */
	previousStart?: Date;
	previousEnd?: Date;
	/**
	 * A Supervision room (FE#2494): the notice takes the supervision
	 * composer's protected mail path, so only the supervision pair is
	 * notified, never the advice seeker of the case.
	 */
	feedbackMailIntent?: boolean;
	/**
	 * The caller reports a failure itself (one message for a group
	 * appointment's many notices, UserService#1845): the promise rejects.
	 */
	quiet?: boolean;
	/**
	 * A group appointment's notice (UserService#1845): its card offers no
	 * personal reminder and no 1:1 to book again.
	 */
	groupAppointment?: boolean;
	newModality?: AppointmentKind;
}

/** The notice still on its way, per conversation; never rejects. */
const pendingNotices = new Map<number, Promise<unknown>>();

export const useAppointmentNotice = () => {
	const { t, i18n } = useTranslation();
	const { userData } = useContext(UserDataContext);
	const senderName = userData?.displayName || userData?.userName || null;

	return useCallback(
		({
			kind,
			start,
			end,
			sessionId,
			appointmentId,
			matrixRoomId,
			previousStart,
			previousEnd,
			feedbackMailIntent = false,
			quiet = false,
			newModality,
			groupAppointment = false
		}: AppointmentNotice) => {
			const date = formatEntrySlot(
				{ start, end },
				normalizeTimelineLocale(i18n.resolvedLanguage, i18n.language)
			);
			const sentence = newModality
				? `${t('message.appointmentNotice.groupUpdated', { modality: t(`calendar.kinds.${newModality}`) })} · ${date}`
				: t(appointmentNoticeKey(kind), { date });
			// A request and its answer (FE#2287) have no card yet: they stay
			// the plain sentence they were before the card existed.
			const message = isCardNoticeKind(kind)
				? `${SYSTEM_NOTIFICATION_PREFIX}${buildAppointmentNoticePayload(
						{
							kind,
							start,
							end,
							previousStart,
							previousEnd,
							newModality,
							appointmentId,
							description: sentence,
							groupAppointment
						}
					)}`
				: sentence;
			const send = (room: string) =>
				apiSendMessage(
					message,
					room,
					false,
					false,
					sessionId,
					room,
					null,
					false,
					senderName,
					null,
					null,
					undefined,
					false,
					feedbackMailIntent,
					// #2337: an appointment's time never goes into an unencrypted room.
					true
				);
			// Whoever asked for the notice: a sign-out while it is on its way
			// ends it, also when the same account signs in again.
			const { signedOut, release } = holdPageForNotice();
			const deliver = async () => {
				if (signedOut()) return;
				let room = matrixRoomId;
				if (!room) {
					// Looked up here, not by the send: whoever is signed in
					// when the answer arrives must still be the sender.
					const { sessions } =
						await apiGetSessionRoomBySessionId(sessionId);
					if (signedOut()) return;
					room = resolveSessionRoomRouteId(sessions?.[0]?.session);
					if (!room)
						throw new Error(
							'Cannot send message: session has no Matrix room'
						);
				}
				return send(room);
			};
			// Behind an earlier notice of this conversation that is still
			// on its way, so the chat reads them in the order they happened;
			// each notice waits for chat on its own.
			const earlier = pendingNotices.get(sessionId);
			const queued = async () => {
				await earlier;
				// A practice notice goes to the tour's stand-in; a real one
				// waits for the real chat, also while a tour is open.
				if (!inPractice) await waitForMatrixChat(signedOut);
				return deliver();
			};
			const inPractice = isPracticeStandIn();
			const chatStarting = !isMatrixChatReady();
			const delivery = (
				earlier || chatStarting ? queued() : deliver()
			).catch((error) => {
				// Nobody is left to tell, and the pop-up stack was cleared.
				if (signedOut()) return;
				if (quiet) throw error;
				appSnackbarStack.enqueue(
					errorSnackbarEntry({
						// One per conversation: a repeat replaces it.
						id: `appointment-notice-failed-${sessionId}`,
						title: t(
							'sessionList.timeline.appointment.noticeFailed.title'
						),
						text: t(
							'sessionList.timeline.appointment.noticeFailed.text'
						),
						t
					})
				);
			});
			// A failed notice does not hold the next one back.
			const settled = delivery.then(
				() => undefined,
				() => undefined
			);
			pendingNotices.set(sessionId, settled);
			void settled.then(() => {
				release();
				if (pendingNotices.get(sessionId) === settled)
					pendingNotices.delete(sessionId);
			});
			// A dialog must not stay busy for as long as chat takes to start.
			return chatStarting && !quiet ? Promise.resolve() : delivery;
		},
		[t, i18n, senderName]
	);
};
