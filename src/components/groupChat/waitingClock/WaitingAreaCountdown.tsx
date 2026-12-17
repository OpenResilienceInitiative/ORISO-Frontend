import * as React from 'react';
import { useTranslation } from 'react-i18next';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { usePrefersReducedMotion } from '../../../hooks/usePrefersReducedMotion';
import './waitingAreaCountdown.styles';
import {
	type ModeratorCallKind,
	moderatorSubtitleKey
} from './moderatorSubtitle';

/** ORISO design palette for the waiting box, resolved through the M3 tokens. */
const RED = 'var(--m3-primary-container, #cc1e1c)';
const ON_RED = 'var(--m3-on-primary-container, #ffffff)';
const DARK = 'var(--m3-secondary, #374151)';
const ON_DARK = 'var(--m3-on-secondary, #ffffff)';
const MUTED = 'var(--m3-on-surface-variant, #444748)';
const INK = 'var(--m3-on-surface, #1a1c1e)';

const pad = (n: number) => String(n).padStart(2, '0');
const WEEK_SECONDS = 7 * 86400;

// Keep focus on the visible face if activation focused the old one.
const shouldMoveFlipFocus = (event: React.MouseEvent<HTMLElement>) =>
	event.detail === 0 ||
	event.currentTarget.ownerDocument.activeElement === event.currentTarget;

const marks = Array.from({ length: 60 }, (_, index) => (
	<path
		key={index}
		d={index % 5 ? 'M160 25v5' : 'M160 25v12'}
		transform={`rotate(${index * 6} 160 160)`}
		opacity={index % 5 ? 0.28 : 0.65}
	/>
));

/** The outer ring covers the final week. The short inner hand ticks
 * clockwise to the scheduled start, then counts elapsed seconds. */
const DialRing = ({
	remaining,
	motionless
}: {
	remaining: number;
	motionless: boolean;
}) => {
	const second = ((-Math.ceil(remaining) % 60) + 60) % 60;
	const fraction = 1 - Math.min(1, Math.max(0, remaining) / WEEK_SECONDS);
	return (
		<svg aria-hidden="true" viewBox="0 0 320 320" fill="none">
			<circle
				cx="160"
				cy="160"
				r="148"
				stroke="currentColor"
				opacity=".13"
				strokeWidth="4"
			/>
			<g stroke="currentColor" strokeWidth="2">
				{marks}
			</g>
			<g className="waitingClock__ink" transform="rotate(-90 160 160)">
				<circle
					cx="160"
					cy="160"
					r="148"
					pathLength="1000"
					stroke="currentColor"
					strokeWidth="4"
					strokeLinecap="round"
					strokeDasharray={`${fraction * 1000} 1000`}
				/>
				<circle
					cx="308"
					cy="160"
					r="8"
					fill="currentColor"
					stroke="var(--m3-surface)"
					strokeWidth="3"
					transform={`rotate(${fraction * 360} 160 160)`}
				/>
			</g>
			{!motionless && (
				<g
					className="waitingClock__secondHand waitingClock__ink"
					transform={`rotate(${second * 6} 160 160)`}
				>
					<path
						d="M160 21v18"
						stroke="currentColor"
						strokeWidth="4"
						strokeLinecap="round"
					/>
					<circle cx="160" cy="39" r="4" fill="currentColor" />
				</g>
			)}
		</svg>
	);
};

/**
 * "Animation abschalten" — the waiting room's motion switch. Exported so a
 * screen that hides the built-in one (`hideMotionToggle`) can place the same
 * control elsewhere, e.g. in its footer next to the main action (#1499).
 */
