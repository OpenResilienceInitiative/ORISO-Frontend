import { isPracticeRoomId } from '../../practice/practiceIds';
import {
	failedSessionKeys,
	matrixRoomHistoryKeyTransfer
} from '../../services/matrixRoomHistoryKeyTransfer';

// Practice rooms (FE#1622) have no keys to fetch; parked in the real
// key-transfer singleton they would be retried on the real client.
// B10: asks only with an unreadable event in hand, naming its Megolm
// session, so the service asks each room once unless a new session fails.
export const requestHistoryKeys = (
	roomId: string,
	events: readonly unknown[]
) => {
	if (isPracticeRoomId(roomId)) return;
	const failedSessions = failedSessionKeys(events);
	if (failedSessions.length === 0) return;
	void matrixRoomHistoryKeyTransfer.requestKeys(roomId, { failedSessions });
};
