import * as React from 'react';
import { useTranslation } from 'react-i18next';
import ButtonBase from '@mui/material/ButtonBase';
import ClickAwayListener from '@mui/material/ClickAwayListener';
import Popper from '@mui/material/Popper';
import LockIcon from '@mui/icons-material/Lock';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import OpenWithIcon from '@mui/icons-material/OpenWith';
import GroupsIcon from '@mui/icons-material/Groups';
import PersonIcon from '@mui/icons-material/Person';
import { UserAvatar } from '../../message/UserAvatar';
import {
	ChatMenuDropdown,
	ChatMenuDropdownItem
} from '../../chatMenuDropdown/ChatMenuDropdown';
import type { CallParty } from '../callParty';
import { ReactComponent as MicOffIcon } from '../../../resources/img/icons/audio-off.svg';
import { ReactComponent as HangUpIcon } from '../../../resources/img/icons/call.svg';
import { ReactComponent as MaximizeIcon } from '../../../resources/img/icons/maximize-content.svg';
import { ReactComponent as CameraOnIcon } from '../../../resources/img/icons/camera-on.svg';
import { ReactComponent as CameraOffIcon } from '../../../resources/img/icons/camera-off.svg';
import { CallSurfaceLayer } from './CallSurfaceLayer';
import { useRegisterFloatingSurface } from '../../floatingSurfaces/floatingSurfaces';
import { useDockMove } from './useDockMove';
import { CallFab } from '../callFab/CallFab';
import './callStates.scss';

export interface MinimizedCallDockProps {
	/**
	 * The other person in a one-to-one call, as `callPartyOf` names them.
	 * Without an avatar (a group, somebody unknown) a neutral glyph stands in.
	 */
	party: Pick<CallParty, 'name'> & Partial<Pick<CallParty, 'avatar'>>;
	/** A group call: the neutral glyph shows a group. */
	isGroup?: boolean;
	/** Seconds since the call began; the caller owns the clock. */
	elapsedSeconds: number;
	isMuted: boolean;
	/** A video call; only then does the menu offer the camera. */
	isVideo?: boolean;
	isCameraOff?: boolean;
	/** The other person is speaking right now. */
	isSpeaking?: boolean;
	onToggleMute: () => void;
	onToggleCamera?: () => void;
	onHangUp: () => void;
	onExpand: () => void;
	/** Take keyboard focus when it appears, e.g. after minimizing the call. */
	autoFocus?: boolean;
	/** Without an avatar: an icon in place of the neutral glyph (e.g. Carimat). */
	avatarIcon?: React.ReactNode;
	/** Product-tour anchors (`data-tour-target`) of the dock and its way back. */
	tourTarget?: string;
	expandTourTarget?: string;
	/**
	 * The call this dock belongs to (#2908): where it was moved is kept for
	 * this key for the browser tab. Without one it is kept only while shown.
	 */
	positionKey?: string;
}

/** The bubble's controls fold away after this long without input. */
const CONTROLS_IDLE_MS = 5000;
const CONTROL_SIZE = 44;
const CONTROL_GAP = 8;
/** The gap between the bubble and its controls, and to the screen edge. */
const CONTROLS_OFFSET = 16;
const SCREEN_MARGIN = 12;

type ControlsSide = 'above' | 'below' | 'start' | 'end';

/**
 * Where the bubble's controls open: above it, else below it, else (a
 * phone on its side, a keyboard open) in a row beside it, towards the
 * middle of the screen, wrapping where the row is wider than the room
 * left (`controlsRoomBeside`). Never off the screen.
 */
export const controlsSideFor = (
	bubble: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>,
	viewport: { width: number; height: number },
	count: number
): ControlsSide => {
	const needed =
		count * CONTROL_SIZE + (count - 1) * CONTROL_GAP + CONTROLS_OFFSET;
	if (bubble.top - SCREEN_MARGIN >= needed) return 'above';
	if (viewport.height - bubble.bottom - SCREEN_MARGIN >= needed)
		return 'below';
	return (bubble.left + bubble.right) / 2 > viewport.width / 2
		? 'start'
		: 'end';
};

/** The px left beside the bubble for a row of controls. */
export const controlsRoomBeside = (
	bubble: Pick<DOMRect, 'left' | 'right'>,
	viewportWidth: number,
	side: 'start' | 'end'
): number =>
	Math.max(
		CONTROL_SIZE,
		side === 'end'
			? viewportWidth - bubble.right - CONTROLS_OFFSET - SCREEN_MARGIN
			: bubble.left - CONTROLS_OFFSET - SCREEN_MARGIN
	);
