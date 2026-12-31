import * as React from 'react';
import { Box, Typography } from '@mui/material';
import MicOffRoundedIcon from '@mui/icons-material/MicOffRounded';
import HeadsetMicOutlinedIcon from '@mui/icons-material/HeadsetMicOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import CallEndRoundedIcon from '@mui/icons-material/CallEndRounded';
import LinkOffRoundedIcon from '@mui/icons-material/LinkOffRounded';
import {
	registrationMd3,
	registrationScreenIntroSx,
	registrationScreenTitleSx
} from '../../registration/registrationDesign/registrationDesign';
import { WaitingRoomError } from '../WaitingRoomError';
import { useCallEntryCopy } from './callEntryCopy';
import { CallEntryBlocker } from './callEntryTypes';

const ICONS: Record<CallEntryBlocker, React.ReactNode> = {
	permissionDenied: <MicOffRoundedIcon />,
	noDevice: <HeadsetMicOutlinedIcon />,
	deviceBusy: <MicOffRoundedIcon />,
	notOpenYet: <EventOutlinedIcon />,
	callEnded: <CallEndRoundedIcon />,
	linkInvalid: <LinkOffRoundedIcon />
};

export const canRetryDeviceCheck = (blocker: CallEntryBlocker) =>
	blocker === 'permissionDenied' ||
	blocker === 'noDevice' ||
	blocker === 'deviceBusy';

/**
 * What stands in the column when the check cannot run. Each case says what
 * happened and what to do next; the action itself is the gate in the bar,
 * so the page keeps the one bar every waiting room has.
 */
export const CallNotice = ({
	blocker,
	compact = false
}: {
	blocker: CallEntryBlocker;
	/** Inside a dialog (#2016): no top space, a sub-heading under its title. */
	compact?: boolean;
}) => {
	const text = useCallEntryCopy().blocker[blocker];
	const instructions = text.steps.length > 0 && (
		<Box
			component="ol"
			sx={{
				'textAlign': 'left',
				'mt': 3,
				'mx': 'auto',
				'maxWidth': 420,
				'pl': 3,
				'color': registrationMd3.onSurface,
				'fontSize': compact ? '0.9375rem' : 15,
				'lineHeight': 1.6,
				'& li + li': { mt: 1 }
			}}
		>
			{text.steps.map((step) => (
				<li key={step}>{step}</li>
			))}
		</Box>
	);
	if (!compact && canRetryDeviceCheck(blocker)) {
		return (
			<Box
				data-testid="call-notice"
				data-blocker={blocker}
				sx={{ display: 'contents' }}
			>
				<WaitingRoomError
					title={text.title}
					body={text.body}
					icon={ICONS[blocker]}
				>
					{instructions}
				</WaitingRoomError>
			</Box>
		);
	}
	return (
		<Box
			data-testid="call-notice"
			data-blocker={blocker}
			role="alert"
			sx={{
				maxWidth: 520,
				mx: 'auto',
				textAlign: 'center',
				pt: compact ? 0 : { xs: 2, lg: 8 }
			}}
		>
			<Box
				aria-hidden
				sx={{
					'mx': 'auto',
					'width': 72,
					'height': 72,
					'borderRadius': '50%',
					'bgcolor': registrationMd3.surfaceContainer,
					'color': registrationMd3.primaryText,
					'display': 'flex',
					'alignItems': 'center',
					'justifyContent': 'center',
					'& svg': { fontSize: 34 }
				}}
			>
				{ICONS[blocker]}
			</Box>
			<Typography
				component={compact ? 'h3' : 'h1'}
				sx={{
					...registrationScreenTitleSx,
					mt: compact ? 2 : 3,
					...(compact && {
						fontSize: '1.125rem',
						lineHeight: 1.333
					})
				}}
			>
				{text.title}
			</Typography>
			<Typography
				sx={{
					...registrationScreenIntroSx,
					mt: 1.5,
					...(compact && {
						fontSize: '1rem',
						lineHeight: 1.5
					})
				}}
			>
				{text.body}
			</Typography>
			{instructions}
		</Box>
	);
};
