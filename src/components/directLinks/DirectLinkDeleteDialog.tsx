import * as React from 'react';
import { useTranslation } from 'react-i18next';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import type { DirectLink } from '../conversationCreate/directLink/directLink';

export interface DirectLinkDeleteDialogProps {
	/** The link to delete; nothing is shown without one. */
	link: DirectLink | null;
	/** The delete request is running: both buttons wait. */
	busy?: boolean;
	/** The last delete request failed; the link is still there. */
	failed?: boolean;
	onCancel: () => void;
	onConfirm: () => void;
}

/**
 * #2597 *3 (Frank, 2026-11-30): "Termine muss man auch löschen können."
 * Asks before a direct link is deleted (UserService `deleteDirectLink`);
 * conversations started through it stay.
 */
export const DirectLinkDeleteDialog = ({
	link,
	busy = false,
	failed = false,
	onCancel,
	onConfirm
}: DirectLinkDeleteDialogProps) => {
	const { t } = useTranslation();
	if (!link) return null;
	return (
		<M3Dialog
			open
			data-testid="direct-link-delete-dialog"
			icon={<DeleteOutlineIcon />}
			title={t('directLink.delete.title')}
			description={t('directLink.delete.text', { name: link.name })}
			severity="error"
			fullScreen={false}
			onClose={() => {
				if (!busy) onCancel();
			}}
			closeLabel={t('app.close')}
			actions={[
				{
					label: t('directLink.delete.cancel'),
					disabled: busy,
					onClick: onCancel
				},
				{
					label: t('directLink.delete.confirm'),
					primary: true,
					busy,
					disabled: busy,
					onClick: onConfirm,
					testId: 'direct-link-delete-confirm'
				}
			]}
		>
			{failed && (
				<p role="alert" className="directLinkCopyError">
					{t('directLink.delete.failed')}
				</p>
			)}
		</M3Dialog>
	);
};
