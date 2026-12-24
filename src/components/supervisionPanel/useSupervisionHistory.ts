/**
 * FE#2974: what was discussed in the ended supervisions of a case. The rooms
 * stay until the case is deleted; the counsellor reads them, nobody writes.
 *
 * The timeline is its own list, like every side room: it is never merged into
 * the chat with the advice seeker.
 */
import { useEffect, useMemo, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiGetSupervisionHistory } from '../../api/apiGetSupervisionHistory';
import { useMatrixRoomVersion } from '../../hooks/useMatrixRoomVersion';
import { isPracticeId } from '../../practice/practiceIds';
import { chatTransportService } from '../../services/chatTransportService';
import { MATRIX_HISTORY_KEYS_IMPORTED_EVENT } from '../../services/matrixRoomHistoryKeyTransfer';
import { isTeamRoomKnownEmpty } from '../chatStage/teamPanelState';
import type { MessageItem } from '../message/MessageItemComponent';
import { requestHistoryKeys } from '../session/requestHistoryKeys';
import { buildRoomTimeline } from '../session/roomTimeline';

const NO_ROOMS: string[] = [];

export interface SupervisionHistoryInput {
	/** The 1:1 case, or `undefined` for everyone who must not ask. */
	sessionId: number | undefined;
	/** The history is on screen: load it completely. */
	open: boolean;
	/** Changes when a supervision of the case starts or ends. */
	revision?: string | number;
}

export interface SupervisionHistory {
	/** The viewer can read an ended supervision here. */
	available: boolean;
	messages: MessageItem[];
	/** Older messages could not be fetched; what is shown is incomplete. */
	incomplete: boolean;
}

export const useSupervisionHistory = ({
	sessionId,
	open,
	revision
}: SupervisionHistoryInput): SupervisionHistory => {
	const { t: translate } = useTranslation();
	const encryptedFallbackText = translate('e2ee.message.encryption.text');
	const [lookup, setLookup] = useState<{
		sessionId: number;
		roomIds: string[];
	} | null>(null);
	const [change, refresh] = useReducer((count: number) => count + 1, 0);
	const [incomplete, setIncomplete] = useState(false);

	useEffect(() => {
		if (!sessionId || isPracticeId(sessionId)) {
			return undefined;
		}
		let cancelled = false;
		apiGetSupervisionHistory(sessionId)
			.then((rooms) => {
				if (!cancelled) {
					setLookup({
						sessionId,
						roomIds: rooms.map((room) => room.matrixRoomId)
					});
				}
			})
			.catch(() => {
				if (!cancelled) setLookup(null);
			});
		return () => {
			cancelled = true;
		};
	}, [sessionId, revision]);

	// A late answer never shows one case's rooms in another.
	const roomIds =
		lookup && lookup.sessionId === sessionId ? lookup.roomIds : NO_ROOMS;
	// All rooms of the case arrive with the same sync; one of them is enough.
	const clientVersion = useMatrixRoomVersion(roomIds[roomIds.length - 1]);

	useEffect(() => {
		const detach = roomIds.flatMap((roomId) => [
			chatTransportService.onMatrixTimeline(roomId, refresh),
			chatTransportService.onMatrixRedaction(roomId, refresh),
			chatTransportService.onMatrixRoomLifecycle(roomId, refresh)
		]);
		const onKeys = (event: Event) => {
			if (roomIds.includes((event as CustomEvent).detail?.roomId)) {
				refresh();
			}
		};
		window.addEventListener(MATRIX_HISTORY_KEYS_IMPORTED_EVENT, onKeys);
		return () => {
			detach.forEach((stop) => stop?.());
			window.removeEventListener(
				MATRIX_HISTORY_KEYS_IMPORTED_EVENT,
				onKeys
			);
		};
	}, [roomIds, clientVersion]);

	const rooms = useMemo(
		() =>
			roomIds
				// A counsellor who took the case over was never in the room.
				.filter(
					(roomId) =>
						chatTransportService.getMyMatrixRoomMembership(
							roomId
						) === 'join'
				)
				.map((roomId) => {
					const events = chatTransportService.getMatrixRoomMessages(
						roomId,
						Infinity
					);
					return {
						roomId,
						events,
						messages: buildRoomTimeline(
							events,
							roomId,
							chatTransportService.getMatrixRoom(roomId),
							encryptedFallbackText
						)
					};
				})
				.filter(
					({ roomId, messages }) =>
						!isTeamRoomKnownEmpty({
							membership: 'join',
							messageCount: messages.length,
							hasMoreOnServer:
								chatTransportService.getMatrixRoomHistoryState(
									roomId
								).hasMoreOnServer
						})
				),
		// `change` and `clientVersion` stand for the Matrix store read above.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[roomIds, encryptedFallbackText, change, clientVersion]
	);

	useEffect(() => {
		if (open) {
			rooms.forEach(({ roomId, events }) =>
				requestHistoryKeys(roomId, events)
			);
		}
	}, [open, rooms]);

	const readableRoomIds = rooms.map(({ roomId }) => roomId).join(' ');
	useEffect(() => {
		setIncomplete(false);
		if (!open || !readableRoomIds) {
			return undefined;
		}
		let cancelled = false;
		const loadCompletely = async (roomId: string) => {
			let more =
				chatTransportService.getMatrixRoomHistoryState(
					roomId
				).hasMoreOnServer;
			while (more && !cancelled) {
				more =
					await chatTransportService.loadEarlierMatrixRoomMessages(
						roomId
					);
				if (!cancelled) refresh();
			}
		};
		Promise.all(readableRoomIds.split(' ').map(loadCompletely)).catch(
			() => {
				if (!cancelled) setIncomplete(true);
			}
		);
		return () => {
			cancelled = true;
		};
	}, [open, readableRoomIds, clientVersion]);

	const messages = useMemo(
		() => rooms.flatMap((room) => room.messages),
		[rooms]
	);
	return { available: rooms.length > 0, messages, incomplete };
};
