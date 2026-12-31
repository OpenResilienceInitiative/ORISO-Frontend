import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@mui/material';
import { ReactComponent as TrashIcon } from '../../resources/img/icons/trash.svg';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { deletionWindowPhrase } from './deletionWindow';
import type { DeletionWindow } from './useDeletionWindows';

export interface DeleteChatDialogProps {
	open: boolean;
	/** `circle`: the owner deletes a Gesprächskreis (#2730); no undo. */
	kind?: 'chat' | 'circle';
	/**
	 * The configured read window; 0 is immediately. Null is unknown: the text
	 * promises neither a time nor an undo. Undefined is still loading: the
	 * same text, and nothing can be confirmed yet.
	 */
	windowMs: DeletionWindow;
	busy?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}

/**
 * ORISO-Frontend#2974, ADR-049 D1/D3: a registered advice seeker deletes one
 * chat from the chat menu. No password: the chat waits in the archive for
 * the window and the advice seeker can undo it until then. A failure closes
 * the dialog and is reported with the app's error pop-up (#2322). While the
 * request runs the dialog stays, so nobody sends it twice. The owner of a
 * Gesprächskreis is asked in the same dialog (#2730).
 */
export const DeleteChatDialog = ({
	open,
	kind = 'chat',
	windowMs,
	busy = false,
	onConfirm,
	onCancel
}: DeleteChatDialogProps) => {
	const { t: translate } = useTranslation();
	const phone = useMediaQuery('(max-width: 599.95px)');
	if (!open) return null;
	const texts =
		kind === 'circle'
			? 'sessionDeletion.deleteCircle'
			: 'sessionDeletion.deleteChat';
	const loading = windowMs === undefined;
	let description: string;
	if (windowMs === undefined || windowMs === null) {
		description = translate(`${texts}.textUnknown`);
	} else if (windowMs === 0) {
		description = translate(`${texts}.textNow`);
	} else {
		description = translate(`${texts}.text`, {
			window: deletionWindowPhrase(windowMs, translate)
		});
	}
	const cancel = () => {
		if (!busy) onCancel();
	};
	return (
		<M3Dialog
			onClose={cancel}
			closeLabel={translate('app.close')}
			bottomSheet={phone}
			icon={<TrashIcon aria-hidden="true" focusable="false" />}
			title={translate(`${texts}.title`)}
			description={description}
			actions={[
				{
					label: translate('sessionDeletion.deleteChat.cancel'),
					onClick: cancel,
					disabled: busy,
					testId: 'delete-chat-cancel'
				},
				{
					label: translate(`${texts}.confirm`),
					onClick: onConfirm,
					primary: true,
					busy: busy || loading,
					disabled: busy || loading,
					testId: 'delete-chat-confirm'
				}
			]}
			data-testid="delete-chat-dialog"
		/>
	);
};
