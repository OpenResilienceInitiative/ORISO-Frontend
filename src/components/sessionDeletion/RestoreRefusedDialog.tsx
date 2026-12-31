import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@mui/material';
import { ReactComponent as ArchiveIcon } from '../../resources/img/icons/inbox.svg';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { RestoreRefusal } from './restoreRefusal';

/**
 * ORISO-Frontend#2974, ADR-049 D3: the server refused "Wiederherstellen"
 * (409). Either the advice seeker deleted the chat and only they can undo
 * it, or their account is gone and the history can only be read.
 */
export const RestoreRefusedDialog = ({
	reason,
	onClose
}: {
	/** Null keeps the dialog closed. */
	reason: RestoreRefusal | null;
	onClose: () => void;
}) => {
	const { t: translate } = useTranslation();
	const phone = useMediaQuery('(max-width: 599.95px)');
	if (reason === null) return null;
	return (
		<M3Dialog
			onClose={onClose}
			closeLabel={translate('app.close')}
			bottomSheet={phone}
			icon={<ArchiveIcon aria-hidden="true" focusable="false" />}
			title={translate('sessionDeletion.restoreRefused.title')}
			description={
				reason === 'ACCOUNT_DELETED'
					? translate('sessionDeletion.restoreRefused.accountDeleted')
					: translate(
							'sessionDeletion.restoreRefused.deletionPending'
						)
			}
			actions={[
				{
					label: translate('sessionDeletion.restoreRefused.ok'),
					onClick: onClose,
					primary: true,
					testId: 'restore-refused-ok'
				}
			]}
			data-testid="restore-refused-dialog"
		/>
	);
};
