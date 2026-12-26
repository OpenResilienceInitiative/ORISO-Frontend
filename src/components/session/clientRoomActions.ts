/**
 * What the client room (the chat with the advice seeker) of an open
 * conversation still allows. Side rooms (supervision, team) decide their own.
 *
 * An ended or archived live chat (Frank, 11 Dec 2026: status 3, also after a
 * restore, or status 4) is read-only: nothing is sent into its room, not a
 * reply, an edit, a deletion, a reaction, a thread or passage answer or a
 * retry. The same holds for a chat waiting for its deletion (FE#2974, ADR-049
 * D1): it stays readable until it is purged. And for the chat of a direct-link
 * guest whose access expired (Frank, 23 Dec 2026): nobody would read it.
 */
export interface ClientRoomActions {
	reply: boolean;
	edit: boolean;
	delete: boolean;
	react: boolean;
	threadReply: boolean;
	passageReply: boolean;
	retry: boolean;
}

export const clientRoomActionsFor = ({
	isRejectedSession,
	isReadOnlyViewer,
	isReadOnlyLiveChat,
	isDeletionLocked,
	isGuestExpired,
	canWriteThreads,
	canReplyToPassages
}: {
	isRejectedSession: boolean;
	isReadOnlyViewer: boolean;
	isReadOnlyLiveChat: boolean;
	isDeletionLocked: boolean;
	isGuestExpired: boolean;
	canWriteThreads: boolean;
	canReplyToPassages: boolean;
}): ClientRoomActions => {
	const isReadOnlyRoom =
		isReadOnlyLiveChat || isDeletionLocked || isGuestExpired;
	const closed = isRejectedSession || isReadOnlyRoom;
	return {
		reply: !closed && !isReadOnlyViewer,
		edit: !closed,
		delete: !closed,
		react: !closed && !isReadOnlyViewer,
		threadReply: canWriteThreads && !isReadOnlyRoom,
		passageReply: canReplyToPassages && !isReadOnlyRoom,
		retry: !closed
	};
};
