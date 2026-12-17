import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Snackbar } from '../m3Snackbar/M3Snackbar';

/** The server owns the window. Opening another view must not restart it. */
export function ModeratorReturnNotice({
	deadline,
	onReturn,
	inCall = false
}: {
	deadline: number;
	onReturn?: () => void;
	inCall?: boolean;
}) {
	const { t } = useTranslation();
	const [now, setNow] = React.useState(() => Date.now());
	const [dismissed, setDismissed] = React.useState<number>();
	const seconds = Math.min(60, Math.ceil((deadline - now) / 1000));
	const visible = seconds > 0 && dismissed !== deadline;
	React.useEffect(() => {
		if (!visible) return;
		const tick = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(tick);
	}, [visible, deadline]);
	if (!visible) return null;
	return (
		<M3Snackbar
			placement={inCall ? 'inline' : 'floating'}
			role="status"
			message={
				<>
					{t('calls.group.moderatorAbsent')}{' '}
					<span aria-live="off">
						{t('calls.group.endsInSeconds', { seconds })}
					</span>
				</>
			}
			action={
				onReturn
					? {
							label: t('calls.group.resumeCircle'),
							onClick: () => {
								if (Date.now() < deadline) onReturn();
								setDismissed(deadline);
							}
						}
					: undefined
			}
			actionOnOwnLine={!!onReturn}
			closeLabel={t('calls.group.dismissNotice')}
			onClose={() => setDismissed(deadline)}
		/>
	);
}
