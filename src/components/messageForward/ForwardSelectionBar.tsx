import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { SplitButton } from '../splitButton/SplitButton';
import { CrossMarkIcon } from '../../resources/img/icons';
import { ReactComponent as ArrowForwardIcon } from '../../resources/img/icons/arrow-forward.svg';
import './messageForward.styles.scss';

export interface ForwardSelectionBarProps {
	count: number;
	onForward: () => void;
	onCancel: () => void;
}

/**
 * The bar while messages are picked for forwarding (P1 v2.0.21, FE#2926),
 * like WhatsApp's: end the selection, how many are ticked, forward.
 * It sits above the composer; the composer stays mounted so an unsent draft
 * is never lost while picking.
 */
export const ForwardSelectionBar = ({
	count,
	onForward,
	onCancel
}: ForwardSelectionBarProps) => {
	const { t: translate } = useTranslation();
	return (
		<div
			className="messageForwardBar"
			role="toolbar"
			aria-label={translate('message.forwarded.action')}
			data-testid="forward-selection-bar"
		>
			<button
				type="button"
				className="messageForwardBar__cancel"
				onClick={onCancel}
				aria-label={translate('message.forwarded.cancelSelection')}
				title={translate('message.forwarded.cancelSelection')}
			>
				<CrossMarkIcon aria-hidden />
			</button>
			<span className="messageForwardBar__count" aria-live="polite">
				{translate('message.forwarded.selected', { count })}
			</span>
			<SplitButton
				variant="primary"
				size="compact"
				icon={<ArrowForwardIcon aria-hidden />}
				label={translate('message.forwarded.action')}
				disabled={count === 0}
				onClick={onForward}
				mainDataCy="forward-selection-submit"
			/>
		</div>
	);
};
