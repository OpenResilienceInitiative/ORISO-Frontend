import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Snackbar } from '../../m3Snackbar/M3Snackbar';
import type { QueueNoticeKind } from './useQueueInactivityWarning';

const MESSAGES: Record<QueueNoticeKind, string> = {
	ping: 'liveChat.queue.idlePing',
	inactive: 'liveChat.queue.idleInactive',
	back: 'liveChat.queue.backActive'
};

/**
 * The waiting page's notice (Staging demo, Dec 2026): "Sind Sie noch da?"
 * after 2:30 without activity, inactive after 3:00, and active again once
 * the guest is back. Its one action switches the waiting page's sounds off
 * or on. The page's activity watch ignores touches on the notice itself
 * (`data-queue-idle-notice`); its buttons count as activity on their own.
 */
export const QueueIdleNotice = ({
	notice,
	minutesLeft,
	muted,
	onClose,
	onToggleMute
}: {
	notice: QueueNoticeKind | null;
	minutesLeft: number;
	muted: boolean;
	onClose: () => void;
	onToggleMute: () => void;
}) => {
	const { t: translate } = useTranslation();
	if (notice === null) return null;
	return (
		<div data-queue-idle-notice="">
			<M3Snackbar
				message={
					notice === 'inactive'
						? translate(MESSAGES[notice], { minutes: minutesLeft })
						: translate(MESSAGES[notice])
				}
				action={{
					label: translate(
						muted
							? 'liveChat.queue.soundOn'
							: 'liveChat.queue.soundOff'
					),
					onClick: onToggleMute
				}}
				actionOnOwnLine
				onClose={onClose}
				closeLabel={translate('liveChat.queue.expiredNoticeClose')}
				autoHideDuration={notice === 'back' ? 8000 : null}
			/>
		</div>
	);
};
