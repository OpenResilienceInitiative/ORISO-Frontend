/**
 * What the client room (the chat with the advice seeker) of an open
 * conversation still allows. Side rooms (supervision, team) decide their own.
 *
 * An ended or archived live chat (Frank, 11 Dec 2026: status 3, also after a
 * restore, or status 4) is read-only: nothing is sent into its room, not a
 * reply, an edit, a deletion, a reaction, a thread or passage answer or a
 * retry.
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
	canWriteThreads,
	canReplyToPassages
}: {
	isRejectedSession: boolean;
	isReadOnlyViewer: boolean;
	isReadOnlyLiveChat: boolean;
	canWriteThreads: boolean;
	canReplyToPassages: boolean;
}): ClientRoomActions => {
	const closed = isRejectedSession || isReadOnlyLiveChat;
	return {
		reply: !closed && !isReadOnlyViewer,
		edit: !closed,
		delete: !closed,
		react: !closed && !isReadOnlyViewer,
		threadReply: canWriteThreads && !isReadOnlyLiveChat,
		passageReply: canReplyToPassages && !isReadOnlyLiveChat,
		retry: !closed
	};
};
