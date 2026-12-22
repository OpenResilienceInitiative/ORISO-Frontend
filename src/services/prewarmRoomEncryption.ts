import { getMatrixClientService } from './matrixClientRegistry';

/**
 * Starts sharing the room key of `roomId` now, so the call's first encrypted
 * event does not have to wait for it (#2861, call performance).
 *
 * Starting a call writes two encrypted events into the conversation room (the
 * call card and the invitation) before the call window can open. The first one
 * waited for the Megolm room key to reach every device in the room: a device
 * list query, one-time key claims and a to-device batch per device group,
 * several seconds on Dev. matrix-js-sdk queues `prepareToEncrypt` and
 * `encryptEvent` on the same promise, so the call's first event simply finds
 * the key already shared. This is what Element Web does when someone starts
 * typing. Nothing leaves the device that the next message would not send.
 *
 * Best effort: without a client, room or crypto it does nothing.
 * `prepareToEncrypt` returns nothing, so the try/catch below only covers a
 * synchronous throw. A failure while the key is being shared stays inside
 * the SDK, and the call's first encrypted send shares the key again.
 */
export const prewarmRoomEncryption = (
	roomId: string | null | undefined
): void => {
	if (!roomId) return;
	try {
		const client = getMatrixClientService()?.getClient?.();
		const room = client?.getRoom?.(roomId);
		if (!room) return;
		client?.getCrypto?.()?.prepareToEncrypt(room);
	} catch {
		// A synchronous throw; the send that follows shares the key itself.
	}
};
