import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { Box, Button, IconButton, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import VolumeOffIcon from '@mui/icons-material/VolumeOffOutlined';
import { useTranslation } from 'react-i18next';
import { clampPage, KnockingPerson } from './callKnockModel';
import type { CallKnockBusy } from './useCallKnocks';
import { UserAvatar } from '../../message/UserAvatar';
import { chosenAvatarOf } from '../../../utils/avatarChoice';
import { usePrefersReducedMotion } from '../../../hooks/usePrefersReducedMotion';
import { playKnockTone } from '../../../utils/knockTone';
import { OptionStepper } from '../../optionStepper/OptionStepper';
import { CallFab } from '../callFab/CallFab';
import { ReactComponent as PhoneIcon } from '../../../resources/img/icons/call.svg';
import './callKnockNotice.scss';
import { DeclineReplyPicker } from '../declineReply/DeclineReplyPicker';
import type { DeclineReply } from '../declineReply/declineReply';
import { M3Checkbox } from '../../M3Checkbox';
import { OrisoTextField } from '../../form/OrisoTextField';
import {
	DeclinePreference,
	QUIET_CHOICES,
	QuietChoice,
	stepQuietChoice
} from '../knockFallback/knockFallback';

/** What the counsellor chose when turning a knock down (B14). */
export type DeclineDecision = DeclinePreference;

export type CallKnockPlacement = 'overlay' | 'docked' | 'page';

export interface CallKnockNoticeProps {
	people: KnockingPerson[];
	/**
	 * `overlay`: inside the call stage, under its top controls.
	 * `docked`: the call is minimised — the notice sits just above it.
	 * `page`: no call is running — the notice sits in the corner of the
	 * page, wherever the counsellor is in the app.
	 */
	placement?: CallKnockPlacement;
	/**
	 * What "Einlassen" says where it does more than let in: outside a call
	 * it starts the call too. Default: `calls.knock.admit`.
	 */
	admitLabel?: string;
	/** A decision is on its way: every decision ignores clicks (focus stays put). */
	busy?: CallKnockBusy;
	onAdmit: (knockId: number) => void;
	/**
	 * With `declinePreference`, "Ablehnen" first opens the decline area and
	 * passes what was chosen there (B14). Without it, one click declines.
	 */
	onDecline: (
		knockId: number,
		decision?: DeclineDecision,
		reply?: DeclineReply
	) => void;
	/**
	 * FE#2584: ready-made replies. In the decline area where there is one;
	 * otherwise behind their own quiet button, so "Ablehnen" stays one click.
	 */
	quickReplies?: boolean;
	onAdmitAll: () => void;
	/** B14: "Ton aus" — silences this knock at once; the notice stays. */
	onMute?: (knockId: number) => void;
	/**
	 * B14 (Frank, 8 Dec 2026): the last message and minutes, offered again.
	 * Given, "Ablehnen" opens the area with message and "Störungen
	 * verhindern" instead of declining on the first click.
	 */
	declinePreference?: DeclinePreference;
	/**
	 * The server keeps a block (UserService): the minutes stop the person
	 * from knocking. Without it they only keep repeat knocks silent here,
	 * and the hint says so.
	 */
	blockSupported?: boolean;
	/**
	 * The people knocking are advice seekers: the area offers the emergency
	 * note (Frank, 8 Dec 2026). Never towards a colleague.
	 */
	emergencyNote?: boolean;
	/** Fixed clock (Storybook, tests); otherwise the notice ticks itself. */
	nowMs?: number;
	/** After a minute of waiting, once per person: a soft knock (#2237). */
	onNudge?: () => void;
}

/** Waited this long, the host is reminded once (Frank, 2026-11-12). */
export const KNOCK_NUDGE_AFTER_MS = 60_000;

/** Whole minutes since `requestedAt`; `null` without a time. Never negative. */
const waitedMs = (requestedAt: string | undefined, now: number) => {
	if (!requestedAt) return null;
	const at = Date.parse(requestedAt);
	return Number.isNaN(at) ? null : Math.max(0, now - at);
};

/*
 * A light card in the app's own palette (Frank, 2026-11-12: the dark
 * snackbar look did not fit the design). `--m3-*` are the tenant palette;
 * the literals are the light-scheme defaults.
 */
const knockColors = {
	surface: 'var(--m3-surface-container-high, #eae7e8)',
	pill: 'var(--m3-surface-container-lowest, #ffffff)',
	onSurface: 'var(--m3-on-surface, #1b1b1c)',
	onSurfaceVariant: 'var(--m3-on-surface-variant, #444748)',
	outline: 'var(--m3-outline-variant, #c4c7c8)',
	/* Text and rings take the legible brand ink (FE#1134): a yellow Träger
	   read 1.97:1 on the light card. Call decisions are handsets, which
	   carry their own fills (FE#2926). */
	actionText: 'var(--oriso-primary-text, #a5000a)',
	hover: 'color-mix(in srgb, var(--oriso-primary-text, #a5000a) 8%, transparent)'
} as const;

/* M3 elevation level 3: the card floats over the call video. */
const KNOCK_ELEVATION =
	'0 4px 8px 3px rgba(0, 0, 0, 0.15), 0 1px 3px rgba(0, 0, 0, 0.3)';

const focusRing = (color: string) => ({
	outline: `2px solid ${color}`,
	outlineOffset: 2
});

const textAction: SxProps<Theme> = {
	'color': knockColors.actionText,
	'textTransform': 'none',
	'fontSize': 14,
	'fontWeight': 500,
	'lineHeight': '20px',
	'letterSpacing': '0.1px',
	'minWidth': 0,
	'minHeight': 40,
	'px': 1.5,
	'borderRadius': '20px',
	'whiteSpace': 'nowrap',
	'&:hover': { backgroundColor: knockColors.hover },
	'&:focus-visible': focusRing(knockColors.actionText),
	'&[aria-disabled="true"]': { opacity: 0.38, cursor: 'default' }
};

/* Confirming the decline is the handset turned down, as a labelled pill
   (FE#2926): the same error-container fill as the hang-up button. */
export const hangupAction = {
	...textAction,
	'backgroundColor': 'var(--m3-error-container, #de0077)',
	'color': 'var(--m3-on-error-container, #fff7f7)',
	'px': 2,
	'&:hover': {
		backgroundColor: 'var(--m3-error-container, #de0077)',
		filter: 'brightness(0.92)'
	},
	'&:focus-visible': focusRing(knockColors.actionText),
	'& .MuiButton-startIcon svg': { width: 16, height: 16 }
};

/* "Alle einlassen" is a call decision too: the answer handset as a labelled
   pill, the same ink fill as the answer button (FE#2926). */
export const answerAction = {
	...textAction,
	'--knock-answer': 'var(--m3-on-surface, #1b1b1c)',
	'--knock-on-answer': 'var(--m3-surface, #fcf9f9)',
	'backgroundColor': 'var(--knock-answer)',
	'color': 'var(--knock-on-answer)',
	'px': 2,
	'&:hover': {
		backgroundColor: 'var(--knock-answer)',
		filter: 'brightness(0.92)'
	},
	'&:focus-visible': focusRing(knockColors.actionText),
	'& .MuiButton-startIcon svg': { width: 16, height: 16 },
	'& .MuiButton-startIcon svg path': { fill: 'currentColor', fillOpacity: 1 }
};

/* "Ton aus": a quiet pill in the head's corner, not a third decision. */
const quietPill: SxProps<Theme> = {
	...textAction,
	'minHeight': 32,
	'height': 32,
	'px': 1.5,
	'borderRadius': '16px',
	'fontSize': 13,
	'color': knockColors.onSurfaceVariant,
	'backgroundColor': knockColors.pill,
	'borderColor': knockColors.outline,
	'& .MuiButton-startIcon': { mr: 0.75 },
	'& .MuiButton-startIcon svg': { fontSize: 16 },
	'&[aria-pressed="true"]': { color: knockColors.actionText }
};
const pagerButton: SxProps<Theme> = {
	'color': knockColors.onSurface,
	'width': 40,
	'height': 40,
	'&:hover': { backgroundColor: knockColors.hover },
	'&:focus-visible': focusRing(knockColors.actionText)
};

const placementSx = {
	overlay: {
		position: 'absolute',
		top: 52,
		left: '50%',
		transform: 'translateX(-50%)',
		width: 'calc(100% - 24px)',
		maxWidth: 360,
		// A small stage clips its content: scroll rather than lose the buttons.
		maxHeight: 'calc(100% - 60px)',
		overflowY: 'auto',
		zIndex: 7
	},
	docked: {
		position: 'fixed',
		right: 12,
		bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px + min(170px, 32vh) + 8px)',
		width: 'min(320px, calc(100vw - 24px))',
		zIndex: 10001
	},
	page: {
		position: 'fixed',
		right: 12,
		// Clear of the bottom navigation on narrow screens.
		bottom: {
			xs: 'calc(env(safe-area-inset-bottom, 0px) + 84px)',
			md: 'calc(env(safe-area-inset-bottom, 0px) + 12px)'
		},
		// Room for the name beside both handsets, and for the decline message.
		width: 'min(360px, calc(100vw - 24px))',
		zIndex: 1300
	}
} satisfies Record<CallKnockPlacement, SxProps<Theme>>;

