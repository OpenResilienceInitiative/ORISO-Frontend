import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Typography } from '@mui/material';
import VolumeOffIcon from '@mui/icons-material/VolumeOffOutlined';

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
		<Box
			data-testid="knock-block-chip"
			sx={{
				display: 'inline-flex',
				alignItems: 'center',
				flexWrap: 'wrap',
				gap: 0.5,
				pl: 1.5,
				pr: 0.5,
				borderRadius: '999px',
				border: '1px solid var(--m3-outline-variant, #c4c7c7)',
				backgroundColor: 'var(--m3-surface-container, #f3edec)',
				color: 'var(--m3-on-surface-variant, #444748)'
			}}
		>
			<VolumeOffIcon aria-hidden fontSize="small" />
			<Typography
				component="span"
				sx={{ fontSize: 14, lineHeight: '20px' }}
			>
				{t('calls.knock.blockChip', { time: until })}
			</Typography>
			<Button
				variant="text"
				size="small"
				onClick={onLift}
				disabled={busy}
				sx={{
					textTransform: 'none',
					color: 'var(--m3-primary, #a5000a)',
					fontWeight: 500,
					borderRadius: '999px'
				}}
			>
				{t('calls.knock.lift')}
			</Button>
		</Box>
	);
};
