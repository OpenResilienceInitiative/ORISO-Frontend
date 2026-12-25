import * as React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import { formatElapsed, useElapsed } from './GroupRunningNow';

export interface GroupRulesIntroProps {
	rules: string[];
	/** The planned start; once it has passed the kicker says how long the group runs. */
	since: Date | null;
	nowMs?: number;
}

/* Keep short phone cards. A single list gives free-form rules the full
 * line width on larger screens, without gaps beside a longer neighbour. */
const shortDesktop = '@media (min-width: 1200px) and (max-height: 780px)';
export const GroupRulesIntro = ({
	rules,
	since,
	nowMs
}: GroupRulesIntroProps) => {
	const { t } = useTranslation();
	const elapsed = useElapsed(since, nowMs);

	return (
		<Box
			data-cy="group-rules-intro"
			sx={{
				display: 'flex',
				flexDirection: 'column',
				gap: { xs: 1.75, sm: 2.5 },
				[shortDesktop]: { gap: 1.25 },
				width: '100%',
				maxWidth: 600,
				mx: 'auto'
			}}
		>
			<Box sx={{ textAlign: { xs: 'left', sm: 'center' } }}>
				{elapsed !== null && elapsed >= 0 && (
					<Typography
						sx={{
							fontSize: 11,
							fontWeight: 600,
							letterSpacing: '1.4px',
							textTransform: 'uppercase',
							color: registrationMd3.onSurfaceVariant,
							fontVariantNumeric: 'tabular-nums'
						}}
					>
						{t('groupChat.entry.running.since', 'Läuft seit')}{' '}
						{formatElapsed(elapsed)}
					</Typography>
				)}
				<Typography
					component="h1"
					sx={{
						mt: 0.5,
						fontSize: { xs: 24, sm: 28 },
						lineHeight: 1.2,
						fontWeight: 700,
						color: registrationMd3.onSurface
					}}
				>
					{t(
						'groupChat.entry.rules.headline',
						'So gehen wir miteinander um'
					)}
				</Typography>
				<Typography
					sx={{
						mt: 0.75,
						fontSize: { xs: 15, sm: 16 },
						color: registrationMd3.onSurfaceVariant
					}}
				>
					{t(
						'groupChat.entry.rules.subline',
						'Einmal kurz lesen – dann sind Sie dabei.'
					)}
				</Typography>
			</Box>
			<Box
				component="ol"
				aria-label={t(
					'groupChat.join.waitingArea.rulesLabel',
					'Chat rules'
				)}
				sx={{
					'listStyle': 'none',
					'm': 0,
					'py': 0,
					'display': 'flex',
					'flexDirection': 'column',
					'gap': { xs: 1, sm: 0 },
					'borderRadius': { sm: '22px' },
					'border': {
						sm: `1px solid ${registrationMd3.surfaceContainerHigh}`
					},
					'bgcolor': { sm: registrationMd3.surfaceContainerLowest },
					'px': { xs: 0, sm: 3 },
					'& > li + li': {
						borderTop: {
							sm: `1px solid ${registrationMd3.surfaceContainerHigh}`
						}
					}
				}}
			>
				{rules.map((rule, index) => (
					<Box
						component="li"
						key={`${index}-${rule}`}
						sx={{
							display: 'flex',
							alignItems: 'center',
							gap: 1.5,
							minHeight: { xs: 52, sm: 62 },
							px: { xs: 2, sm: 0 },
							py: { xs: 1, sm: 1.75 },
							[shortDesktop]: { minHeight: 44, py: 0.625 },
							borderRadius: { xs: '16px', sm: 0 },
							bgcolor: registrationMd3.surfaceContainerLowest,
							border: {
								xs: `1px solid ${registrationMd3.surfaceContainerHigh}`,
								sm: 0
							}
						}}
					>
						<Box
							aria-hidden
							sx={{
								width: { xs: 28, sm: 32 },
								height: { xs: 28, sm: 32 },
								flexShrink: 0,
								borderRadius: '50%',
								bgcolor: {
									xs: registrationMd3.surfaceContainerHigh,
									sm: 'var(--m3-secondary-container)'
								},
								color: {
									xs: registrationMd3.onSurfaceVariant,
									sm: 'var(--m3-on-secondary-container)'
								},
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								fontSize: 13,
								fontWeight: 700
							}}
						>
							{index + 1}
						</Box>
						<Typography
							sx={{
								fontSize: { xs: 15, sm: 16 },
								color: registrationMd3.onSurface,
								overflowWrap: 'anywhere'
							}}
						>
							{rule}
						</Typography>
					</Box>
				))}
			</Box>
		</Box>
	);
};