export const WaitingAreaMotionToggle = ({
	label,
	checked,
	disabled = false,
	onChange
}: {
	label: string;
	checked: boolean;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) => (
	<label
		style={{
			display: 'flex',
			alignItems: 'center',
			gap: 10,
			fontSize: 12,
			color: MUTED,
			cursor: disabled ? 'default' : 'pointer',
			opacity: disabled ? 0.6 : 1
		}}
	>
		{label}
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			disabled={disabled}
			onClick={() => onChange(!checked)}
			style={{
				width: 46,
				height: 26,
				borderRadius: 13,
				border: checked
					? `2px solid ${RED}`
					: '2px solid var(--m3-outline, #747878)',
				background: checked
					? RED
					: 'var(--m3-surface-container-high, #eae7e8)',
				position: 'relative',
				cursor: disabled ? 'default' : 'pointer',
				padding: 0,
				transition: 'all .25s',
				flexShrink: 0
			}}
		>
			<span
				style={{
					position: 'absolute',
					top: checked ? 1 : 3,
					left: checked ? 21 : 3,
					width: checked ? 20 : 16,
					height: checked ? 20 : 16,
					borderRadius: '50%',
					background: checked ? '#fff' : MUTED,
					transition: 'all .25s'
				}}
			/>
		</button>
	</label>
);

export interface WaitingAreaCountdownProps {
	/** When the group chat is scheduled to start. */
	plannedStart: Date;
	/** Personal greeting from the counsellor (first page behind the clock). */
	welcomeText?: string;
	/** Netiquette rules (one page each behind the clock). */
	rules: string[];
	/** Force the calm, motion-free state (OS `prefers-reduced-motion` also applies). */
	reducedMotion?: boolean;
	/** Fixed "now" for tests/stories; defaults to a live 1s tick. */
	nowMs?: number;
	/** Calendar content above the dial (future state only). */
	calendarSlot?: React.ReactNode;
	/** Available height in the surrounding room, after the controls. */
	fitHeight?: number;
	/**
	 * Hide the built-in "Animation abschalten" switch.
	 *
	 * Frank, 2026-09-04: the control belongs in the footer with the other
	 * actions, not floating in the surface. Set this when the surrounding screen
	 * offers it — the component keeps the behaviour, it just stops drawing its
	 * own switch. Leaving both visible would be two controls for one setting.
	 */
	hideMotionToggle?: boolean;
	/**
	 * Controlled "Animation abschalten" state. When `onAnimationOffChange` is
	 * set, the parent owns the switch so siblings (rules) can pause too (#1293).
	 */
	animationOff?: boolean;
	/**
	 * Who is waiting. `moderator` is the counsellor who opens the room: she
	 * gets her own headline and subline instead of the participants' "we'll be
	 * with you in a moment" (#1499). Default `participant`.
	 */
	audience?: 'participant' | 'moderator';
	/** An audio or video circle's moderator starts the call, not the chat. */
	callKind?: ModeratorCallKind;
	onAnimationOffChange?: (off: boolean) => void;
	/**
	 * Vertical gap between headline, clock and the rest, in px. Default 26.
	 * The entry room passes less: every pixel of chrome is one the clock
	 * cannot have (Frank, 2026-09-05: "maximal groß innerhalb des weißen
	 * Bereichs").
	 */
	gap?: number;
}

/** One readable page on the back of the card. */
interface BackPage {
	key: string;
	greeting: boolean;
	label: string;
	text: string;
}

/** Shared self-help waiting dial. Flip it to read the greeting and rules. */
export const WaitingAreaCountdown = ({
	plannedStart,
	welcomeText,
	rules,
	reducedMotion = false,
	fitHeight,
	hideMotionToggle = false,
	animationOff: animationOffProp,
	audience = 'participant',
	callKind,
	onAnimationOffChange,
	gap = 26,
	nowMs,
	calendarSlot
}: WaitingAreaCountdownProps) => {
	const { t: translate, i18n } = useTranslation();
	const tr = React.useCallback(
		(key: string, options?: Record<string, unknown>) =>
			String(
				translate(
					`groupChat.join.waitingArea.countdown.${key}`,
					options
				)
			),
		[translate]
	);
	const prefersReducedMotion = usePrefersReducedMotion();
	const locale = (i18n?.resolvedLanguage || i18n?.language || 'de')
		.split('@')[0]
		.replace('_', '-');
	const [tick, setTick] = React.useState(() => nowMs ?? Date.now());
	const [uncontrolledAnimOff, setUncontrolledAnimOff] = React.useState(false);
	const animOffControlled = onAnimationOffChange !== undefined;
	const animOff = animOffControlled
		? Boolean(animationOffProp)
		: uncontrolledAnimOff;
	const setAnimOff = animOffControlled
		? onAnimationOffChange
		: setUncontrolledAnimOff;
	const [cardOpen, setCardOpen] = React.useState(false);
	const [page, setPage] = React.useState(0);
	const frontTrigger = React.useRef<HTMLElement | null>(null);
	const closeButton = React.useRef<HTMLButtonElement>(null);
	const moveFocusAfterFlip = React.useRef(false);
	const setFrontTrigger = React.useCallback((node: HTMLElement | null) => {
		frontTrigger.current = node;
	}, []);
	const [cardHover, setCardHover] = React.useState(false);
	React.useEffect(() => {
		if (nowMs !== undefined) {
			setTick(nowMs);
			return undefined;
		}
		const t = window.setInterval(() => setTick(Date.now()), 1000);
		return () => window.clearInterval(t);
	}, [nowMs]);

	const forcedMotionless = reducedMotion || prefersReducedMotion;
	const motionless = animOff || forcedMotionless;
	const remaining = (plannedStart.getTime() - tick) / 1000;
	const isOverdue = remaining <= 0;
	const rem = Math.ceil(Math.max(0, remaining));
	const d = Math.floor(rem / 86400);
	const h = Math.floor(rem / 3600) % 24;
	const m = Math.floor(rem / 60) % 60;
	const s = Math.floor(rem) % 60;
	const elapsed = Math.max(0, -remaining);
	// Total elapsed minutes — an hour-late chat must read 60+, never wrap to 0.
	const oM = Math.floor(elapsed / 60);
	const oS = Math.floor(elapsed) % 60;
	const greetingLabel = tr('greetingLabel');

	/**
	 * The back of the card, page by page: the greeting first, then one page per
	 * netiquette rule. Frank, 2026-09-07: "Die Karten sind zu klein … eine große
	 * Flipkarte … die Begrüßung und die Netiquette darunter, am besten mit
	 * klickbaren Rechts-Links-Pfeilen." One rule per page is what keeps a long
	 * sentence whole at 375 px — the back grows to its text, it never cuts it.
	 */
	const pages: BackPage[] = React.useMemo(() => {
		const list: BackPage[] = [];
		if (welcomeText) {
			list.push({
				key: 'greeting',
				greeting: true,
				label: greetingLabel,
				text: welcomeText
			});
		}
		rules.forEach((rule, index) =>
			list.push({
				key: `rule-${index}`,
				greeting: false,
				label: tr('netiquetteLabel', { no: index + 1 }),
				text: rule
			})
		);
		return list;
	}, [welcomeText, rules, greetingLabel, tr]);

	const canFlip = pages.length > 0;
	const pageCount = pages.length;
	const currentPage = pages[Math.min(page, Math.max(0, pageCount - 1))];

	const openCard = (moveFocus: boolean) => {
		moveFocusAfterFlip.current = moveFocus;
		setPage(0);
		setCardOpen(true);
	};
	const closeCard = (event: React.MouseEvent<HTMLButtonElement>) => {
		moveFocusAfterFlip.current = shouldMoveFlipFocus(event);
		setCardOpen(false);
	};
	const flipped = cardOpen && canFlip;

	React.useLayoutEffect(() => {
		if (!moveFocusAfterFlip.current) return;
		moveFocusAfterFlip.current = false;
		(cardOpen ? closeButton.current : frontTrigger.current)?.focus();
	}, [cardOpen]);

	const toggleLabel = tr('toggleLabel');
	const toggle = (
		<WaitingAreaMotionToggle
			label={toggleLabel}
			checked={motionless}
			disabled={forcedMotionless}
			onChange={setAnimOff}
		/>
	);

	const headline =
		audience === 'moderator'
			? tr('moderatorOverdueHeadline')
			: tr('overdueHeadline');
	const overdueSubtitle =
		audience === 'moderator'
			? tr(moderatorSubtitleKey(callKind))
			: tr('overdueSubtitle');
	const cardHint = canFlip ? tr('subtitleCard') : '';
	const subtitle = isOverdue
		? [overdueSubtitle, cardHint].filter(Boolean).join(' ')
		: cardHint;
	const clockFootprint = Math.min(360, Math.max(160, fitHeight ?? 340));
	const unit = (value: number, name: string, short = false) =>
		new Intl.NumberFormat(locale, {
			style: 'unit',
			unit: name,
			unitDisplay: short ? 'short' : 'long',
			minimumIntegerDigits: short ? 2 : 1
		}).format(value);
	const main = d
		? unit(d, 'day')
		: h
			? unit(h, 'hour')
			: m
				? unit(Math.ceil(rem / 60), 'minute')
				: unit(rem, 'second');
	const detail = d
		? unit(h, 'hour', true) + ' ' + unit(m, 'minute', true)
		: h
			? unit(m, 'minute', true)
			: '';
	const timerAria = isOverdue
		? tr('timerAriaOverdue', { minutes: oM, seconds: oS })
		: tr('timerAriaFuture', { days: d, hours: h, minutes: m, seconds: s });

	const dial = (
		<div className="waitingClock__dial" style={{ width: clockFootprint }}>
			<DialRing remaining={remaining} motionless={motionless} />
			{isOverdue ? (
				<div className="waitingClock__readout">
					<strong className="waitingClock__timerOverdue" dir="ltr">
						<span className="waitingClock__plus">+</span>
						<span>{`${pad(oM)}:${pad(oS)}`}</span>
					</strong>
					<span>
						{tr('unitMinutes')} : {tr('unitSeconds')}
					</span>
				</div>
			) : (
				<div className="waitingClock__readout">
					<span>{tr('dialRemaining')}</span>
					<strong
						className={
							main.length > 9
								? 'waitingClock__longUnit'
								: undefined
						}
					>
						{main}
					</strong>
					{detail && <span>{detail}</span>}
				</div>
			)}
		</div>
	);

	const backToClock = tr('cardBack');
	const textFont = Math.min(22, Math.max(15, clockFootprint / 16));
	const navButtonSx = {
		'color': 'inherit',
		'&.Mui-disabled': { color: 'inherit', opacity: 0.35 }
	} as const;

	const backSide = currentPage && (
		<div
			className="waitingClock__back"
			style={{
				background: currentPage.greeting ? RED : DARK,
				color: currentPage.greeting ? ON_RED : ON_DARK
			}}
		>
			<div className="waitingClock__backHead">
				<span
					className="waitingClock__backLabel"
					style={{ fontSize: 13 }}
				>
					{currentPage.label}
				</span>
				<Button
					ref={closeButton}
					size="small"
					startIcon={<CloseRoundedIcon />}
					onClick={closeCard}
					tabIndex={flipped ? 0 : -1}
					sx={{
						color: 'inherit',
						flexShrink: 0,
						fontSize: 12,
						textTransform: 'none',
						minWidth: 0
					}}
				>
					{backToClock}
				</Button>
			</div>
			<div
				className="waitingClock__backText"
				style={{
					fontSize: currentPage.greeting ? textFont + 1 : textFont,
					fontWeight: currentPage.greeting ? 600 : 500,
					maxWidth: '32ch',
					marginInline: 'auto'
				}}
			>
				{currentPage.text}
			</div>
			{pageCount > 1 && (
				<div className="waitingClock__backNav">
					<IconButton
						size="small"
						aria-label={tr('cardPrev')}
						disabled={page === 0}
						tabIndex={flipped ? 0 : -1}
						onClick={() => setPage((p) => Math.max(0, p - 1))}
						sx={navButtonSx}
					>
						<ChevronLeftRoundedIcon />
					</IconButton>
					<span className="waitingClock__backPage">
						{tr('cardPage', {
							current: page + 1,
							total: pageCount
						})}
					</span>
					<IconButton
						size="small"
						aria-label={tr('cardNext')}
						disabled={page >= pageCount - 1}
						tabIndex={flipped ? 0 : -1}
						onClick={() =>
							setPage((p) => Math.min(pageCount - 1, p + 1))
						}
						sx={navButtonSx}
					>
						<ChevronRightRoundedIcon />
					</IconButton>
				</div>
			)}
		</div>
	);

	// One big card: the whole clock is the front, one back side carries the
	// greeting and the netiquette. The visible face is the one in normal flow,
	// the hidden one is taken out of it — that way the card is never shorter
	// than the text it shows and no sentence is ever cut off.
	const flipCard = (
		<div
			className="waitingClock__card"
			style={{
				minHeight: clockFootprint,
				height: flipped ? 'auto' : clockFootprint
			}}
		>
			<div
				className="waitingClock__cardInner"
				style={{
					minHeight: clockFootprint,
					transform: `rotateY(${flipped ? 180 : cardHover && !motionless ? -4 : 0}deg)`
				}}
			>
				<div
					className="waitingClock__cardFace"
					aria-hidden={flipped}
					style={{
						position: flipped ? 'absolute' : 'relative',
						inset: flipped ? 0 : undefined,
						overflow: flipped ? 'hidden' : undefined,
						opacity: flipped ? 0 : 1
					}}
				>
					<div
						ref={setFrontTrigger}
						role="button"
						tabIndex={flipped ? -1 : 0}
						aria-pressed={flipped}
						aria-label={tr('cardOpenAria')}
						onClick={(event) =>
							openCard(shouldMoveFlipFocus(event))
						}
						onKeyDown={(event) => {
							if (event.key === 'Enter' || event.key === ' ') {
								event.preventDefault();
								openCard(true);
							}
						}}
						onMouseEnter={() => setCardHover(true)}
						onMouseLeave={() => setCardHover(false)}
						onFocus={() => setCardHover(true)}
						onBlur={() => setCardHover(false)}
						className="waitingClock__cardFront"
					>
						{dial}
					</div>
				</div>
				<div
					className="waitingClock__cardFace waitingClock__cardFace--back"
					aria-hidden={!flipped}
					style={{
						position: flipped ? 'relative' : 'absolute',
						inset: flipped ? undefined : 0,
						overflow: flipped ? undefined : 'hidden',
						opacity: flipped ? 1 : 0
					}}
				>
					{backSide}
				</div>
			</div>
		</div>
	);

	return (
		<div
			className={
				motionless ? 'waitingClock waitingClock--still' : 'waitingClock'
			}
			style={{
				display: 'flex',
				flexDirection: 'column',
				gap,
				width: '100%',
				minWidth: 0,
				fontFamily: 'inherit',
				color: INK
			}}
		>
			{isOverdue && (
				<strong
					style={{
						textAlign: 'center',
						fontSize: 'clamp(20px, 2vw, 26px)'
					}}
				>
					{headline}
				</strong>
			)}
			{calendarSlot && !isOverdue && (
				<div style={{ alignSelf: 'center' }}>{calendarSlot}</div>
			)}
			<div role="timer" aria-label={timerAria} style={{ minWidth: 0 }}>
				{canFlip ? flipCard : dial}
			</div>
			{subtitle && (
				<div
					className={
						isOverdue ? 'waitingClock__overdueCaption' : undefined
					}
					style={{ textAlign: 'center', fontSize: 14, color: MUTED }}
				>
					{subtitle}
				</div>
			)}

			{/* Rendered only when it has content: an empty row still costs the
			    column gap (26 px measured), and every one of those pixels is
			    one the clock cannot have. */}
			{!hideMotionToggle && (
				<div style={{ display: 'flex', justifyContent: 'flex-end' }}>
					{toggle}
				</div>
			)}
		</div>
	);
};
