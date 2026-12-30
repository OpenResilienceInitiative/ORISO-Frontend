import * as React from 'react';
import { Box, Typography } from '@mui/material';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import {
	registrationMd3 as color,
	registrationScreenIntroSx,
	registrationScreenTitleSx
} from '../registration/registrationDesign/registrationDesign';

/** Decorative only. Keep the symbol on the exact tenant fill so onPrimary
 * stays readable even when the tenant chooses a pastel primary. */
const ConversationIllustration = ({ icon }: { icon: React.ReactNode }) => {
	const id = React.useId();
	const bubble =
		'M34 0H107Q141 0 141 34V71Q141 105 107 105H63L35 126Q25 133 25 120V104Q0 101 0 71V34Q0 0 34 0Z';
	return (
		<Box
			aria-hidden
			sx={{
				'mx': 'auto',
				'width': 'min(100%, 38vh, 312px)',
				'position': 'relative',
				'mb': 2,
				'@media (max-height: 640px)': { width: 'min(100%, 25vh)' }
			}}
		>
			<svg
				viewBox="0 0 320 226"
				style={{ display: 'block', width: '100%' }}
				focusable="false"
			>
				<defs>
					<linearGradient id={id} x2="0" y2="1">
						<stop
							stopColor={color.surfaceContainerLowest}
							stopOpacity=".24"
						/>
						<stop
							offset=".36"
							stopColor={color.surface}
							stopOpacity="0"
						/>
						<stop
							offset=".72"
							stopColor="var(--m3-shadow)"
							stopOpacity="0"
						/>
						<stop
							offset="1"
							stopColor="var(--m3-shadow)"
							stopOpacity=".16"
						/>
					</linearGradient>
				</defs>
				<ellipse
					cx="160"
					cy="206"
					rx="91"
					ry="6"
					fill="var(--m3-shadow)"
					opacity=".12"
				/>
				<circle
					cx="158"
					cy="102"
					r="96"
					fill={color.primaryText}
					opacity=".065"
				/>
				<g transform="translate(277 74) rotate(9) scale(-.91 .91)">
					<path
						d={bubble}
						transform="translate(0 6)"
						fill={color.secondary}
						opacity=".34"
					/>
					<path
						d={bubble}
						fill={color.surfaceContainerHigh}
						stroke={color.outline}
						strokeOpacity=".22"
					/>
					<path d={bubble} fill={`url(#${id})`} />
					{[30, 50, 70].map((x) => (
						<circle
							key={x}
							cx={x}
							cy="54"
							r="6"
							fill={color.secondary}
						/>
					))}
				</g>
				<g transform="translate(39 46) rotate(-9)">
					<path
						d={bubble}
						transform="translate(0 7)"
						fill={`color-mix(in srgb, ${color.primary} 78%, var(--m3-shadow))`}
					/>
					<path d={bubble} fill={color.primary} />
					<path d={bubble} fill={`url(#${id})`} />
					<path
						d="M9 33Q10 9 34 9H75"
						fill="none"
						stroke={color.onPrimary}
						strokeWidth="3"
						strokeLinecap="round"
						opacity=".32"
					/>
				</g>
				<path
					d="M208 14Q210 29 224 31Q210 33 208 48Q206 33 192 31Q206 29 208 14M34 151Q36 161 46 163Q36 165 34 175Q32 165 22 163Q32 161 34 151"
					fill={color.primaryText}
				/>
				<circle cx="248" cy="50" r="5" fill={color.secondary} />
				<circle cx="287" cy="174" r="4" fill={color.primaryText} />
			</svg>
			<Box
				sx={{
					'position': 'absolute',
					'left': '36.7%',
					'top': '38.5%',
					'transform': 'translate(-50%, -50%) rotate(-9deg)',
					'width': '21%',
					// Mirror the SVG bubble beneath the icon for contrast measurement.
					'backgroundColor': color.primary,
					'borderRadius': '50%',
					'color': color.onPrimary,
					'& svg': { display: 'block', width: '100%', height: 'auto' }
				}}
			>
				{icon}
			</Box>
		</Box>
	);
};

export const WaitingRoomError = ({
	title,
	body,
	icon = <ReplayRoundedIcon />,
	children
}: {
	title: string;
	body: string;
	icon?: React.ReactNode;
	children?: React.ReactNode;
}) => (
	<Box
		role="alert"
		sx={{
			width: '100%',
			maxWidth: 520,
			m: 'auto',
			textAlign: 'center',
			py: 2
		}}
	>
		<ConversationIllustration icon={icon} />
		<Typography
			component="h1"
			sx={{ ...registrationScreenTitleSx, textWrap: 'balance' }}
		>
			{title}
		</Typography>
		<Typography
			sx={{ ...registrationScreenIntroSx, mt: 1.5, textWrap: 'balance' }}
		>
			{body}
		</Typography>
		{children}
	</Box>
);