/** The avatar fills the 64 px bubble, less its 2 px ring. */
const BUBBLE_AVATAR = 60;

/** `m:ss`, or `h:mm:ss` past the hour, as the call card shows a duration. */
export const formatCallDuration = (totalSeconds: number): string => {
	const s = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(s / 3600);
	const minutes = Math.floor((s % 3600) / 60);
	const seconds = String(s % 60).padStart(2, '0');
	return hours
		? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
		: `${minutes}:${seconds}`;
};

/**
 * The running call, put aside (FE#1904): who, how long, mute, back to full
 * size, a menu, hang up. The menu holds what the host can still steer from
 * outside the call — Element Call takes mute, camera, layout and hangup from
 * its host, nothing else — and, on the narrowest phones, the way back.
 */
export const MinimizedCallDock: React.FC<MinimizedCallDockProps> = ({
	party,
	isGroup,
	elapsedSeconds,
	isMuted,
	isVideo = false,
	isCameraOff = false,
	isSpeaking = false,
	onToggleMute,
	onToggleCamera,
	onHangUp,
	onExpand,
	autoFocus = false,
	tourTarget,
	expandTourTarget,
	avatarIcon,
	positionKey
}) => {
	const { t } = useTranslation();
	useRegisterFloatingSurface('call-dock');
	const duration = formatCallDuration(elapsedSeconds);
	const menuId = React.useId();
	const [menuAnchor, setMenuAnchor] = React.useState<HTMLElement | null>(
		null
	);
	const menuButtonRef = React.useRef<HTMLButtonElement>(null);
	const dockRef = React.useRef<HTMLElement>(null);
	const menuRef = React.useRef<HTMLDivElement | null>(null);
	const expandRef = React.useRef<HTMLButtonElement>(null);
	const move = useDockMove(dockRef, positionKey);

	// Focus lands on the way back; where that sits in the menu, on ⋮.
	React.useEffect(() => {
		if (!autoFocus) return;
		const expand = expandRef.current;
		const target = move.bubble
			? move.gripProps.ref.current
			: expand && getComputedStyle(expand).display !== 'none'
				? expand
				: menuButtonRef.current;
		target?.focus();
		// Only on mount: the dock appears, focus follows once.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	// Back to ⋮ after an item, so a keyboard user keeps their place in the dock.
	const closeMenu = (restoreFocus = false) => {
		setMenuAnchor(null);
		if (restoreFocus) menuButtonRef.current?.focus();
	};
	// Popper mounts the menu after this render; focus its first item then.
	const attachMenu = React.useCallback((node: HTMLDivElement | null) => {
		menuRef.current = node;
		node?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
	}, []);

	const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const items = Array.from(
			menuRef.current?.querySelectorAll<HTMLElement>(
				'[role="menuitem"]'
			) ?? []
		);
		const at = items.indexOf(document.activeElement as HTMLElement);
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			items[(at + step + items.length) % items.length]?.focus();
		} else if (event.key === 'Escape' || event.key === 'Tab') {
			event.preventDefault();
			closeMenu();
			menuButtonRef.current?.focus();
		}
	};

	// ── The phone's bubble (FE#2926, variant A) ─────────────────────────
	const [controlsOpen, setControlsOpen] = React.useState(false);
	// Opened by keyboard or a screen reader: focus goes in.
	const [openedByKey, setOpenedByKey] = React.useState(false);
	// A key was used while open: no timer takes the controls away from a
	// keyboard user (WCAG 2.2.1). A tap that focuses a button is no key.
	const [keyUsed, setKeyUsed] = React.useState(false);
	const [controlsSide, setControlsSide] =
		React.useState<ControlsSide>('above');
	// Beside the bubble: the px the row may take before it would leave the
	// screen; it wraps into a second row past that.
	const [controlsRoom, setControlsRoom] = React.useState<number>();
	const controlsId = React.useId();
	const moveHintId = React.useId();
	const controlsRef = React.useRef<HTMLFieldSetElement>(null);
	const [lastInput, setLastInput] = React.useState(0);
	const bubbleOnPhone = move.bubble;
	// Back on a desktop: the pill has no bubble controls to keep open.
	if (!bubbleOnPhone && controlsOpen) setControlsOpen(false);
	// A drag takes the bubble away from its controls: they fold away
	// rather than ride along off the screen.
	if (move.held && !move.moveMode && controlsOpen) setControlsOpen(false);
	const controlCount = isVideo && onToggleCamera ? 5 : 4;
	const closeControls = (restoreFocus = false) => {
		setControlsOpen(false);
		if (restoreFocus) move.gripProps.ref.current?.focus();
	};
	const openControls = (byKey: boolean) => {
		const rect = dockRef.current?.getBoundingClientRect();
		const side = rect
			? controlsSideFor(
					rect,
					{ width: window.innerWidth, height: window.innerHeight },
					controlCount
				)
			: 'above';
		setControlsSide(side);
		setControlsRoom(
			rect && (side === 'start' || side === 'end')
				? controlsRoomBeside(rect, window.innerWidth, side)
				: undefined
		);
		setOpenedByKey(byKey);
		setKeyUsed(byKey);
		setLastInput(Date.now());
		setControlsOpen(true);
	};
	React.useLayoutEffect(() => {
		if (controlsOpen && openedByKey)
			controlsRef.current?.querySelector<HTMLElement>('button')?.focus();
	}, [controlsOpen, openedByKey]);
	// Left alone for 5 s after a tap, the controls fold away.
	React.useEffect(() => {
		if (!controlsOpen || keyUsed) return;
		const timer = window.setTimeout(
			() => setControlsOpen(false),
			CONTROLS_IDLE_MS
		);
		return () => window.clearTimeout(timer);
	}, [controlsOpen, keyUsed, lastInput]);
	// While open: any key marks a keyboard user; Escape (from the bubble or
	// a control) folds the controls back onto the bubble; focus leaving the
	// dock (Tab past the last control) folds them too.
	React.useEffect(() => {
		const dock = dockRef.current;
		if (!controlsOpen || !dock) return;
		const onKeyDown = (event: KeyboardEvent) => {
			setKeyUsed(true);
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			setControlsOpen(false);
			move.gripProps.ref.current?.focus();
		};
		const onFocusOut = (event: FocusEvent) => {
			const next = event.relatedTarget;
			if (next instanceof Node && !dock.contains(next))
				setControlsOpen(false);
		};
		dock.addEventListener('keydown', onKeyDown);
		dock.addEventListener('focusout', onFocusOut);
		return () => {
			dock.removeEventListener('keydown', onKeyDown);
			dock.removeEventListener('focusout', onFocusOut);
		};
	}, [controlsOpen, move.gripProps.ref]);

	const onBubbleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
		// The release of a drag is no tap.
		if (event.detail > 0 && move.consumeDrag()) return;
		// In the move mode a tap (or a screen reader's activation) puts it
		// down: a phone has no arrow keys or Enter to end it.
		if (move.moveMode) {
			move.putDown();
			return;
		}
		if (controlsOpen) closeControls();
		else openControls(event.detail === 0);
	};
	const onBubbleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		if (move.moveMode) move.gripProps.onKeyDown(event);
	};
	const onBubbleKeyUp = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		if (move.moveMode) move.gripProps.onKeyUp(event);
	};
	// A tap on the bubble is its own toggle, not a tap "away" (a touch
	// screen's touchend comes before the click and would reopen them).
	const onClickAway = (event: MouseEvent | TouchEvent) => {
		const target = event.target;
		if (
			target instanceof Node &&
			move.gripProps.ref.current?.contains(target)
		)
			return;
		closeControls();
	};

	const bubbleView = (
		<>
			<button
				type="button"
				ref={move.gripProps.ref}
				className="minimized-call-dock__bubble"
				aria-label={t(
					isMuted
						? 'calls.states.bubbleMuted'
						: 'calls.states.bubble',
					{ name: party.name, duration }
				)}
				aria-expanded={controlsOpen}
				aria-describedby={move.moveMode ? moveHintId : undefined}
				aria-controls={controlsOpen ? controlsId : undefined}
				onPointerDown={move.gripProps.onPointerDown}
				onPointerMove={move.gripProps.onPointerMove}
				onPointerUp={move.gripProps.onPointerUp}
				onPointerCancel={move.gripProps.onPointerCancel}
				onKeyDown={onBubbleKeyDown}
				onKeyUp={onBubbleKeyUp}
				onBlur={move.gripProps.onBlur}
				onClick={onBubbleClick}
			>
				<span
					className="minimized-call-dock__avatar"
					aria-hidden="true"
				>
					{party.avatar ? (
						<UserAvatar {...party.avatar} size={BUBBLE_AVATAR} />
					) : (
						<span className="minimized-call-dock__glyph">
							{avatarIcon ??
								(isGroup ? <GroupsIcon /> : <PersonIcon />)}
						</span>
					)}
				</span>
				<span className="minimized-call-dock__time" aria-hidden="true">
					{isMuted && <MicOffIcon aria-hidden="true" />}
					{duration}
				</span>
			</button>
			{controlsOpen && (
				<ClickAwayListener onClickAway={onClickAway}>
					<fieldset
						ref={controlsRef}
						id={controlsId}
						aria-label={t('calls.states.bubbleControls')}
						className="minimized-call-dock__controls"
						// SAFETY: React's CSSProperties has no index for custom
						// properties; the object holds only --call-controls-room.
						style={
							controlsRoom === undefined
								? undefined
								: ({
										'--call-controls-room': `${controlsRoom}px`
									} as React.CSSProperties)
						}
					>
						<CallFab
							kind="neutral"
							label={t('calls.mute')}
							aria-pressed={isMuted}
							icon={<MicOffIcon aria-hidden="true" />}
							onClick={() => {
								setLastInput(Date.now());
								onToggleMute();
							}}
						/>
						{isVideo && onToggleCamera && (
							<CallFab
								kind="neutral"
								label={
									isCameraOff
										? t('calls.turnOnVideo')
										: t('calls.turnOffVideo')
								}
								icon={
									isCameraOff ? (
										<CameraOnIcon aria-hidden="true" />
									) : (
										<CameraOffIcon aria-hidden="true" />
									)
								}
								onClick={() => {
									setLastInput(Date.now());
									onToggleCamera();
								}}
							/>
						)}
						<CallFab
							kind="neutral"
							label={t('calls.states.backToCall')}
							icon={<MaximizeIcon aria-hidden="true" />}
							data-tour-target={expandTourTarget}
							onClick={() => {
								closeControls();
								onExpand();
							}}
						/>
						<CallFab
							kind="neutral"
							label={t('calls.states.move')}
							icon={<OpenWithIcon aria-hidden="true" />}
							onClick={() => {
								closeControls();
								move.startMoveMode();
							}}
						/>
						<CallFab
							kind="hangup"
							label={t('calls.endCall')}
							onClick={() => {
								closeControls();
								onHangUp();
							}}
						/>
					</fieldset>
				</ClickAwayListener>
			)}
			{move.moveMode && (
				<span id={moveHintId} className="call-visually-hidden">
					{t('calls.states.moveHint')}
				</span>
			)}
		</>
	);

	return (
		<CallSurfaceLayer>
			<section
				ref={dockRef}
				className={`minimized-call-dock${move.bubble ? ' minimized-call-dock--bubble' : ''}`}
				data-controls={
					move.bubble && controlsOpen ? controlsSide : undefined
				}
				aria-label={t('calls.states.dockLabel', { name: party.name })}
				data-speaking={isSpeaking ? 'true' : undefined}
				data-dragging={move.held ? 'true' : undefined}
				data-tour-target={tourTarget}
				data-placed={move.placement ? 'true' : undefined}
				data-edge={move.placement?.edge}
				// SAFETY: React's CSSProperties has no index for custom
				// properties; the object holds only the two --dock-* values.
				style={
					move.placement
						? ({
								'--dock-inset': `${move.placement.inset}px`,
								'--dock-y': `${move.placement.y}px`
							} as React.CSSProperties)
						: undefined
				}
			>
				{move.bubble ? (
					bubbleView
				) : (
					<>
						<ButtonBase
							className="minimized-call-dock__grip"
							aria-label={t('calls.states.moveGrip')}
							title={t('calls.states.moveGrip')}
							disableRipple
							{...move.gripProps}
						>
							<span
								className="minimized-call-dock__grip-pill"
								aria-hidden="true"
							/>
						</ButtonBase>
						<div className="minimized-call-dock__who">
							<span className="minimized-call-dock__avatar">
								{party.avatar ? (
									<UserAvatar {...party.avatar} size={40} />
								) : (
									<span className="minimized-call-dock__glyph">
										{avatarIcon ??
											(isGroup ? (
												<GroupsIcon />
											) : (
												<PersonIcon />
											))}
									</span>
								)}
							</span>
							<span className="minimized-call-dock__text">
								<span
									className="minimized-call-dock__name"
									title={party.name}
								>
									{party.name}
								</span>
								<span className="minimized-call-dock__meta">
									{isSpeaking ? (
										<span
											className="minimized-call-dock__bars"
											aria-hidden="true"
										>
											<span />
											<span />
											<span />
										</span>
									) : (
										<LockIcon aria-hidden="true" />
									)}
									<span>{duration}</span>
								</span>
							</span>
						</div>
					</>
				)}
				<span className="call-visually-hidden" aria-live="polite">
					{isSpeaking
						? t('calls.states.speaking', { name: party.name })
						: ''}
				</span>
				<span className="call-visually-hidden" aria-live="polite">
					{move.announcement === 'moving'
						? t('calls.states.moveHint')
						: move.announcement === 'placed'
							? t('calls.states.placed')
							: ''}
				</span>

				{!move.bubble && (
					<>
						<ButtonBase
							className={`call-icon-button${isMuted ? ' call-icon-button--off' : ''}`}
							onClick={onToggleMute}
							aria-pressed={isMuted}
							aria-label={t('calls.mute')}
						>
							{/* One glyph, filled when muted, as in the call's control bar. */}
							<MicOffIcon aria-hidden="true" />
						</ButtonBase>
						<ButtonBase
							className="call-icon-button minimized-call-dock__expand"
							ref={expandRef}
							onClick={onExpand}
							aria-label={t('calls.states.backToCall')}
							data-tour-target={expandTourTarget}
						>
							<MaximizeIcon aria-hidden="true" />
						</ButtonBase>
						<ButtonBase
							className="call-icon-button"
							ref={menuButtonRef}
							onClick={(event) =>
								setMenuAnchor(
									menuAnchor ? null : event.currentTarget
								)
							}
							aria-label={t('calls.moreOptions')}
							aria-haspopup="menu"
							aria-expanded={menuAnchor ? true : undefined}
							aria-controls={menuAnchor ? menuId : undefined}
						>
							<MoreVertIcon aria-hidden="true" />
						</ButtonBase>
						{/*
						 * Not MUI's modal `Menu`: that hides the rest of the page from
						 * assistive technology while open, the dock included. A call menu
						 * is a popover beside a call that keeps running.
						 */}
						<Popper
							open={!!menuAnchor}
							// Anchored to the pill, not the button: right edges line up,
							// and the menu never lies over the name it belongs to.
							anchorEl={menuAnchor ? dockRef.current : null}
							placement="top-end"
							modifiers={[
								{ name: 'offset', options: { offset: [0, 8] } }
							]}
							className="call-dock-menu-popper"
						>
							<ClickAwayListener onClickAway={() => closeMenu()}>
								{/* The app's shared menu atoms, as every other menu. */}
								<ChatMenuDropdown
									ref={attachMenu}
									id={menuId}
									role="menu"
									density="compact"
									ariaLabel={t('calls.moreOptions')}
									className="call-dock-menu"
									onKeyDown={onMenuKeyDown}
								>
									{isVideo && onToggleCamera && (
										<ChatMenuDropdownItem
											role="menuitem"
											tabIndex={-1}
											icon={
												isCameraOff ? (
													<CameraOnIcon aria-hidden="true" />
												) : (
													<CameraOffIcon aria-hidden="true" />
												)
											}
											title={
												isCameraOff
													? t('calls.turnOnVideo')
													: t('calls.turnOffVideo')
											}
											description={t(
												'calls.states.cameraHint'
											)}
											onClick={() => {
												closeMenu(true);
												onToggleCamera();
											}}
										/>
									)}
									<ChatMenuDropdownItem
										role="menuitem"
										tabIndex={-1}
										icon={
											<MaximizeIcon aria-hidden="true" />
										}
										title={t('calls.states.backToCall')}
										onClick={() => {
											closeMenu();
											onExpand();
										}}
									/>
									<ChatMenuDropdownItem
										role="menuitem"
										tabIndex={-1}
										icon={
											<OpenWithIcon aria-hidden="true" />
										}
										title={t('calls.states.move')}
										description={t(
											'calls.states.moveMenuHint'
										)}
										onClick={() => {
											closeMenu();
											move.startMoveMode();
										}}
									/>
								</ChatMenuDropdown>
							</ClickAwayListener>
						</Popper>
						<ButtonBase
							className="call-fab call-fab--hangup call-fab--bar"
							onClick={onHangUp}
							aria-label={t('calls.endCall')}
						>
							<HangUpIcon aria-hidden="true" />
						</ButtonBase>
					</>
				)}
			</section>
		</CallSurfaceLayer>
	);
};