export const knockCardStyle = (placement: CallKnockPlacement) => ({
	...placementSx[placement],
	backgroundColor: knockColors.surface,
	color: knockColors.onSurface,
	borderRadius: '24px',
	boxShadow: KNOCK_ELEVATION,
	boxSizing: 'border-box',
	pt: 1.5,
	pb: 1.5,
	px: 2.5
});

/** Same heading, spacing and action slot for waiting and returning. */
export function KnockCardHeader({
	id,
	title,
	children
}: {
	id?: string;
	title: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<Box
			sx={{
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'space-between',
				gap: 1,
				minHeight: 32
			}}
		>
			<Typography
				id={id}
				component="h2"
				sx={{
					color: knockColors.onSurfaceVariant,
					fontSize: 12,
					fontWeight: 500,
					lineHeight: '16px',
					letterSpacing: '0.5px',
					m: 0
				}}
			>
				{title}
			</Typography>
			{children}
		</Box>
	);
}

/**
 * Someone is knocking on the call (ORISO-Frontend#1892, ADR-029 §2).
 *
 * Shown to the counsellor inside the call, so she can let the person in
 * without leaving it: who is knocking, "Einlassen" and "Ablehnen" — one click
 * each, no confirmation. With several people waiting she pages between them
 * and can let everyone in at once.
 *
 * It never takes focus: the counsellor is mid-conversation. The name is a
 * polite live region, so a screen reader hears who arrived, and every action
 * is a native button reachable with Tab. The buttons are the same elements
 * from one person to the next, so focus stays on "Einlassen" after a decision.
 */
