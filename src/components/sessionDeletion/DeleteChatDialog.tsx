import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Typography, useMediaQuery } from '@mui/material';
import { ReactComponent as TrashIcon } from '../../resources/img/icons/trash.svg';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { deletionWindowPhrase } from './deletionWindow';

export interface DeleteChatDialogProps {
	open: boolean;
	/** The configured read window; null names no number. */
	windowMs: number | null;
	busy?: boolean;
	failed?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}

/**
 * ORISO-Frontend#2974, ADR-049 D1/D3: a registered advice seeker deletes one
 * chat from the chat menu. No password: the chat waits in the archive for
 * the window and the advice seeker can undo it until then.
 */
export const DeleteChatDialog = ({
	open,
	windowMs,
	busy = false,
	failed = false,
	onConfirm,
	onCancel
}: DeleteChatDialogProps) => {
	const { t: translate } = useTranslation();
	const phone = useMediaQuery('(max-width: 599.95px)');
	if (!open) return null;
	const period =
		windowMs === null
			? translate('sessionDeletion.unknownWindow')
			: deletionWindowPhrase(windowMs, translate);
	return (
		<M3Dialog
			onClose={onCancel}
			closeLabel={translate('app.close')}
			bottomSheet={phone}
			severity="error"
			icon={<TrashIcon aria-hidden="true" focusable="false" />}
			title={translate('sessionDeletion.deleteChat.title')}
			description={translate('sessionDeletion.deleteChat.text', {
				window: period
			})}
			actions={[
				{
					label: translate('sessionDeletion.deleteChat.cancel'),
					onClick: onCancel,
					testId: 'delete-chat-cancel'
				},
				{
					label: translate('sessionDeletion.deleteChat.confirm'),
					onClick: onConfirm,
					primary: true,
					busy,
					disabled: busy,
					testId: 'delete-chat-confirm'
				}
			]}
			data-testid="delete-chat-dialog"
		>
			{failed && (
				<Typography role="alert" color="error" variant="body2">
					{translate('sessionDeletion.deleteChat.failed')}
				</Typography>
			)}
		</M3Dialog>
	);
};
