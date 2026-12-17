import * as React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import { formatElapsed, useElapsed } from './GroupRunningNow';

export interface GroupRulesIntroProps {
	rules: string[];
	since: Date | null;
	nowMs?: number;
}
/** Groups write their own rules. A numbered dialogue marks the order
 * without inferring the meaning of a rule from its position. */
const RuleMarker = ({ number }: { number: number }) => (
	<Box
		aria-hidden
		sx={{
			position: 'relative',
			display: 'grid',
			placeItems: 'center',
			flexShrink: 0,
			width: { xs: 34, sm: 48 },
			aspectRatio: '1',
			color: 'var(--m3-on-secondary-container)',
			fontSize: { xs: 14, sm: 18 },
			fontWeight: 700
		}}
	>
		<svg
			viewBox="0 0 48 48"
			width="100%"
			style={{
				position: 'absolute',
				inset: 0,
				transform: number % 2 ? 'rotate(-6deg)' : 'rotate(5deg)'
			}}
			focusable="false"
		>
			<path
				fill="var(--m3-primary)"
				opacity=".32"
				d="M18 10h16q13 0 13 13v3q0 7-5 10l1 7-9-5H18Z"
			/>
			<path
				fill="var(--m3-secondary-container)"
				d="M15 4h12q14 0 14 14v4q0 14-14 14h-9L7 43l1-9q-7-4-7-12v-4Q1 4 15 4Z"
			/>
		</svg>
		<Box
			component="span"
			sx={{
				position: 'relative',
				transform: 'translate(-3px, -12%)',
				lineHeight: 1
			}}
		>
			{number}
		</Box>
	</Box>
);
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
				width: '100%',
				maxWidth: 720,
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
					listStyle: 'none',
					m: 0,
					p: 0,
					display: 'grid',
					/* Two columns where a card still holds a sentence, one in
					   a phone or a narrow chat column. */
					gridTemplateColumns:
						'repeat(auto-fit, minmax(min(100%, 268px), 1fr))',
					gap: { xs: 0.75, sm: 1.5 }
				}}
			>
				{rules.map((rule, index) => (
					<Box
						component="li"
						key={`${index}-${rule}`}
						sx={{
							display: 'flex',
							alignItems: 'center',
							gap: { xs: 1.25, sm: 1.75 },
							minHeight: { xs: 48, sm: 92 },
							px: { xs: 1.25, sm: 2 },
							py: { xs: 0.625, sm: 1.75 },
							borderRadius: { xs: '16px', sm: '22px' },
							bgcolor: registrationMd3.surfaceContainerLowest,
							backgroundImage:
								'linear-gradient(110deg, color-mix(in srgb, var(--m3-secondary) 8%, transparent), transparent 68%)',
							border: `1px solid ${registrationMd3.surfaceContainerHigh}`
						}}
					>
						<RuleMarker number={index + 1} />
						<Typography
							sx={{
								fontSize: { xs: 15, sm: 17 },
								lineHeight: 1.35,
								fontWeight: 500,
								color: registrationMd3.onSurface,
								textWrap: 'balance',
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
