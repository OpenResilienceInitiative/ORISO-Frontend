import * as React from 'react';
import { Box, Typography } from '@mui/material';
import { WaitingRoomBar } from './WaitingRoomBar';
import {
	registrationMd3,
	registrationMotion
} from '../registration/registrationDesign/registrationDesign';

export interface WaitingRoomTemplateProps {
	headline: string;
	/** What is happening right now; announced to screen readers. */
	status: React.ReactNode;
	/** Before the status, e.g. the live chat's queue dots. */
	statusLeading?: React.ReactNode;
	/** Bold and in the primary colour: something changed for the person. */
	statusEmphasis?: boolean;
	/**
	 * The middle: the card carousel, or another waiting component such as the
	 * self-help group's countdown clock.
	 */
	children: React.ReactNode;
	/**
	 * `false` renders the middle as it is, without the column that lets the
	 * cards bleed to the phone's edges (the breathing companion brings its own).
	 */
	contentBox?: boolean;
	/**
	 * A smaller headline on a phone, so the middle gets the height: the
	 * breathing companion, which needs every pixel there (Frank,
	 * 2026-12-04: "saumäßig klein auf dem Telefon").
	 */
	compactHeader?: boolean;
	/**
	 * One offer between the status line and the middle, where the cards can
	 * never push it behind the bar: the live chat's breathing companion
	 * (Frank, 2026-12-04: the cards hid its entry on a phone).
	 */
	lead?: React.ReactNode;
	/** Quiet row under the middle: a written alternative. */
	aside?: React.ReactNode;
	/** The bar's content: the gate button. */
	gate: React.ReactNode;
	/**
	 * The consent that slides in with the bar (`WaitingRoomConsentPanel`).
	 * The bar is mounted anew when it appears, so the slide plays.
	 */
	consent?: React.ReactNode;
}

/**
 * The one layout of every waiting room, taken from the live-chat room
 * (Frank, 2026-10-16: "Das ist der Pixel Perfect … Master-Template"):
 * headline, status line, the middle, a quiet row under it, and the shared bar
 * with the gate, into which the consent slides once it is the person's turn.
 *
 * It sits inside `WaitingRoomFrame` (usually via `EntryRoomShell`). What
 * stands in the middle is the room's own business: cards or a clock.
 */
export const WaitingRoomTemplate = ({
	headline,
	status,
	statusLeading,
	statusEmphasis = false,
	children,
	contentBox = true,
	compactHeader = false,
	lead,
	aside,
	gate,
	consent
}: WaitingRoomTemplateProps) => (
	<>
		<Box
			data-cy="waiting-room-template"
			sx={{ mb: compactHeader ? { xs: 1.5, sm: 3 } : 3 }}
		>
			{/* Mounted anew when the words change, so a new headline
			    ("Fast geschafft." → "Geschafft.") fades in instead of
			    jumping. */}
			<Typography
				key={headline}
				component="h1"
				sx={{
					'fontSize': { xs: compactHeader ? 22 : 30, sm: 34 },
					'lineHeight': {
						xs: compactHeader ? '28px' : '36px',
						sm: '41px'
					},
					'fontWeight': 700,
					'color': registrationMd3.onSurface,
					'animation': `waitingRoomHeadline ${registrationMotion.standard} ${registrationMotion.easeOut} both`,
					'@keyframes waitingRoomHeadline': {
						from: { opacity: 0, transform: 'translateY(-6px)' },
						to: { opacity: 1, transform: 'none' }
					},
					'@media (prefers-reduced-motion: reduce)': {
						animation: 'none'
					}
				}}
			>
				{headline}
			</Typography>
			<Box sx={{ display: 'flex', alignItems: 'center', mt: 1 }}>
				{statusLeading}
				<Typography
					role="status"
					aria-live="polite"
					sx={{
						fontSize: 16,
						fontWeight: statusEmphasis ? 700 : 400,
						color: statusEmphasis
							? registrationMd3.primaryText
							: registrationMd3.onSurfaceVariant
					}}
				>
					{status}
				</Typography>
			</Box>
		</Box>

		{lead && (
			<Box sx={{ display: 'flex', mb: { xs: 2, sm: 3 } }}>{lead}</Box>
		)}

		{contentBox ? (
			<Box
				sx={{
					flex: 1,
					minHeight: 0,
					display: 'flex',
					flexDirection: 'column',
					mx: { xs: -2.5, sm: 0 }
				}}
			>
				{children}
			</Box>
		) : (
			children
		)}

		{aside && (
			<Box
				sx={{
					mt: 1.5,
					mb: -1,
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'space-between',
					gap: 2,
					flexWrap: 'wrap'
				}}
			>
				{aside}
			</Box>
		)}

		<WaitingRoomBar consent={consent}>{gate}</WaitingRoomBar>
	</>
);
