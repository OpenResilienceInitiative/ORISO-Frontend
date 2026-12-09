import * as React from 'react';
import { useTranslation } from 'react-i18next';
import VolumeOffIcon from '@mui/icons-material/VolumeOffOutlined';
import { Button, BUTTON_TYPES } from '../../button/Button';
import './knockBlockChip.styles.scss';

export interface KnockBlockChipProps {
	/** When the block ends, as the counsellor's clock shows it ("14:30"). */
	until: string;
	onLift: () => void;
	/** Lifting is on its way. */
	busy?: boolean;
}

/**
 * B14 (Frank, 8 Dec 2026): in the conversation, the counsellor sees that
 * knocking is blocked and until when, and lifts it with one click. Any
 * counsellor of the conversation may lift it (the block is the
 * conversation's, kept by UserService once it can).
 */
export const KnockBlockChip = ({
	until,
	onLift,
	busy = false
}: KnockBlockChipProps) => {
	const { t } = useTranslation();
	return (
		<span className="knockBlockChip" data-testid="knock-block-chip">
			<VolumeOffIcon aria-hidden className="knockBlockChip__icon" />
			<span className="knockBlockChip__text">
				{t('calls.knock.blockChip', { time: until })}
			</span>
			<Button
				item={{
					type: BUTTON_TYPES.TERTIARY,
					label: t('calls.knock.lift')
				}}
				className="knockBlockChip__lift"
				buttonHandle={onLift}
				disabled={busy}
			>
				{t('calls.knock.lift')}
			</Button>
		</span>
	);
};
