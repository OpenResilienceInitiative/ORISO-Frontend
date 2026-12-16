import * as React from 'react';
import { Box, ButtonBase, CircularProgress, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';

import MicRoundedIcon from '@mui/icons-material/MicRounded';
import CheckBoxOutlineBlankRoundedIcon from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import { useTranslation } from 'react-i18next';
import { warmClosingDestination, warmWhenIdle } from '../appChunks';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import { ClosingFocal } from '../../transition/closing/closingFocal';
import { ClosingSwapResult } from '../../transition/closing/playClosingAnimation';
import { useClosingAnimation } from '../../transition/closing/useClosingAnimation';
import {
	GATE_IS_OPEN,
	GATE_STATUS_KEY,
	HandoverGateState
} from './handoverGate';

export interface HandoverGateButtonProps {
	state: HandoverGateState;
	/**
	 * What entering does. With `closing`, it runs once the screen is covered,
	 * and a promise it returns keeps the screen covered until it settles (the
	 * live-chat room saves its consent, then replaces the whole page). `false`,
	 * or a promise of it, says the entry was refused or failed and the person
	 * stays, so the room is given back without waiting for a destination.
	 */
	onEnter?: (event: React.MouseEvent<HTMLButtonElement>) => ClosingSwapResult;
	/** Registration completion stays owned by its containing form. */
	type?: 'button' | 'submit';
	disabled?: boolean;
	/**
	 * A press on the closed gate, by pointer or keyboard: the room points at
	 * what is still missing. With it the closed gate stays focusable
	 * (`aria-disabled`), so a keyboard user gets the same hint as a click
	 * (PR #2842 review). Without it the closed gate is shut as before.
	 */
	onClosedPress?: () => void;
	/** Reveal the next action in the gate itself, without adding a popover. */
	promptFor?: 'microphone' | 'consent' | 'username';
	title?: string;
	testId?: string;
	/** Preserve the completion consumer's existing E2E target. */
	testingAttribute?: string;
	/** Already translated. Default: the registration's "Anfrage schreiben". */
	label?: string;
	/** Already translated status line. Default: the state's own line. */
	status?: string;
	/** Percentage derived from completed milestones only. */
	progress?: number;
	/** Ordered checks reported by the caller. Never infer completion from elapsed time. */
	checks?: readonly {
		label: string;
		complete: boolean;
		icon?: React.ReactNode;
	}[];
	/**
	 * A slow sweep across the whole bar instead of a fill that creeps to the
	 * right. Waiting for a free counsellor has no measurable progress — a bar
	 * that fills promises one (Frank, 2026-09-08: „irgendein Lebenszeichen
	 * von Warten"). The queue position is said in words beside it.
	 */
	indeterminate?: boolean;
	/**
	 * A light that runs around the button's edge: somebody else has to act
	 * now, and the person sees that the wait is alive (Frank, 2026-11-25, the
	 * guest waiting to be let into a call). Stands still under reduced motion.
	 */
	glow?: boolean;
	/** Replaces the arrow — a turning clock while the queue moves. */
	icon?: React.ReactNode;
	/**
	 * Where the person arrives after this button: the room declares it and the
	 * platform's closing animation plays on the way (ORISO-Frontend#1737). The
	 * button is `entering` from the press on, `onEnter` runs once the screen is
	 * covered, and the animation ends on this focal point. Omit it for buttons
	 * that do not leave the room, such as the registration form's submit.
	 */
	closing?: ClosingFocal;
	/**
	 * Asked before anything starts; `false` keeps the person where they are, no
	 * animation, no `onEnter`. The live-chat room refuses here when consent is
	 * missing, so the curtain never closes on a screen that then says "no".
	 * Asked again, as the room is by then, when the screen is covered.
	 */
	beforeEnter?: () => boolean;
	/**
	 * The button element, for a second way to press it: the live-chat dialog's
	 * "start chat" goes through the same gate, consent and closing animation
	 * included.
	 */
	buttonRef?: React.Ref<HTMLButtonElement>;
}

/** A breathing dial, not a countdown. No indication of remaining time. */
const waitingDial = (
	<Box
		component="span"
		sx={{
			'position': 'relative',
			'display': 'grid',
			'placeItems': 'center',
			'width': 36,
			'height': 36,
			'color': registrationMd3.primaryText,
			'& svg, & svg *': { fill: 'none' },
			'&::before': {
				content: '""',
				position: 'absolute',
				inset: 0,
				borderRadius: '50%',
				backgroundColor: 'currentColor',
				opacity: 0.1
			},
			'@media (prefers-reduced-motion: no-preference)': {
				'&::before': {
					animation: 'gateBreath 3.8s ease-in-out infinite'
				},
				'& .gateHand': {
					transformOrigin: '12px 12px',
					animation: 'gateTick 12s steps(12) infinite'
				}
			},
			'@keyframes gateBreath': {
				'0%,100%': { transform: 'scale(.84)', opacity: 0.08 },
				'50%': { transform: 'scale(1.16)', opacity: 0.19 }
			},
			'@keyframes gateTick': { to: { transform: 'rotate(360deg)' } }
		}}
	>
		<svg
			width="26"
			height="26"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
		>
			<circle cx="12" cy="12" r="9.5" />
			<path d="M12 12l3 2" />
			<path className="gateHand" d="M12 12V6" />
		</svg>
	</Box>
);
const spinner = (
	<CircularProgress
		color="inherit"
		size={24}
		sx={{
			'@media (prefers-reduced-motion: reduce)': {
				'animation': 'none',
				'& circle': { animation: 'none', strokeDasharray: '80 200' }
			}
		}}
	/>
);
const speechCue = (
	<Box
		component="span"
		sx={{
			'display': 'grid',
			'placeItems': 'center',
			'position': 'relative',
			'width': 44,
			'height': 44,
			'&::before, &::after': {
				content: '""',
				position: 'absolute',
				inset: '9px 3px',
				border: '2px solid currentColor',
				borderTopColor: 'transparent',
				borderBottomColor: 'transparent',
				borderRadius: '50%'
			},
			'&::after': { inset: '12px 8px' },
			'@media (prefers-reduced-motion: no-preference)': {
				'&::before, &::after': {
					animation: 'gateSpeak 1.15s ease-out 3'
				},
				'&::before': { animationDelay: '180ms' }
			},
			'@keyframes gateSpeak': {
				'0%,100%': { opacity: 1, transform: 'scale(1)' },
				'40%': { opacity: 0.25, transform: 'scale(.82)' },
				'75%': { opacity: 1, transform: 'scale(1.06)' }
			}
		}}
	>
		<MicRoundedIcon />
	</Box>
);
const promptIcons = {
	microphone: speechCue,
	consent: <CheckBoxOutlineBlankRoundedIcon />,
	username: <PersonOutlineRoundedIcon />
};
const checkIcon = (icon: React.ReactNode) => (
	<Box
		component="span"
		sx={{
			'display': 'grid',
			'placeItems': 'center',
			'position': 'relative',
			'width': 36,
			'height': 36,
			'&::after': {
				content: '""',
				position: 'absolute',
				inset: 0,
				border: '2px solid currentColor',
				borderLeftColor: 'transparent',
				borderRadius: '50%'
			},
			'@media (prefers-reduced-motion: no-preference)': {
				'&::after': { animation: 'gateCheck 1.8s linear infinite' }
			},
			'@keyframes gateCheck': { to: { transform: 'rotate(360deg)' } }
		}}
	>
		{icon}
	</Box>
);
const stateIcons: Partial<Record<HandoverGateState, React.ReactNode>> = {
	incomplete: <LockOutlinedIcon />,
	retry: <ReplayRoundedIcon />,
	waiting: waitingDial,
	queued: waitingDial,
	entering: spinner,
	verifying: spinner
};

export const HandoverGateButton = ({
	state,
	onEnter,
	label,
	status,
	progress: reportedProgress,
	checks,
	indeterminate = false,
	glow = false,
	icon,
	type = 'button',
	disabled = false,
	onClosedPress,
	promptFor,
	title,
	testId,
	testingAttribute = 'handover-gate-button',
	closing,
	beforeEnter,
	buttonRef
}: HandoverGateButtonProps) => {
	const { t } = useTranslation();
	const { play } = useClosingAnimation();
	const [entryBusy, setEntryBusy] = React.useState(false);
	/* The screen takes a moment to cover, and the overlay lets every pointer
	   through: what the room says then counts, not what it said at the press. */
	const room = React.useRef({ beforeEnter, onEnter });
	React.useEffect(() => {
		room.current = { beforeEnter, onEnter };
	}, [beforeEnter, onEnter]);
	/* The button is shut while the screen is covered, and a browser ignores
	   focus on a shut button: whoever pressed it with the keyboard gets it back
	   here, once it is open again and nobody else has taken the focus. */
	const keyboardOn = React.useRef<HTMLButtonElement | null>(null);
	React.useEffect(() => {
		const pressed = keyboardOn.current;
		if (entryBusy || !pressed) {
			return;
		}
		keyboardOn.current = null;
		const active = document.activeElement;
		if (
			pressed.isConnected &&
			!pressed.disabled &&
			(!active || active === document.body)
		) {
			pressed.focus({ preventScroll: true });
		}
	}, [entryBusy]);
	/* The screen behind the button is fetched while the person reads, so the
	   click lands on a screen that is already loaded. */
	React.useEffect(
		() =>
			closing
				? warmWhenIdle(() => warmClosingDestination(closing))
				: undefined,
		[closing]
	);
	const shownState: HandoverGateState = entryBusy ? 'entering' : state;
	const statusId = React.useId();
	const canGuide = shownState === 'preparing' || shownState === 'incomplete';
	const target = canGuide ? promptFor : undefined;
	const [guidance, setGuidance] = React.useState({ target, shown: false });
	if (guidance.target !== target) setGuidance({ target, shown: false });
	const guiding = target && guidance.target === target && guidance.shown;
	const hint =
		canGuide && (target || onClosedPress)
			? () => {
					setGuidance({ target, shown: true });
					onClosedPress?.();
				}
			: undefined;
	const heading = guiding
		? t('registration.handover.almost', 'Fast geschafft!')
		: label;
	const activeChecks =
		shownState === 'verifying' || shownState === 'preparing'
			? checks
			: undefined;
	const pending = activeChecks?.find((check) => !check.complete);
	const completed =
		activeChecks?.filter((check) => check.complete).length ?? 0;
	const progress = activeChecks?.length
		? (100 * completed) / activeChecks.length
		: reportedProgress;
	const measured =
		!indeterminate &&
		progress !== undefined &&
		Number.isFinite(progress) &&
		(progress > 0 || Boolean(activeChecks?.length)) &&
		progress <= 100 &&
		(shownState === 'preparing' ||
			shownState === 'slow' ||
			shownState === 'verifying' ||
			shownState === 'ready');
	const open = GATE_IS_OPEN[shownState] && !disabled;
	const statusLabel =
		guiding && target === 'microphone'
			? t('registration.handover.speak', 'Bitte sagen Sie kurz etwas.')
			: pending && activeChecks
				? `${completed + 1} / ${activeChecks.length} · ${pending.label}`
				: (status ?? t(GATE_STATUS_KEY[shownState]));
	const ink = guiding
		? registrationMd3.onSecondary
		: open
			? registrationMd3.onPrimary
			: registrationMd3.onSurface;
	const edge = guiding
		? registrationMd3.outline
		: open
			? registrationMd3.primaryDark
			: 'var(--m3-outline-variant)';
	const accent = guiding
		? registrationMd3.onSecondary
		: open
			? registrationMd3.onPrimary
			: registrationMd3.primaryText;

	const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
		if (!open) {
			return;
		}
		if (beforeEnter && !beforeEnter()) {
			return;
		}
		// A mouse click has a count; a key press or a script (the live-chat
		// leave dialog presses this button for the person) has none.
		keyboardOn.current =
			document.activeElement === event.currentTarget || event.detail === 0
				? event.currentTarget
				: null;
		if (!closing) {
			const result = onEnter?.(event);
			if (result && result !== true) {
				setEntryBusy(true);
				void result
					.catch(() => {
						/* The caller owns its error and retry UI. */
					})
					.finally(() => setEntryBusy(false));
			}
			return;
		}
		// Already warm in nearly every case; if not, the download starts now and
		// has the cover (340 ms) before the room is swapped.
		warmClosingDestination(closing);
		setEntryBusy(true);
		const rect = event.currentTarget.getBoundingClientRect();
		void play({
			focal: closing,
			origin: {
				x: rect.left + rect.width / 2,
				y: rect.top + rect.height / 2
			},
			onCovered: () => {
				const { beforeEnter: stillAgrees, onEnter: enter } =
					room.current;
				if (stillAgrees && !stillAgrees()) {
					return false;
				}
				return enter?.(event);
			}
		})
			.catch((error) => console.error('Closing animation failed', error))
			.finally(() => {
				setEntryBusy(false);
			});
	};

	/* The ring sits behind the button, a little larger on every side (and
	   past the 6 px edge below), so only its rim shows. */
	const ring = {
		'position': 'absolute',
		'inset': '-4px -4px -10px -4px',
		'borderRadius': '36px',
		'overflow': 'hidden',
		'pointerEvents': 'none',
		'&::before': {
			'content': '""',
			'position': 'absolute',
			'top': '50%',
			'left': '50%',
			'width': '200%',
			'aspectRatio': '1',
			'transform': 'translate(-50%, -50%)',
			'backgroundImage': `conic-gradient(from 0deg, transparent 0deg, transparent 150deg, ${registrationMd3.primary} 340deg, transparent 360deg)`,
			'animation': 'handoverGateGlow 6s linear infinite',
			'opacity': 0.35,
			'@keyframes handoverGateGlow': {
				from: { transform: 'translate(-50%, -50%) rotate(0deg)' },
				to: { transform: 'translate(-50%, -50%) rotate(360deg)' }
			},
			/* Still lit all the way round, just no movement. */
			'@media (prefers-reduced-motion: reduce)': {
				animation: 'none',
				backgroundImage: 'none',
				backgroundColor: registrationMd3.primary,
				opacity: 0.35
			}
		}
	} as const;

	const control = (
		<ButtonBase
			ref={buttonRef}
			onClick={open ? handleClick : hint}
			// A closed gate that answers presses must not submit its form.
			type={!open && hint ? 'button' : type}
			disabled={!open && !hint}
			aria-disabled={!open && hint ? true : undefined}
			aria-label={heading && statusLabel ? heading : undefined}
			aria-describedby={heading && statusLabel ? statusId : undefined}
			aria-busy={
				shownState === 'entering' ||
				shownState === 'verifying' ||
				!!pending
			}
			title={guiding ? undefined : (title ?? label)}
			data-testid={testId}
			data-cy={testingAttribute}
			data-cy-state={shownState}
			data-guidance={guiding ? target : undefined}
			data-cy-closing={closing}
			sx={{
				'position': 'relative',
				'zIndex': 1,
				'width': '100%',
				'minHeight': 60,
				'py': 1,
				'borderRadius': '30px',
				'overflow': 'hidden',
				'bgcolor': guiding
					? registrationMd3.secondary
					: open
						? registrationMd3.primary
						: registrationMd3.surfaceContainerHigh,
				'color': ink,
				'boxShadow': `0 6px 0 0 ${edge}`,
				'display': 'flex',
				'alignItems': 'center',
				'justifyContent': 'space-between',
				'pl': 3,
				'pr': 1,
				'textAlign': 'left',
				// The raised edge would fill the gap below the focus ring.
				'&:focus-visible': {
					boxShadow: 'none',
					outline: `2px solid ${registrationMd3.primaryText}`,
					outlineOffset: 4
				},
				'&.Mui-disabled, &[aria-disabled="true"]': {
					color: ink,
					opacity: 1
				},
				'@media (prefers-reduced-motion: no-preference)': {
					transition: 'background-color 240ms ease, color 240ms ease'
				},
				'&:active:not(:focus-visible)': open
					? {
							boxShadow: `0 2px 0 0 ${registrationMd3.primaryDark}`,
							transform: 'translateY(4px)'
						}
					: undefined,
				'@media (prefers-reduced-motion: reduce)': {
					'&:active': { transform: 'none' }
				}
			}}
		>
			{/* Progress runs as a thin track along the bottom edge in the
			    fill's own ink. A wash over the whole button would lighten the
			    Träger colour under the label (blue #1565c0 rendered #3a7eca),
			    and the fill must stay the exact brand colour. */}
			{indeterminate ? (
				<Box
					aria-hidden
					data-cy="handover-gate-track"
					sx={{
						'position': 'absolute',
						'left': 0,
						'right': 0,
						'bottom': 0,
						'height': 4,
						'opacity': 0.6,
						'backgroundImage': `linear-gradient(100deg, transparent 20%, ${accent} 50%, transparent 80%)`,
						'backgroundSize': '220% 100%',
						'backgroundRepeat': 'no-repeat',
						'animation': 'handoverGateSweep 2.8s linear infinite',
						'@keyframes handoverGateSweep': {
							from: { backgroundPosition: '130% 0' },
							to: { backgroundPosition: '-30% 0' }
						},
						/* Still a lit bar, just no movement. */
						'@media (prefers-reduced-motion: reduce)': {
							animation: 'none',
							backgroundImage: 'none',
							bgcolor: accent,
							opacity: 0.3
						}
					}}
				/>
			) : measured ? (
				<Box
					aria-hidden
					data-cy="handover-gate-track"
					sx={{
						'position': 'absolute',
						'left': 0,
						'bottom': 0,
						'height': 4,
						'width': `${progress}%`,
						'bgcolor': accent,
						'opacity': 0.55,
						'transition':
							'width 600ms cubic-bezier(0.4, 0, 0.2, 1)',
						'@media (prefers-reduced-motion: reduce)': {
							transition: 'none'
						}
					}}
				/>
			) : null}
			<Box
				sx={{
					position: 'relative',
					display: 'flex',
					flexDirection: 'column',
					minWidth: 0
				}}
			>
				<Typography
					component="span"
					sx={{
						color: 'inherit',
						fontSize: 17,
						fontWeight: 700,
						lineHeight: '22px',
						whiteSpace: 'normal',
						overflowWrap: 'anywhere'
					}}
				>
					{heading ?? t('registration.handover.cta')}
				</Typography>
				{statusLabel && (
					<Typography
						component="output"
						id={statusId}
						aria-live="polite"
						sx={{
							color: 'inherit',
							fontSize: 13,
							lineHeight: '16px',
							opacity: 0.92,
							whiteSpace: 'normal',
							overflowWrap: 'anywhere'
						}}
					>
						{statusLabel}
					</Typography>
				)}
			</Box>
			<Box
				component="span"
				aria-hidden
				sx={{
					'position': 'relative',
					'width': 44,
					'height': 44,
					'flexShrink': 0,
					'ml': 1,
					'borderRadius': '50%',
					'display': 'flex',
					'alignItems': 'center',
					'justifyContent': 'center',
					'bgcolor': open
						? 'rgba(255, 255, 255, 0.2)'
						: 'transparent',
					'transition': 'background-color 300ms ease',
					'@media (prefers-reduced-motion: reduce)': {
						transition: 'none'
					}
				}}
			>
				{guiding
					? promptIcons[target]
					: (icon ??
						(pending?.icon ? (
							checkIcon(pending.icon)
						) : target === 'microphone' ? (
							<MicRoundedIcon />
						) : target ? (
							promptIcons[target]
						) : (
							(stateIcons[shownState] ??
							(open ? (
								<ArrowForwardRoundedIcon />
							) : pending || measured ? (
								spinner
							) : (
								<LockOutlinedIcon />
							)))
						)))}
			</Box>
		</ButtonBase>
	);
	const button = (
		<>
			{measured && (
				<Box
					component="progress"
					className="sr-only"
					max={100}
					value={Math.round(progress)}
					aria-label={label ?? t('registration.handover.cta')}
					aria-valuenow={Math.round(progress)}
				/>
			)}
			{control}
		</>
	);
	/* Wrapped only while it glows: every other consumer keeps the button as
	   the direct child it lays out and tests against. */
	if (!glow) return button;
	return (
		<Box sx={{ position: 'relative', width: '100%' }}>
			<Box
				aria-hidden
				data-cy="handover-gate-glow"
				sx={{ ...ring, filter: 'blur(8px)', opacity: 0.9 }}
			/>
			<Box aria-hidden sx={ring} />
			{button}
		</Box>
	);
};
