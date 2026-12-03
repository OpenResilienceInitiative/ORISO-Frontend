import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Snackbar } from '../../m3Snackbar/M3Snackbar';

/**
 * Back on the waiting page after having been inactive (Staging demo, Dec
 * 2026): active again, and the place in the queue was held.
 */
export const QueueBackNotice = ({
	open,
	onClose
}: {
	open: boolean;
	onClose: () => void;
}) => {
	const { t: translate } = useTranslation();
	if (!open) return null;
	return (
		<M3Snackbar
			message={translate('liveChat.queue.backActive')}
			onClose={onClose}
			closeLabel={translate('liveChat.queue.expiredNoticeClose')}
			autoHideDuration={8000}
		/>
	);
};
