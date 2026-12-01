import * as React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { Box, Typography } from '@mui/material';
import CenterFocusStrongRoundedIcon from '@mui/icons-material/CenterFocusStrongRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import HowToRegRoundedIcon from '@mui/icons-material/HowToRegRounded';
import ChatBubbleRoundedIcon from '@mui/icons-material/ChatBubbleRounded';
import CakeRoundedIcon from '@mui/icons-material/CakeRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { SvgIconComponent } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import {
	registrationMd3,
	registrationMotion
} from '../registrationDesign/registrationDesign';

const CANONICAL_STEPS: {
	name: string;
	labelKey: string;
	Icon: SvgIconComponent;
}[] = [
	{
		name: 'topic-selection',
		labelKey: 'registration.md3.stepNames.focus',
		Icon: CenterFocusStrongRoundedIcon
	},
	{
		name: 'zipcode',
		labelKey: 'registration.md3.stepNames.postcode',
		Icon: PlaceRoundedIcon
	},
	{
		name: 'agency-selection',
		labelKey: 'registration.md3.stepNames.agency',
		Icon: ApartmentRoundedIcon
	},
	{
		name: 'age',
		labelKey: 'registration.age.headline',
		Icon: CakeRoundedIcon
	},
	{
		name: 'state',
		labelKey: 'registration.state.headline',
		Icon: PublicRoundedIcon
	},
	{
		name: 'account-data',
		labelKey: 'registration.md3.stepNames.register',
		Icon: HowToRegRoundedIcon
	},
	{
		name: 'request',
		labelKey: 'registration.md3.stepNames.request',
		Icon: ChatBubbleRoundedIcon
	}
];

