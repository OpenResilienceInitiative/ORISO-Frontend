import { useEffect, useState } from 'react';
import { matrixLiveEventBridge } from '../../services/matrixLiveEventBridge';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import { bindFeedUpdateSignal } from '../../services/feedUpdateSignalBridge';

/** Matrix refresh metadata only; the persisted feed owns announcements. */
export const WebsocketHandler = () => {
	const [incomingRefreshRoomIds, setIncomingRefreshRoomIds] = useState<
		string[]
	>([]);
	useEffect(() => {
		const onDirectMessage = (event: {
			roomId?: string;
			eventId?: string;
			timestamp?: number;
			isOwnMessage?: boolean;
			enquiryAccepted?: boolean;
		}) => {
			messageEventEmitter.emit({
				roomId: event?.roomId,
				matrixEventId: event?.eventId,
				isOwnMessage: event?.isOwnMessage === true,
				timestamp: event?.timestamp,
				enquiryAccepted: event?.enquiryAccepted === true
			});
			const roomId = event?.roomId;
			if (!event?.isOwnMessage && roomId)
				setIncomingRefreshRoomIds((pending) =>
					pending.includes(roomId) ? pending : [...pending, roomId]
				);
		};
		matrixLiveEventBridge.on('directMessage', onDirectMessage);
		const unbindFeedSignal = bindFeedUpdateSignal();
		return () => {
			matrixLiveEventBridge.off('directMessage', onDirectMessage);
			unbindFeedSignal();
		};
	}, []);
	// #2862: after the room events of a render, one deferred refresh names
	// the rooms that received messages, as the room-less refresh came once
	// per render; only an open Matrix room timeline that reads one of them
	// reloads. The persisted feed still owns notification announcements.
	useEffect(() => {
		if (incomingRefreshRoomIds.length === 0) return;
		setIncomingRefreshRoomIds([]);
		messageEventEmitter.emit({
			refreshMatrixRoomIds: incomingRefreshRoomIds
		});
	}, [incomingRefreshRoomIds]);

	return null;
};
