import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { M3Checkbox } from '../M3Checkbox';
import { ReactComponent as ArrowForwardIcon } from '../../resources/img/icons/arrow-forward.svg';
import { useResponsive } from '../../hooks/useResponsive';
import type { ForwardTarget } from './forwardRules';
import './messageForward.styles.scss';

export interface ForwardTargetDialogProps {
	open: boolean;
	/** Internal group chats only (`forwardTargetsFrom`). */
	targets: ForwardTarget[] | null;
	/** The chat list could not be read (not the same as "no chats"). */
	loadFailed?: boolean;
	/** Only part of the conversations could be read: say so. */
	truncated?: boolean;
	busy?: boolean;
	onClose: () => void;
	onSubmit: (roomIds: string[]) => void;
}

/**
 * "Weiterleiten an": pick one or more internal group chats (P1 v2.0.21,
 * FE#2926). The house pop-up (`M3Dialog`, Design principles/Pop-up dialogs):
 * the forward arrow as hero icon, one sentence, cancel and forward.
 */
export const ForwardTargetDialog = ({
	open,
	targets,
	loadFailed = false,
	truncated = false,
	busy = false,
	onClose,
	onSubmit
}: ForwardTargetDialogProps) => {
	const { t: translate } = useTranslation();
	const { untilM } = useResponsive();
	// The caller remounts the dialog (`key`) for each forward, so the
	// choice starts empty every time.
	const [chosen, setChosen] = useState<string[]>([]);

	const toggle = (roomId: string, checked: boolean) =>
		setChosen((current) =>
			checked
				? [...current.filter((id) => id !== roomId), roomId]
				: current.filter((id) => id !== roomId)
		);

	return (
		<M3Dialog
			open={open}
			icon={<ArrowForwardIcon aria-hidden />}
			title={translate('message.forwarded.dialogTitle')}
			description={translate('message.forwarded.dialogDescription')}
			closeLabel={translate('app.close')}
			onClose={onClose}
			bottomSheet={untilM}
			data-testid="forward-target-dialog"
			actions={[
				{
					label: translate('message.forwarded.dialogCancel'),
					onClick: onClose,
					disabled: busy
				},
				{
					label: translate('message.forwarded.action'),
					onClick: () => onSubmit(chosen),
					primary: true,
					busy,
					disabled: busy || chosen.length === 0,
					testId: 'forward-target-submit'
				}
			]}
		>
			{targets === null && !loadFailed ? (
				<output className="messageForwardTargets__empty">
					{translate('message.forwarded.loading')}
				</output>
			) : loadFailed || targets?.length === 0 ? (
				<output className="messageForwardTargets__empty">
					{translate(
						loadFailed
							? 'message.forwarded.loadFailed'
							: 'message.forwarded.noTargets'
					)}
				</output>
			) : (
				<ul className="messageForwardTargets">
					{(targets ?? []).map((target) => (
						<li key={target.roomId}>
							<M3Checkbox
								fill
								label={target.name}
								checked={chosen.includes(target.roomId)}
								disabled={busy}
								onChange={(checked) =>
									toggle(target.roomId, checked)
								}
							/>
						</li>
					))}
				</ul>
			)}
			{truncated && !loadFailed && targets !== null && (
				<output className="messageForwardTargets__empty">
					{translate('message.forwarded.listTruncated')}
				</output>
			)}
		</M3Dialog>
	);
};
