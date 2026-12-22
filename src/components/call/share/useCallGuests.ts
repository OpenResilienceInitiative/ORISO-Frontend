import { useEffect, useMemo, useReducer } from 'react';
import { useLoadRoomMembers } from '../../../hooks/useLoadRoomMembers';
import { getMatrixRtcMembershipReaderUserId } from '../../../resources/scripts/runtimeConfig';
import { chatTransportService } from '../../../services/chatTransportService';
import {
	callGuestsOf,
	type CallGuest,
	type CallRoomMember
} from './callGuests';

const NO_GUESTS: readonly CallGuest[] = [];
const NO_ACCOUNTS: readonly string[] = [];

const membersOf = (roomId: string): CallRoomMember[] =>
	chatTransportService.getMatrixRoom(roomId)?.getMembers?.() ?? [];

/**
 * The guests of a running call, kept current from the counsellor's own
 * Matrix client (#1052): who is in the call's room but not in its
 * conversation. Re-read whenever either room's membership changes.
 *
 * The client syncs members lazily, so a partly known room would lie in both
 * directions: a guest missing from the call room has no "Entfernen", and a
 * member missing from the conversation looks like a guest. The list is
 * therefore empty until BOTH rooms are known in full (`useLoadRoomMembers`
 * loads them, retries with backoff and starts over on a replaced client),
 * and stays empty when a load gave up: no list rather than a wrong one.
 *
 * Empty without a call room of its own (`mediaRoomId`).
 *
 * `serverAccountIds` are the accounts the call's link names as the server's
 * own (#3072): one observes every call room, and in a circle call it is not
 * in the conversation, so only the server can tell it from a guest.
 */
export const useCallGuests = (
	conversationRoomId: string | null | undefined,
	mediaRoomId: string | null | undefined,
	clientGeneration = 0,
	serverAccountIds: readonly string[] = NO_ACCOUNTS
): readonly CallGuest[] => {
	const callRoom = useLoadRoomMembers(mediaRoomId);
	const conversationRoom = useLoadRoomMembers(
		mediaRoomId ? conversationRoomId : null
	);
	const complete = callRoom === 'loaded' && conversationRoom === 'loaded';
	const [membership, membershipChanged] = useReducer(
		(count: number) => count + 1,
		0
	);

	useEffect(() => {
		if (!conversationRoomId || !mediaRoomId || !complete) return undefined;
		const stops = [
			chatTransportService.onMatrixRoomMembers(
				mediaRoomId,
				membershipChanged
			),
			chatTransportService.onMatrixRoomMembers(
				conversationRoomId,
				membershipChanged
			)
		];
		// A change between the render and this attachment is not replayed.
		membershipChanged();
		return () => stops.forEach((stop) => stop?.());
	}, [conversationRoomId, mediaRoomId, complete, clientGeneration]);

	return useMemo(
		() =>
			conversationRoomId && mediaRoomId && complete
				? callGuestsOf({
						callMembers: membersOf(mediaRoomId),
						conversationMembers: membersOf(conversationRoomId),
						ownUserId: chatTransportService.getMyMatrixUserId(),
						serviceUserIds: [
							getMatrixRtcMembershipReaderUserId(),
							...serverAccountIds
						]
					})
				: NO_GUESTS,
		// `membership` and `clientGeneration` are the re-read signals: the
		// member lists live in the Matrix client, outside React.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[
			conversationRoomId,
			mediaRoomId,
			complete,
			membership,
			clientGeneration,
			serverAccountIds
		]
	);
};
