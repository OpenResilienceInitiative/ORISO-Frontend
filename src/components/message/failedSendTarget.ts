/**
 * Where a failed send belongs (review B2 D-2). A composer sends to ONE of
 * three places — the client chat, a thread of it, or another room (the
 * supervision side room, `targetRoomId`) — and its "Sending message failed"
 * card plus the retry must stay in exactly that place. No React, no DOM.
 */
export interface FailedSendTargetFields {
	threadRootId?: string | null;
	/**
	 * The room the composer sent to. It names the client room for the main chat
	 * and its threads too, so a retry stays on that room; empty = client room.
	 */
	targetRoomId?: string | null;
}

export type FailedSendTarget =
	| { kind: 'main'; clientRoomId: string | null | undefined }
	| {
			kind: 'thread';
			rootId: string;
			clientRoomId: string | null | undefined;
	  }
	| { kind: 'room'; roomId: string };

const isClientRoom = (
	targetRoomId: string | null,
	clientRoomId: string | null | undefined
): boolean => !targetRoomId || targetRoomId === clientRoomId;

export const failedSendBelongsTo = (
	failed: FailedSendTargetFields,
	target: FailedSendTarget
): boolean => {
	const threadRootId = failed.threadRootId || null;
	const targetRoomId = failed.targetRoomId || null;
	switch (target.kind) {
		case 'main':
			return (
				!threadRootId && isClientRoom(targetRoomId, target.clientRoomId)
			);
		case 'thread':
			return (
				threadRootId === target.rootId &&
				isClientRoom(targetRoomId, target.clientRoomId)
			);
		case 'room':
			return targetRoomId === target.roomId;
		default:
			return false;
	}
};
