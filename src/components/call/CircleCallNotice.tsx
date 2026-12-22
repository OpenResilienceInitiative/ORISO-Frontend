import * as React from 'react';
import { apiCallState } from '../../api/apiCallState';
import { ModeratorReturnNotice } from './ModeratorReturnNotice';

/** The timeline can be unmounted while the embedded call is in fullscreen. */
export function CircleCallNotice({
	callId,
	sourceRoomId,
	callRoomId
}: {
	callId: string;
	sourceRoomId: string;
	callRoomId: string;
}) {
	const [deadline, setDeadline] = React.useState<number>();
	React.useEffect(() => {
		let active = true;
		let timer: number | undefined;
		const refresh = async () => {
			const state = await apiCallState({
				callId,
				roomRef: sourceRoomId,
				callRoomId,
				callType: 'video',
				state: 'running',
				participants: []
			}).catch(() => null);
			if (!active) return;
			if (state) setDeadline(state.moderatorReconnectDeadline);
			if (!state || state.state === 'running')
				timer = window.setTimeout(refresh, 5000);
		};
		void refresh();
		return () => {
			active = false;
			window.clearTimeout(timer);
		};
	}, [callId, sourceRoomId, callRoomId]);
	if (!deadline) return null;
	return (
		<div
			style={{
				position: 'absolute',
				top: 'calc(64px + env(safe-area-inset-top))',
				left: 12,
				right: 12,
				zIndex: 10,
				display: 'flex',
				justifyContent: 'center',
				pointerEvents: 'none'
			}}
		>
			<div style={{ pointerEvents: 'auto', maxWidth: '100%' }}>
				<ModeratorReturnNotice inCall deadline={deadline} />
			</div>
		</div>
	);
}
