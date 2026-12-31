import type { TFunction } from 'i18next';
import { apiSendMessage } from '../../../api/apiSendMessage';
import { SYSTEM_NOTIFICATION_PREFIX } from '../../message/messageConstants';
import {
	buildDeclineReplyPayload,
	DeclineReply,
	declineReplyText
} from './declineReply';

/**
 * The reply as the counsellor's own chat message (FE#2584). Like an
 * appointment's time (#2337) it never goes into an unencrypted room.
 */
export const sendDeclineReply = async (
	conversation:
		| { sessionId: number; roomId?: never }
		| { roomId: string; sessionId?: never },
	reply: DeclineReply,
	t: TFunction,
	locale?: string
): Promise<void> => {
	const { sessionId, roomId } = conversation;
	await apiSendMessage(
		`${SYSTEM_NOTIFICATION_PREFIX}${buildDeclineReplyPayload(
			reply,
			declineReplyText(t, locale, reply)
		)}`,
		roomId ?? sessionId,
		true,
		true,
		sessionId,
		roomId,
		null,
		false,
		null,
		null,
		null,
		undefined,
		false,
		false,
		true
	);
};
