import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { M3Checkbox } from '../M3Checkbox';
import { ReactComponent as CaseHandoverIcon } from '../../resources/img/icons/case-handover/case-handover.svg';

interface CaseHandoverAlwaysAskConfirmDialogProps {
	open: boolean;
	/**
	 * `alwaysAsk` (default): the standing preference — every later handover
	 * waits for a yes. `thisRequest`: the switch on one opt-out request —
	 * objects to this handover only and promises nothing about later ones
	 * (Codex on #2708).
	 */
	scope?: 'alwaysAsk' | 'thisRequest';
	/** Keeps the current setting; the switch does not move. */
	onCancel: () => void;
	/**
	 * The advice seeker confirmed. `alwaysAsk` is true only when the
	 * `offerAlwaysAsk` option was ticked.
	 */
	onConfirm: (choice: { alwaysAsk: boolean }) => void;
	/**
	 * `thisRequest` only: offer the standing rule "ask before every access"
	 * as an unticked option (product owner, 2 Dec 2026). Omit it when there
	 * is no rule to save, e.g. it is already on or not loaded.
	 */
	offerAlwaysAsk?: boolean;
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
	...props
}: CaseHandoverAlwaysAskConfirmDialogProps) =>
	/* Mounted only while asking, like `BanUserConfirmDialog`: it can sit
	   inside another dialog (the consent information), and an exit transition
	   left running there would keep the outer dialog hidden from assistive
	   technology. Mounting afresh also starts every question unticked. */
	open ? <OpenAlwaysAskConfirmDialog {...props} /> : null;

const OpenAlwaysAskConfirmDialog = ({
	scope = 'alwaysAsk',
	onCancel,
	onConfirm,
	offerAlwaysAsk = false
}: Omit<CaseHandoverAlwaysAskConfirmDialogProps, 'open'>) => {
	const { t: translate } = useTranslation();
	const [alwaysAsk, setAlwaysAsk] = React.useState(false);
	const showAlwaysAsk = offerAlwaysAsk && scope === 'thisRequest';
	const copy =
		scope === 'thisRequest'
			? 'caseHandover.objectConfirm'
			: 'caseHandover.alwaysAskConfirm';
	return (
		<M3Dialog
			open
			title={translate(`${copy}.title`)}
			// One request: the switch's own copy — objecting does not undo a
			// takeover that already happened (Codex on #2708).
			description={translate(
				scope === 'thisRequest'
					? 'caseHandover.consent.optOut.revocationCopy'
					: `${copy}.description`
			)}
			// House rule: a case-handover popup carries the handover icon on
			// top, the same glyph as the toolbar's handover action.
			icon={<CaseHandoverIcon aria-hidden focusable="false" />}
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
					label: translate(`${copy}.confirm`),
					onClick: () =>
						onConfirm({ alwaysAsk: showAlwaysAsk && alwaysAsk }),
					primary: true,
					testId: 'case-handover-always-ask-confirm'
				}
			]}
			data-testid="case-handover-always-ask-confirm"
		>
			{showAlwaysAsk && (
				<M3Checkbox
					checked={alwaysAsk}
					onChange={setAlwaysAsk}
					label={translate(`${copy}.alwaysAskOption`)}
					dataCy="case-handover-object-always-ask"
				/>
			)}
		</M3Dialog>
	);
};
