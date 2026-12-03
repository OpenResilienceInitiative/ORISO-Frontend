import * as React from 'react';
import { useTranslation } from 'react-i18next';
import BedtimeOutlinedIcon from '@mui/icons-material/BedtimeOutlined';
import type { LiveChatQueuePresence } from '../../globalState/interfaces/SessionsDataInterface';
import {
	formatQueueCountdown,
	useQueueCountdown
} from '../sessionsList/liveChatQueuePresence';

/**
 * A waiting live-chat guest who left the waiting page (Staging demo, Dec
 * 2026): asleep, skipped when the counsellor takes the next person, and
 * holding their place for the time shown.
 */
export const LiveChatQueueSleepBadge = ({
	presence
}: {
	presence?: LiveChatQueuePresence | null;
}) => {
	const { t: translate } = useTranslation();
	const asleep = Boolean(presence?.asleep);
	const left = useQueueCountdown(
		asleep ? (presence?.secondsUntilRemoved ?? null) : null
	);
	if (!asleep || left === null) return null;
	return (
		// A plain span, no live region: the countdown changes every second.
		<span className="sessionsListItem__queueAsleep">
			<BedtimeOutlinedIcon fontSize="inherit" aria-hidden="true" />
			{translate('liveChat.queue.asleep', {
				time: formatQueueCountdown(left)
			})}
		</span>
	);
};
