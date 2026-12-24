import { parseMessagePrefixes } from '../message/messageConstants';

/**
 * #1315: whether a room's messages carry the "a supervisor reads along"
 * notice. An own message is never the platform's.
 */
export const announcesSupervision = (
	messages: ReadonlyArray<{ message?: string | null; userId: string }>,
	isMyMessage: (userId: string) => boolean
) =>
	messages.some(
		(message) =>
			!isMyMessage(message.userId) &&
			Boolean(
				parseMessagePrefixes(message.message)
					.systemNotificationSupervisionActive
			)
	);