export const RegistrationStepper = ({
	currentStepName,
	visibleStepNames,
	onStepClick,
	clickableStepNames = []
}: {
	currentStepName: string;
	visibleStepNames?: string[];
	onStepClick?: (stepName: string) => void;
	clickableStepNames?: string[];
}) => {
	const { t } = useTranslation();
	const activeRef = useRef<HTMLDivElement>(null);
	const clickableStepNameSet = useMemo(
		() => new Set(clickableStepNames),
		[clickableStepNames]
	);
	const visibleSteps = useMemo(() => {
		if (!visibleStepNames?.length) {
			return CANONICAL_STEPS;
		}

		const visibleStepNameSet = new Set(visibleStepNames);
		return CANONICAL_STEPS.filter(({ name }) =>
			visibleStepNameSet.has(name)
		);
	}, [visibleStepNames]);
	const currentIndex = useMemo(() => {
		const index = visibleSteps.findIndex(
			({ name }) => name === currentStepName
		);
		return index >= 0 ? index : 0;
	}, [currentStepName, visibleSteps]);

	useEffect(() => {
		activeRef.current?.scrollIntoView({
			behavior: 'smooth',
			inline: 'center',
			block: 'nearest'
		});
	}, [currentIndex]);

	return (
		<Box
			className="registrationStepperSticky"
			sx={{
				'position': 'sticky',
				'top': { xs: '0px', lg: '72px' },
				'zIndex': 68,
				'boxSizing': 'border-box',
				// Fill the registration column (60vw on desktop). Do not use
				// vw + negative margin breakouts — those overflow into the stage.
				'width': '100%',
				'maxWidth': '100%',
				'px': { xs: 2, sm: 3, lg: 4 },
				'pt': { xs: 1, md: 1.5 },
				'backgroundColor': 'rgba(255, 255, 255, 0.96)',
				'backdropFilter': 'blur(8px)',
				'borderBottom': `1px solid ${registrationMd3.outlineVariant}`,
				'pb': { xs: 1.5, md: 2 },
				'mb': { xs: 2, md: 3 },
				'animation': `registrationStepperEnter ${registrationMotion.slow} ${registrationMotion.easeOut} 70ms both`,
				'@keyframes registrationStepperEnter': {
					'0%': {
						opacity: 0,
						transform: 'translateY(-10px)'
					},
					'100%': {
						opacity: 1,
						transform: 'translateY(0)'
					}
				},
				'@media (prefers-reduced-motion: reduce)': {
					animation: 'none'
				}
			}}
		>
			<Typography
				sx={{
					fontSize: 12,
					fontWeight: 700,
					letterSpacing: 1.2,
					textTransform: 'uppercase',
					color: registrationMd3.onSurfaceVariant,
					mb: 1,
					width: '100%',
					maxWidth: '780px',
					mx: 'auto'
				}}
			>
				{t('registration.headline')}
			</Typography>
			<Box
				sx={{
					'display': 'flex',
					'alignItems': 'flex-start',
					// Scroll on every viewport, not only on phones: a flow with all
					// seven steps needs ~976px, more than this 780px row, and with
					// nothing allowed to shrink it spilled out of the column on
					// desktop. The active step is scrolled into view (effect above).
					'overflowX': 'auto',
					'pb': { xs: 0.5, md: 0 },
					'scrollbarWidth': 'none',
					'width': '100%',
					'maxWidth': '780px',
					'mx': 'auto',
					'&::-webkit-scrollbar': { display: 'none' }
				}}
			>
				{visibleSteps.map(({ name, labelKey, Icon }, i) => {
					const done = i < currentIndex;
					const active = i === currentIndex;
					const clickable =
						Boolean(onStepClick) && clickableStepNameSet.has(name);
					const label = t(labelKey);

					return (
						<Box key={name} sx={{ display: 'contents' }}>
							<Box
								ref={active ? activeRef : undefined}
								aria-current={active ? 'step' : undefined}
								aria-label={clickable ? label : undefined}
								onClick={
									clickable
										? () => onStepClick?.(name)
										: undefined
								}
								onKeyDown={
									clickable
										? (event) => {
												if (
													event.key === 'Enter' ||
													event.key === ' '
												) {
													event.preventDefault();
													onStepClick?.(name);
												}
											}
										: undefined
								}
								role={clickable ? 'button' : undefined}
								tabIndex={clickable ? 0 : undefined}
								sx={{
									'display': 'flex',
									'flexDirection': 'column',
									'alignItems': 'center',
									'gap': 0.5,
									'width': { xs: 86, md: 112 },
									'flexShrink': 0,
									'borderRadius': 2,
									'cursor': clickable ? 'pointer' : 'default',
									'outline': 'none',
									'&:focus-visible': {
										boxShadow: `0 0 0 3px ${registrationMd3.focusLayer}`
									},
									'&:hover .registration-stepper-dot':
										clickable
											? {
													transform: active
														? 'scale(1.03)'
														: 'scale(1.06)'
												}
											: undefined
								}}
							>
								<Box
									className="registration-stepper-dot"
									sx={{
										width: { xs: 36, md: 44 },
										height: { xs: 36, md: 44 },
										borderRadius: '50%',
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										bgcolor:
											done || active
												? registrationMd3.primary
												: registrationMd3.surfaceContainerHigh,
										color:
											done || active
												? '#fff'
												: registrationMd3.onSurfaceVariant,
										border:
											done || active
												? 'none'
												: `1.5px solid ${registrationMd3.outlineVariant}`,
										boxShadow: active
											? `0 0 0 5px ${registrationMd3.selectedLayer}`
											: 'none',
										transition:
											'transform 180ms ease, background-color 200ms ease, color 200ms ease, border-color 200ms ease, box-shadow 200ms ease'
									}}
								>
									{done ? (
										<CheckRoundedIcon
											sx={{ fontSize: 22 }}
										/>
									) : (
										<Icon sx={{ fontSize: 22 }} />
									)}
								</Box>
								<Typography
									sx={{
										fontSize: { xs: 11, md: 13 },
										fontWeight: active ? 700 : 600,
										color: active
											? registrationMd3.primaryText
											: registrationMd3.onSurfaceVariant,
										lineHeight: 1.15,
										textAlign: 'center',
										overflowWrap: 'normal',
										wordBreak: 'keep-all',
										hyphens: 'none'
									}}
								>
									{label}
								</Typography>
							</Box>
							{i < visibleSteps.length - 1 && (
								<Box
									aria-hidden
									sx={{
										/* The connector fills the space between two steps, but only
										   up to a stepper's worth of gap. Growing without a cap made
										   its length whatever the steps left over: fine at four or
										   five steps, but a direct agency link drops the postcode and
										   agency steps, and the one connector left between "Choose a
										   topic" and "Register" became a ~550px red bar across the
										   whole column. On desktop the cap is one step's width, above
										   the ~103px four steps produce, so the full postcode flow
										   looks exactly as before. */
										flexGrow: 1,
										flexShrink: 0,
										minWidth: { xs: 18, md: 24 },
										maxWidth: { xs: 48, md: 112 },
										mt: { xs: '17px', md: '21px' },
										mx: 0.5,
										borderTop: done
											? `3px solid ${registrationMd3.primary}`
											: `2.5px dotted ${registrationMd3.outlineVariant}`
									}}
								/>
							)}
						</Box>
					);
				})}
			</Box>
		</Box>
	);
};
