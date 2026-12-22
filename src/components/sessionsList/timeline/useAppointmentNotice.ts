/**
 * The line a 1:1 appointment change leaves in its conversation (FE#1960). It
 * goes through the normal send path, so the room's encryption covers it, and
 * it is refused when the room is not encrypted (#2337). The appointment
 * already changed: a failed notice only tells the person.
 *
 * It carries the slot as data (`appointmentNotice.ts`), so the chat draws it
 * as an appointment card in the reader's language, with the old slot of a
 * move; the sentence stays as its description for previews.
 */
import type { AppointmentKind } from '../../calendar/calendarModel';
import { useCallback, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { apiSendMessage } from '../../../api/apiSendMessage';
import {
	NOTIFICATION_TYPE_ERROR,
	NotificationsContext,
	UserDataContext
} from '../../../globalState';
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

export const useAppointmentNotice = () => {
	const { t, i18n } = useTranslation();
	const addNotification = useContext(NotificationsContext)?.addNotification;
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
			return apiSendMessage(
				message,
				matrixRoomId ?? sessionId,
				false,
				false,
				sessionId,
				matrixRoomId,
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
			).catch((error) => {
				if (quiet) throw error;
				addNotification?.({
					notificationType: NOTIFICATION_TYPE_ERROR,
					title: t(
						'sessionList.timeline.appointment.noticeFailed.title'
					),
					text: t(
						'sessionList.timeline.appointment.noticeFailed.text'
					)
				});
			});
		},
		[t, i18n, addNotification, senderName]
	);
};
