import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';

interface CaseHandoverAlwaysAskConfirmDialogProps {
	open: boolean;
	/** Keeps the current setting; the switch does not move. */
	onCancel: () => void;
	/** The advice seeker really wants to decide every handover themselves. */
	onConfirm: () => void;
}

/**
 * Product owner, 2 Dec 2026: before an advice seeker leaves the opt-out
 * ("the counselling simply continues") for "ask me every time", say what that
 * costs — every handover waits for their own yes, which can delay the
 * counselling when the counsellor is absent. Used by the per-request switch
 * and the standing preference, so both ask the same question. The house
 * `M3Dialog` owns focus: it moves into the dialog and returns to the switch.
 */
export const CaseHandoverAlwaysAskConfirmDialog = ({
	open,
	onCancel,
	onConfirm
}: CaseHandoverAlwaysAskConfirmDialogProps) => {
	const { t: translate } = useTranslation();
	/* Mounted only while asking, like `BanUserConfirmDialog`: it can sit
	   inside another dialog (the consent information), and an exit transition
	   left running there would keep the outer dialog hidden from assistive
	   technology. */
	if (!open) return null;
	return (
		<M3Dialog
			open
			title={translate('caseHandover.alwaysAskConfirm.title')}
			description={translate('caseHandover.alwaysAskConfirm.description')}
			width={420}
			closeLabel={translate('app.close')}
			onClose={onCancel}
			actions={[
				{
					label: translate('app.cancel'),
					onClick: onCancel,
					testId: 'case-handover-always-ask-cancel'
				},
				{
					label: translate('caseHandover.alwaysAskConfirm.confirm'),
					onClick: onConfirm,
					primary: true,
					testId: 'case-handover-always-ask-confirm'
				}
			]}
			data-testid="case-handover-always-ask-confirm"
		/>
	);
};
