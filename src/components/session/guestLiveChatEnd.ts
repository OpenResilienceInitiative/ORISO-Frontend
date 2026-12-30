import { useMemo, useSyncExternalStore } from 'react';
import {
	ChatEndedBy,
	parseMessagePrefixes,
	SYSTEM_NOTIFICATION_USER_LEFT_CHAT
} from '../message/messageConstants';
import { isReadOnlyLiveChatStatus } from '../sessionsList/finishedLiveChat';

/**
 * When a guest's live chat is over (product owner, 3 Dec 2026, after the
 * Staging demo): the guest must see it at once, can no longer write, and has
 * to choose what happens to their access.
 *
 * Three signals, the first that arrives wins:
 * - the guest ended it here (`markGuestLiveChatEnded`), before anything else;
 * - the "chat ended" notice the server posts into the room (USER_LEFT_CHAT),
 *   which arrives live and says who ended it;
 * - the session status DONE or IN_ARCHIVE, after a reload (an ended live
 *   chat a counsellor accepted goes straight to the archive).
 *
 * After the end the guest's account is deactivated on the server, so this
 * never asks the server anything.
 */
export interface LiveChatEnd {
	endedBy: ChatEndedBy | null;
}

export const detectLiveChatEnd = (
	messages: ReadonlyArray<{ message?: string | null }> | undefined,
	status: number | string | null | undefined
): LiveChatEnd | null => {
	for (const item of messages ?? []) {
		const parsed = parseMessagePrefixes(item?.message);
		if (
			parsed.systemNotificationType === SYSTEM_NOTIFICATION_USER_LEFT_CHAT
		) {
			return { endedBy: parsed.systemNotificationEndedBy };
		}
	}
	return isReadOnlyLiveChatStatus(status) ? { endedBy: null } : null;
};

const endedHere = new Set<number>();
const listeners = new Set<() => void>();

export const markGuestLiveChatEnded = (sessionId: number): void => {
	if (endedHere.has(sessionId)) return;
	endedHere.add(sessionId);
	listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const useGuestLiveChatEnded = (
	sessionId: number | null | undefined
): boolean =>
	useSyncExternalStore(subscribe, () =>
		sessionId == null ? false : endedHere.has(sessionId)
	);

/**
 * The end state a guest's conversation view acts on: lock the composer and
 * show `LiveChatEndedDialog`. `isGuest` is false for a counsellor and for a
 * guest who converted to a lasting account (they keep their history).
 */
export const useGuestLiveChatEnd = ({
	isGuest,
	sessionId,
	messages,
	status
}: {
	isGuest: boolean;
	sessionId: number | null | undefined;
	messages: ReadonlyArray<{ message?: string | null }> | undefined;
	status: number | string | null | undefined;
}): LiveChatEnd | null => {
	const endedHereNow = useGuestLiveChatEnded(isGuest ? sessionId : null);
	const detected = useMemo(
		() => (isGuest ? detectLiveChatEnd(messages, status) : null),
		[isGuest, messages, status]
	);
	if (!isGuest) return null;
	return detected ?? (endedHereNow ? { endedBy: 'ADVICE_SEEKER' } : null);
};

export const resetGuestLiveChatEndForTests = (): void => {
	endedHere.clear();
	listeners.forEach((listener) => listener());
};
