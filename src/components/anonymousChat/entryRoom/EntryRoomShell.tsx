import * as React from 'react';
import { Box, Typography } from '@mui/material';
import { WaitingRoomFrame } from '../../waitingRoom/WaitingRoomFrame';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';

export interface EntryRoomShellProps {
	/** Line 1 of the heading — what this link is (already translated). */
	kicker: string;
	/** Line 2 — what is happening right now, or who has taken the conversation. */
	statusLine?: string;
	showLoginLink?: boolean;
	/**
	 * The department the person registered for — the legal links open its
	 * documents. Left out before anyone signs up: then the platform's apply.
	 */
	department?: { agencyId: number; topicId: number } | null;
	children: React.ReactNode;
}

/**
 * The entry room's frame: the stage on the left, one white column on the
 * right, the heading in the stage header on a desktop and at the top of the
 * column on a phone. Every way into a conversation — live chat, self-help
 * group, appointment — passes through this frame (Frank, 2026-09-05: "unser
 * Entry Room, den wir ja so eigentlich als Standardmodul haben").
 *
 * Height: the column is the viewport minus the stage header (96 / 64) and
 * the stage's 32 px below, so content can centre itself; `pb` keeps the
 * fixed `RegistrationFooter` bar clear.
 */
export const EntryRoomShell = ({
	kicker,
	statusLine,
	showLoginLink = false,
	department,
	children
}: EntryRoomShellProps) => {
	const heading = (
		<Box sx={{ textAlign: { xs: 'center', lg: 'left' } }}>
			<Typography
				sx={{
					/* Tablet: the heading stands alone at the top with room
					   to spare, so it is larger (Frank, 2026-12-08). Desktop
					   puts it in the stage header, at the small size. */
					fontSize: { xs: 11, sm: 13, lg: 11 },
					fontWeight: 600,
					letterSpacing: '.12em',
					textTransform: 'uppercase',
					color: registrationMd3.onSurfaceVariant
				}}
			>
				{kicker}
			</Typography>
			{/* The line changes while the person waits — "eine Beraterin hat
			    angenommen", "gerade geschlossen". Without a live region a
			    screen reader never learns about it. */}
			{statusLine && (
				<Typography
					role="status"
					aria-live="polite"
					sx={{
						fontSize: { xs: 14, sm: 22, lg: 14 },
						lineHeight: { sm: 1.3, lg: 'normal' },
						mt: { sm: 0.5, lg: 0 },
						fontWeight: 600,
						color: registrationMd3.onSurface
					}}
				>
					{statusLine}
				</Typography>
			)}
		</Box>
	);
	return (
		<WaitingRoomFrame
			legalDepartment={department}
			showLoginLink={showLoginLink}
			headerStart={heading}
		>
			<Box
				data-cy="entry-room"
				sx={{
					'width': '100%',
					'minWidth': 0,
					/* The room fills the window under the 72 px desktop header
					   to its bottom edge, so the space above the fixed bar is
					   the cards' (Frank, 2026-11-20). It used to subtract 128 px
					   and left 56 px of white above the button. */
					'minHeight': {
						// Phone, tablet and zoomed desktop: the mobile header
						// leaves the room 60 px down (measured at 360, 390 and
						// 960 px wide); 96 px left 36 px of white above the bar.
						xs: 'calc(100vh - 60px)',
						lg: 'calc(100vh - 72px)'
					},
					/* The visible height, not the one behind Safari's bars:
					   with `vh` the room was taller than the screen by the
					   toolbars, and what fits the free height sat behind the
					   fixed bar. */
					'@supports (height: 100dvh)': {
						minHeight: {
							xs: 'calc(100dvh - 60px)',
							lg: 'calc(100dvh - 72px)'
						}
					},
					'display': 'flex',
					'flexDirection': 'column',
					/* A view slides in from beyond the column's edge; clip, so
					   the page never gains a scrollbar for it. `hidden` first for
					   browsers without `clip` (IE 11 is still in browserslist);
					   `clip` where supported, because unlike `hidden` it does not
					   turn the column into a scroll container. */
					'overflowX': 'hidden',
					'@supports (overflow-x: clip)': { overflowX: 'clip' },
					'px': { xs: 2.5, sm: 5 },
					/* Phones: less air above the kicker and under the status
					   line, so more of the room fits (Frank, 2026-12-07). */
					'pt': { xs: 1.5, sm: 4 },
					/* RegistrationFooter reserves its measured height, including
					   the consent panel, rather than a fixed guessed clearance. */
					'pb': 2,
					/* While the breathing companion runs on a phone, the game
					   takes this heading's height: the bar already says where
					   the person is (Frank, 2026-12-04: the game was "saumäßig
					   klein auf dem Telefon"). The room's own status line
					   stays and keeps announcing the queue. */
					/* Visually only: its status line stays a live region for
					   screen readers (same breakpoint as the theme's `sm`). */
					'@media (max-width: 519.95px)': {
						'&:has([data-cy="breathing-companion"]) > [data-cy="entry-room-phone-heading"]':
							{
								position: 'absolute',
								width: '1px',
								height: '1px',
								margin: '-1px',
								padding: 0,
								overflow: 'hidden',
								clip: 'rect(0 0 0 0)',
								whiteSpace: 'nowrap',
								border: 0
							}
					}
				}}
			>
				<Box
					data-cy="entry-room-phone-heading"
					sx={{
						display: { xs: 'block', lg: 'none' },
						mb: { xs: 1.5, sm: 3 }
					}}
				>
					{heading}
				</Box>
				{children}
			</Box>
		</WaitingRoomFrame>
	);
};
