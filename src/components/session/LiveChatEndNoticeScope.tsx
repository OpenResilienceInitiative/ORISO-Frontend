import * as React from 'react';
import { useContext, useMemo, useState } from 'react';
import { ActiveSessionContext } from '../../globalState';
import { STATUS_FINISHED } from '../../globalState/interfaces/SessionsDataInterface';
import { isRunningLiveChat } from '../sessionsList/finishedLiveChat';
import { detectLiveChatEnd } from './guestLiveChatEnd';

interface TimelineMessage {
	_id?: string | null;
	message?: string | null;
	/** The room the message came from (`buildRoomTimeline`). */
	rid?: string | null;
	/** The server's stamp of the event, in ms (`prepareMessages`). */
	messageTime?: string | number | null;
	isEdited?: boolean;
}

/** Status 3 as the item's status type takes it (a literal, not a number). */
const ENDED_STATUS: typeof STATUS_FINISHED = STATUS_FINISHED;

const stampOf = (message: TimelineMessage): number => {
	const stamp = Number(message?.messageTime);
	return Number.isFinite(stamp) ? stamp : Number.NEGATIVE_INFINITY;
};

/**
 * matrix-js-sdk names a message it has not sent yet `~<room>:<txn>` and
 * stamps it with this browser's clock, not the server's.
 */
const isLocalEcho = (message: TimelineMessage) =>
	message?._id?.startsWith('~') === true;

/** The server's stamp of the newest message the server has. */
export const newestServerStamp = (
	messages: ReadonlyArray<TimelineMessage>
): number =>
	messages.reduce(
		(newest, message) =>
			isLocalEcho(message) ? newest : Math.max(newest, stampOf(message)),
		Number.NEGATIVE_INFINITY
	);

/**
 * Whether the "chat ended" notice (USER_LEFT_CHAT) is among `messages`,
 * stamped by the server after `after`, and not an edit (the server posts the
 * notice; it never edits a message into it) nor an unsent message (stamped
 * by this browser, and its send can still fail). Only the newer messages are
 * parsed, so this stays cheap on a long timeline.
 */
export const endNoticeArrived = (
	messages: ReadonlyArray<TimelineMessage> | undefined,
	after: number
): boolean =>
	(messages ?? []).some(
		(message) =>
			!isLocalEcho(message) &&
			stampOf(message) > after &&
			!message.isEdited &&
			detectLiveChatEnd([message], undefined) !== null
	);

/**
 * Hands the open conversation on as ended (status 3) as soon as the
 * "chat ended" notice arrives in a running live chat (Frank, 12 Dec 2026).
 * The composer, the message actions and the call controls inside read the
 * open session from this context, so the chat becomes read-only for them at
 * once. Before, a guest's "Chat beenden" left the counsellor's open chat
 * writable until a reload: the open session is not fetched again on its end.
 *
 * Only a notice that arrives counts: one in the chat's own room, newer by the
 * server's stamps than every message the room showed first. Those first
 * messages are the history the server's status was read with, and that
 * status is their truth, so an older notice locks nothing: neither a chat
 * that ended and runs again, nor a look-alike text sent before (the server
 * posts the notice as the guest, so its sender proves nothing), nor another
 * conversation's timeline on a switch. This browser's clock is never
 * compared with the server's. Once ended, the chat stays ended while it is
 * open; opening another conversation and coming back, or a reload, starts
 * from the server's status again, which is ended (3) after a real end.
 *
 * Everything else of the context is passed on unchanged; while nothing
 * changes it is the very same context value.
 */
export const LiveChatEndNoticeScope = ({
	messages,
	children
}: {
	/** The client room's timeline (never a side room's). */
	messages: ReadonlyArray<TimelineMessage> | undefined;
	children?: React.ReactNode;
}) => {
	const context = useContext(ActiveSessionContext);
	const activeSession = context?.activeSession;
	const viewedId = activeSession?.item?.id ?? null;
	const running = isRunningLiveChat(activeSession);
	const sessionRid = activeSession?.rid;
	const sessionRoomId = activeSession?.item?.matrixRoomId;
	const roomIds = useMemo(
		() =>
			[sessionRid, sessionRoomId].filter((id): id is string =>
				Boolean(id)
			),
		[sessionRid, sessionRoomId]
	);
	const ownMessages = useMemo(
		() =>
			(messages ?? []).filter(
				(message) =>
					Boolean(message?.rid) && roomIds.includes(message.rid)
			),
		[messages, roomIds]
	);

	// Per open conversation: the server's stamp of the newest message the
	// room showed first (null until it shows one the server stamped), and whether the end
	// arrived since. Reset whenever another conversation opens, and set while
	// rendering (React's pattern for state that follows props), so no frame
	// uses another conversation's.
	const [opened, setOpened] = useState<{
		viewedId: number | string | null;
		firstSeen: number | null;
		ended: boolean;
	}>({ viewedId, firstSeen: null, ended: false });
	let seen = opened;
	if (seen.viewedId !== viewedId) {
		seen = { viewedId, firstSeen: null, ended: false };
	}
	// Only a message the server stamped sets the history's end; one this
	// browser has not sent yet says nothing about it.
	const newestStamp =
		running && seen.firstSeen === null
			? newestServerStamp(ownMessages)
			: Number.NEGATIVE_INFINITY;
	if (Number.isFinite(newestStamp)) {
		seen = { ...seen, firstSeen: newestStamp };
	} else if (
		running &&
		seen.firstSeen !== null &&
		!seen.ended &&
		endNoticeArrived(ownMessages, seen.firstSeen)
	) {
		seen = { ...seen, ended: true };
	}
	if (seen !== opened) {
		setOpened(seen);
	}
	const ended = running && seen.ended;

	const value = useMemo(
		() =>
			!context || !ended
				? context
				: {
						...context,
						activeSession: {
							...activeSession,
							item: {
								...activeSession.item,
								status: ENDED_STATUS
							}
						}
					},
		[context, ended, activeSession]
	);
	return (
		<ActiveSessionContext.Provider value={value}>
			{children}
		</ActiveSessionContext.Provider>
	);
};
