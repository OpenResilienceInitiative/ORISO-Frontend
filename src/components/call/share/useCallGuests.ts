import { useEffect, useState } from 'react';
import { chatTransportService } from '../../../services/chatTransportService';
import { callGuestsOf, type CallGuest } from './callGuests';

const NO_GUESTS: CallGuest[] = [];

const same = (left: readonly CallGuest[], right: readonly CallGuest[]) =>
	left.length === right.length &&
	left.every(
		(guest, index) =>
			guest.matrixUserId === right[index].matrixUserId &&
			guest.name === right[index].name
	);

/**
 * The guests of a running call, kept current from the counsellor's own
 * Matrix client (#1052): who is in the call's room but not in its
 * conversation. Re-read whenever either room's membership changes; both
 * lists are loaded in full first, since the client syncs members lazily.
 *
 * Empty without a call room of its own (`mediaRoomId`).
 */
export const useCallGuests = (
	conversationRoomId: string | null | undefined,
	mediaRoomId: string | null | undefined,
	clientGeneration = 0
): readonly CallGuest[] => {
	// Kept with the rooms it was read for: another call starts empty.
	const [read, setRead] = useState<{
		rooms: string;
		guests: readonly CallGuest[];
	} | null>(null);
	const rooms =
		conversationRoomId && mediaRoomId
			? `${mediaRoomId}\n${conversationRoomId}`
			: null;

	useEffect(() => {
		if (!conversationRoomId || !mediaRoomId || !rooms) return undefined;
		let active = true;
		// Only the latest read may answer: an older one can finish later.
		let latest = 0;
		const load = async () => {
			const turn = ++latest;
			const [callMembers, conversationMembers] = await Promise.all([
				chatTransportService.loadMatrixRoomMembers(mediaRoomId),
				chatTransportService.loadMatrixRoomMembers(conversationRoomId)
			]);
			if (!active || turn !== latest) return;
			const next = callGuestsOf({
				callMembers,
				conversationMembers,
				ownUserId: chatTransportService.getMyMatrixUserId()
			});
			setRead((current) =>
				current?.rooms === rooms && same(current.guests, next)
					? current
					: { rooms, guests: next }
			);
		};
		const refresh = () => void load().catch(() => undefined);
		const stops = [
			chatTransportService.onMatrixRoomMembers(mediaRoomId, refresh),
			chatTransportService.onMatrixRoomMembers(
				conversationRoomId,
				refresh
			)
		];
		refresh();
		return () => {
			active = false;
			stops.forEach((stop) => stop?.());
		};
	}, [conversationRoomId, mediaRoomId, rooms, clientGeneration]);

	return read && read.rooms === rooms ? read.guests : NO_GUESTS;
};
