import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { useResponsive } from '../../hooks/useResponsive';

interface AiImageOwnRiskDialogProps {
	open: boolean;
	fileName: string;
	onConfirm: () => void;
	onCancel: () => void;
}

/**
 * The confirmation before "download at your own risk" (#2976, amends
 * ADR-019 fail-closed). Only reachable from the uncertain and unreachable
 * states of the AI image check: the file then comes through the virus-only
 * scanner, so the person has to know nobody checked what it shows.
 */
export const AiImageOwnRiskDialog = ({
	open,
	fileName,
	onConfirm,
	onCancel
}: AiImageOwnRiskDialogProps) => {
	const { t: translate } = useTranslation();
	const { untilM } = useResponsive();
	return (
		<M3Dialog
			open={open}
			onClose={onCancel}
			closeLabel={translate('app.close')}
			bottomSheet={untilM}
			title={translate('attachments.aiImageCheck.ownRisk.title')}
			description={translate('attachments.aiImageCheck.ownRisk.text', {
				name: fileName
			})}
			actions={[
				{ label: translate('app.cancel'), onClick: onCancel },
				{
					label: translate('attachments.aiImageCheck.ownRisk.confirm'),
					onClick: onConfirm,
					primary: true
				}
			]}
		/>
	);
};
