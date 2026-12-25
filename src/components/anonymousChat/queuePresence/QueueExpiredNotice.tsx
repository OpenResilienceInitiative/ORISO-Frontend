import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Snackbar } from '../../m3Snackbar/M3Snackbar';
import { QUEUE_EXPIRED_NOTICE, QUEUE_NOTICE_PARAM } from './queueExpiry';

/**
 * Back on the first screen after being too long inactive in the live-chat
 * queue (Staging demo, Dec 2026): why the guest is here, and that registering
 * again is the way back in.
 */
export const QueueExpiredNotice = () => {
	const { t: translate } = useTranslation();
	// Read once: the page was just opened by the sign-out's full page load.
	const [shown] = useState(
		() =>
			new URLSearchParams(window.location.search).get(
				QUEUE_NOTICE_PARAM
			) === QUEUE_EXPIRED_NOTICE
	);
	const [open, setOpen] = useState(true);
	if (!shown) return null;
	return (
		<M3Snackbar
			open={open}
			message={translate('liveChat.queue.expiredNotice')}
			onClose={() => setOpen(false)}
			closeLabel={translate('liveChat.queue.expiredNoticeClose')}
		/>
	);
};