export const CallKnockNotice = ({
	people,
	placement = 'overlay',
	busy = null,
	onAdmit,
	onDecline,
	onAdmitAll,
	admitLabel,
	nowMs,
	onNudge = playKnockTone,
	onMute,
	declinePreference,
	quickReplies = false,
	blockSupported = false,
	emergencyNote = false
}: CallKnockNoticeProps) => {
	const { t } = useTranslation();
	const reducedMotion = usePrefersReducedMotion();
	const [tick, setTick] = useState(() => Date.now());
	const waiting = people.length > 0;
	useEffect(() => {
		if (nowMs !== undefined || !waiting) return undefined;
		setTick(Date.now());
		const timer = window.setInterval(() => setTick(Date.now()), 5_000);
		return () => window.clearInterval(timer);
	}, [nowMs, waiting]);
	const now = nowMs ?? tick;
	const nudged = useRef(new Set<number>());
	const nudgeRef = useRef(onNudge);
	nudgeRef.current = onNudge;
	/* B14: the decline area of one person, and what is chosen in it. */
	const [declining, setDeclining] = useState<number | null>(null);
	const [message, setMessage] = useState('');
	const [choice, setChoice] = useState<QuietChoice>(0);
	const [emergency, setEmergency] = useState(false);
	/* FE#2584: whose quick replies are open, and the one chosen. */
	const [replying, setReplying] = useState<number | null>(null);
	const [reply, setReply] = useState<DeclineReply | null>(null);
	const replyRef = useRef<HTMLButtonElement | null>(null);
	/* The area closed under the counsellor (another knock, a changed
	   answer): say so, and put the focus on "Ablehnen" — but only when it
	   was in the notice or fell to the page with the area. Somebody typing
	   elsewhere keeps their place (review, 9 Dec 2026). */
	const areaGone = declining !== null && !declinePreference;
	const rootRef = useRef<HTMLDivElement | null>(null);
	const declineRef = useRef<HTMLButtonElement | null>(null);
	useEffect(() => {
		if (!areaGone) return;
		const active = document.activeElement;
		if (
			!active ||
			active === document.body ||
			rootRef.current?.contains(active)
		)
			declineRef.current?.focus();
	}, [areaGone]);
	const quietLabel = (option: QuietChoice) =>
		option === 'today'
			? t('calls.knock.quietToday')
			: option === 0
				? t('calls.knock.quietOff')
				: t('calls.knock.quietMinutes', { count: option });
	const nameId = useId();
	const regionId = useId();
	// Follows the person, not the position: the list may change under her.
	const [selected, setSelected] = useState<{
		id: number | null;
		index: number;
	}>({ id: null, index: 0 });
	const count = people.length;
	const found = people.findIndex((p) => p.id === selected.id);
	// The person shown has gone: whoever is now in that place.
	const page = found >= 0 ? found : clampPage(selected.index, count);
	const shownId = count > 0 ? people[page].id : null;

	useEffect(() => {
		if (
			shownId !== null &&
			(shownId !== selected.id || page !== selected.index)
		)
			setSelected({ id: shownId, index: page });
	}, [shownId, page, selected]);

	/* Anybody waiting a minute reminds the host once: a soft knock (#2237). */
	const dueIds = people
		.filter(
			(p) =>
				// B14: muted or blocked, nobody is reminded with a tone.
				!p.muted &&
				!p.blockedUntil &&
				(waitedMs(p.requestedAt, now) ?? 0) >= KNOCK_NUDGE_AFTER_MS
		)
		.map((p) => p.id)
		.join(',');
	useEffect(() => {
		if (!dueIds) return;
		const fresh = dueIds
			.split(',')
			.map(Number)
			.filter((id) => !nudged.current.has(id));
		if (fresh.length === 0) return;
		fresh.forEach((id) => nudged.current.add(id));
		nudgeRef.current();
	}, [dueIds]);

	if (count === 0) return null;

	const current = people[page];
	const waited = waitedMs(current.requestedAt, now);
	const due = waited !== null && waited >= KNOCK_NUDGE_AFTER_MS;
	const several = count > 1;
	const isBusy = busy !== null;
	const guard = (action: () => void, blocked: boolean) => () => {
		if (!blocked) action();
	};
	const turn = (step: number) => () => {
		const index = (page + step + count) % count;
		setSelected({ id: people[index].id, index });
	};

	const declineClick = guard(() => {
		if (!declinePreference) {
			setDeclining(null);
			onDecline(current.id);
			return;
		}
		setMessage(declinePreference.message);
		setChoice(declinePreference.choice);
		setEmergency(declinePreference.emergency);
		setReply(null);
		setDeclining(current.id);
	}, isBusy);
	const nudging = due && !reducedMotion;
	const quickOnly = quickReplies && !declinePreference;
	const quickOpen = quickOnly && replying === current.id;
	const fullArea = Boolean(declinePreference) && declining === current.id;
	const confirmDecline = guard(() => {
		const decision = fullArea
			? {
					message: message.trim(),
					choice,
					emergency: emergencyNote && emergency
				}
			: undefined;
		if (reply) onDecline(current.id, decision, reply);
		else if (decision) onDecline(current.id, decision);
		else onDecline(current.id);
		setDeclining(null);
		setReplying(null);
		setReply(null);
	}, isBusy);

	return (
		<Box
			ref={rootRef}
			role="region"
			aria-labelledby={regionId}
			data-testid="call-knock-notice"
			data-placement={placement}
			onMouseDown={(event) => event.stopPropagation()}
			onTouchStart={(event) => event.stopPropagation()}
			sx={knockCardStyle(placement)}
		>
			{/* Head: what this is, and the quiet switch in its corner. */}
			<KnockCardHeader
				id={regionId}
				title={
					<>
						{t('calls.knock.region')}
						{several && (
							<>
								{' · '}
								<span data-testid="call-knock-position">
									{t('calls.knock.position', {
										current: page + 1,
										total: count
									})}
								</span>
							</>
						)}
					</>
				}
			>
				{onMute && (
					<Button
						variant="outlined"
						startIcon={<VolumeOffIcon aria-hidden />}
						onClick={() => onMute(current.id)}
						aria-pressed={Boolean(current.muted)}
						aria-describedby={nameId}
						sx={quietPill}
						data-testid="call-knock-mute"
					>
						{t('calls.knock.mute')}
					</Button>
				)}
			</KnockCardHeader>
			{/* The person, and the two handsets beside them (FE#2926). */}
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					gap: 1.5,
					mt: 1.5
				}}
			>
				{/* The picture the person chose, as in the chat (#2237). */}
				<Box data-testid="call-knock-avatar" sx={{ flexShrink: 0 }}>
					<UserAvatar
						username={current.name ?? ''}
						displayName={current.name ?? undefined}
						userId={current.name ?? String(current.id)}
						size={48}
						outline={false}
						choice={chosenAvatarOf({ avatarId: current.avatarId })}
					/>
				</Box>
				<Box aria-live="polite" sx={{ minWidth: 0, flex: 1 }}>
					<Typography
						id={nameId}
						component="p"
						data-testid="call-knock-name"
						sx={{
							color: 'inherit',
							fontSize: 16,
							fontWeight: 500,
							lineHeight: '22px',
							letterSpacing: '0.15px',
							overflowWrap: 'anywhere',
							m: 0
						}}
					>
						{current.name ?? t('calls.knock.someone')}
					</Typography>
					<Typography
						component="p"
						data-testid="call-knock-waiting"
						sx={{
							color: knockColors.onSurfaceVariant,
							fontSize: 14,
							lineHeight: '20px',
							letterSpacing: '0.25px',
							m: 0
						}}
					>
						{current.blockedUntil
							? t('calls.knock.blockedUntil', {
									time: current.blockedUntil
								})
							: waited === null
								? t('calls.knock.wantsIn')
								: waited < KNOCK_NUDGE_AFTER_MS
									? t('calls.knock.justArrived')
									: t('calls.knock.waitingFor', {
											count: Math.floor(waited / 60_000)
										})}
					</Typography>
				</Box>
				<Box sx={{ display: 'flex', gap: 1.5, flexShrink: 0 }}>
					<CallFab
						ref={declineRef}
						kind="hangup"
						label={t('calls.knock.decline')}
						busy={isBusy}
						onClick={declineClick}
						aria-describedby={nameId}
						aria-expanded={
							declinePreference
								? declining === current.id
								: undefined
						}
						data-testid="call-knock-decline"
					/>
					<CallFab
						kind="answer"
						label={admitLabel ?? t('calls.knock.admit')}
						busy={isBusy}
						onClick={() => onAdmit(current.id)}
						aria-describedby={nameId}
						className={nudging ? 'call-knock-nudge' : undefined}
						data-nudge={nudging ? 'true' : undefined}
						data-testid="call-knock-admit"
					/>
				</Box>
			</Box>
			{/* Several waiting: page between them, or let all in. */}
			{several && (
				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						gap: 0.5,
						mt: 1.5,
						mx: -1,
						pt: 0.5,
						borderTop: `1px solid ${knockColors.outline}`
					}}
				>
					<Box sx={{ display: 'flex' }}>
						<IconButton
							onClick={turn(-1)}
							aria-label={t('calls.knock.previous')}
							sx={pagerButton}
							data-testid="call-knock-previous"
						>
							<ChevronLeftIcon aria-hidden="true" />
						</IconButton>
						<IconButton
							onClick={turn(1)}
							aria-label={t('calls.knock.next')}
							sx={pagerButton}
							data-testid="call-knock-next"
						>
							<ChevronRightIcon aria-hidden="true" />
						</IconButton>
					</Box>
					<Button
						variant="text"
						onClick={guard(onAdmitAll, isBusy)}
						aria-disabled={isBusy || undefined}
						startIcon={
							<PhoneIcon aria-hidden="true" focusable="false" />
						}
						sx={answerAction}
						data-testid="call-knock-admit-all"
					>
						{t('calls.knock.admitAll')}
					</Button>
				</Box>
			)}
			{/* Always there, so a screen reader announces the text when it
			    appears; empty, it takes no room. */}
			<Typography
				component="output"
				data-testid="call-knock-area-gone"
				sx={{
					'display': 'block',
					'fontSize': 14,
					'lineHeight': '20px',
					'&:not(:empty)': { mt: 1 }
				}}
			>
				{areaGone ? t('calls.knock.declineAreaGone') : ''}
			</Typography>
			{quickOnly && (
				<Button
					ref={replyRef}
					variant="text"
					onClick={() => {
						setReply(null);
						setReplying(quickOpen ? null : current.id);
					}}
					aria-expanded={quickOpen}
					aria-describedby={nameId}
					sx={{ ...textAction, mt: 1, mx: -1.5 }}
					data-testid="call-knock-quick-reply"
				>
					{t('calls.declineReply.label')}
				</Button>
			)}
			{(fullArea || quickOpen) && (
				<Box
					component="fieldset"
					aria-label={t('calls.knock.declineArea')}
					data-testid="call-knock-decline-area"
					sx={{
						display: 'flex',
						flexDirection: 'column',
						gap: 1.5,
						mt: quickOpen ? 0.5 : 1.5,
						mx: 0,
						mb: 0,
						p: 0,
						border: 0,
						minWidth: 0
					}}
				>
					{quickReplies && (
						<DeclineReplyPicker
							value={reply}
							onChange={setReply}
							nowMs={nowMs}
						/>
					)}
					{fullArea && (
						<>
							<OrisoTextField
								label={t('calls.knock.messageLabel')}
								placeholder={t(
									'calls.knock.messagePlaceholder'
								)}
								value={message}
								onChange={(event) =>
									setMessage(event.target.value)
								}
								multiline
								minRows={2}
								size="small"
								fullWidth
								helperText={t('calls.knock.messageHint')}
							/>
							{/* Frank, 8 Dec 2026: never ticked by default; the last
					    setting comes back. */}
							{emergencyNote && (
								<M3Checkbox
									checked={emergency}
									onChange={setEmergency}
									label={t('calls.knock.emergency')}
									dataCy="call-knock-emergency"
								/>
							)}
							<OptionStepper<QuietChoice>
								label={t('calls.knock.quietLabel')}
								hint={
									blockSupported
										? t('calls.knock.quietHint')
										: t('calls.knock.quietHintSilent')
								}
								value={choice}
								options={QUIET_CHOICES}
								format={quietLabel}
								step={stepQuietChoice}
								lessLabel={t('calls.knock.quietLess')}
								moreLabel={t('calls.knock.quietMore')}
								onChange={setChoice}
								custom={{
									label: t('calls.knock.quietCustom'),
									parse: (text) => {
										const minutes = Number(text);
										return Number.isInteger(minutes) &&
											minutes > 0
											? minutes
											: null;
									}
								}}
								fieldTestId="call-knock-quiet-value"
							/>
						</>
					)}
					<Box
						sx={{
							display: 'flex',
							flexWrap: 'wrap',
							justifyContent: 'flex-end',
							gap: 0.5,
							mx: -1
						}}
					>
						<Button
							variant="text"
							onClick={() => {
								const opener = quickOpen
									? replyRef
									: declineRef;
								setDeclining(null);
								setReplying(null);
								opener.current?.focus();
							}}
							sx={textAction}
							data-testid="call-knock-decline-cancel"
						>
							{t('calls.knock.declineCancel')}
						</Button>
						<Button
							variant="text"
							onClick={confirmDecline}
							aria-disabled={isBusy || undefined}
							startIcon={
								<PhoneIcon
									aria-hidden="true"
									focusable="false"
									className="call-knock-hangup-icon"
								/>
							}
							sx={hangupAction}
							data-testid="call-knock-decline-confirm"
						>
							{t('calls.knock.declineConfirm')}
						</Button>
					</Box>
				</Box>
			)}
		</Box>
	);
};
