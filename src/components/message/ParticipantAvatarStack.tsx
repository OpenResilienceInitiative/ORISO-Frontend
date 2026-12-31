/**
 * Participant avatar stack — the Figma "Avatar Group" of the room header
 * (1320:38281 → Room Header All), shared by the session header and the
 * side-panel header so both stack the same `MessageAvatar` atom the chat
 * bubbles use (animal for the advice seeker, monogram / photo for
 * counsellors).
 *
 * Every avatar is focusable and carries its display name as a tooltip
 * (hover and keyboard focus); the tail beyond four folds into "+N"
 * (ORISO-Frontend#1193). Order and overflow come from `participantStack.ts`.
 */
import * as React from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { personAvatarChoiceOf } from '../../utils/avatarChoice';
import { MessageAvatar } from './MessageAvatar';
import {
	formatOverflowCount,
	resolveParticipantStack,
	STACK_MAX_VISIBLE,
	HEADER_STACK_MAX_VISIBLE,
	STACK_AVATAR_SIZE,
	STACK_OVERLAP,
	HEADER_STACK_AVATAR_SIZE,
	HEADER_STACK_OVERLAP,
	type ParticipantStackOrder,
	type StackParticipant
} from './participantStack';
import './participantAvatarStack.styles.scss';

export interface ParticipantAvatarStackProps {
	'participants': StackParticipant[];
	/** Full count when the API returns only a privacy-limited preview. */
	'participantCount'?: number;
	/** Avatar diameter. Existing card consumers retain their explicit size. */
	'size'?: number;
	/** Overlap between avatars; header and card geometry are independent. */
	'overlap'?: number;
	'maxVisible'?: number;
	/** `given` keeps the caller's order (supervision row: counsellor first). */
	'order'?: ParticipantStackOrder;
	/**
	 * How the "+N" folds in. `pill` (default, headers) is a static chip;
	 * `badge` sits on the last avatar and `bubble` is a grey speech bubble
	 * beside the stack — both open the list of the folded people on click.
	 */
	'overflowStyle'?: 'pill' | 'badge' | 'bubble';
	/**
	 * One more member before the people, e.g. the upcoming-appointment clock
	 * (ADR-021). First, so a "+N" badge stays on the last avatar.
	 */
	'leading'?: React.ReactNode;
	'className'?: string;
	'data-cy'?: string;
	/** Product-tour anchor on the list (the Teamberatung tour). */
	'tourTarget'?: string;
}

/** Legacy 40px geometry remains the default; headers opt into HEADER_STACK_PROPS. */
export { STACK_AVATAR_SIZE, STACK_OVERLAP } from './participantStack';
export const STACK_PILL_OVERLAP = 8;
export const STACK_TITLE_INSET = 6;
/** Legacy/default step (40 − 12); current headers opt into HEADER_STACK_PROPS. */
export const STACK_STEP = STACK_AVATAR_SIZE - STACK_OVERLAP;
export const stackStepFor = (size: number, overlap = STACK_OVERLAP) =>
	Math.max(0, size - overlap);

/**
 * Current header geometry; never apply this preset to list cards. Every room
 * header folds like the session-list card: three faces + a "+N" badge.
 */
export const HEADER_STACK_PROPS = {
	size: HEADER_STACK_AVATAR_SIZE,
	overlap: HEADER_STACK_OVERLAP,
	maxVisible: HEADER_STACK_MAX_VISIBLE,
	overflowStyle: 'badge'
} as const;

const OVERFLOW_PANEL_WIDTH = 240;
const VIEWPORT_INSET = 8;
const PANEL_GAP = 8;

/**
 * Where the list of folded participants opens: below the badge, or above it
 * when it would run past the bottom of the window and fits above. When it
 * fits neither way it takes the larger side and shrinks to it (the list
 * scrolls inside). Kept `VIEWPORT_INSET` from the window's edges.
 */
export const overflowPanelPosition = (
	anchor: Pick<DOMRect, 'top' | 'bottom' | 'left'>,
	panelHeight: number,
	viewport: { width: number; height: number }
): { top: number; left: number; maxHeight?: number } => {
	const below = anchor.bottom + PANEL_GAP;
	const roomBelow = viewport.height - VIEWPORT_INSET - below;
	const roomAbove = anchor.top - PANEL_GAP - VIEWPORT_INSET;
	const left = Math.max(
		VIEWPORT_INSET,
		Math.min(
			anchor.left - 12,
			viewport.width - OVERFLOW_PANEL_WIDTH - VIEWPORT_INSET
		)
	);
	if (panelHeight <= roomBelow) return { top: below, left };
	if (panelHeight <= roomAbove)
		return { top: anchor.top - PANEL_GAP - panelHeight, left };
	return roomAbove > roomBelow
		? { top: VIEWPORT_INSET, left, maxHeight: roomAbove }
		: { top: below, left, maxHeight: roomBelow };
};

export const ParticipantAvatarStack = ({
	participants,
	participantCount,
	size = STACK_AVATAR_SIZE,
	overlap = STACK_OVERLAP,
	maxVisible = STACK_MAX_VISIBLE,
	order = 'activity',
	overflowStyle = 'pill',
	leading,
	className,
	'data-cy': dataCy = 'participant-stack',
	tourTarget
}: ParticipantAvatarStackProps) => {
	const { t: translate } = useTranslation();
	const tipIdBase = useId();
	// Track hover and focus independently; Escape dismisses either without moving focus.
	const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
	const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
	const [dismissed, setDismissed] = useState(false);
	const activeIndex = hoveredIndex ?? focusedIndex;
	const openIndex = dismissed ? null : activeIndex;
	useEffect(() => {
		if (openIndex === null) return;
		const dismiss = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setDismissed(true);
		};
		document.addEventListener('keydown', dismiss);
		return () => document.removeEventListener('keydown', dismiss);
	}, [openIndex]);
	const {
		visible,
		overflow: folded,
		hidden
	} = resolveParticipantStack(participants, maxVisible, order);

	const overflow = Math.max(folded, (participantCount ?? 0) - visible.length);
	if (visible.length === 0 && overflow === 0) {
		return null;
	}

	// FE#2344: a person shown with a role is announced with it.
	const personLabel = (participant: StackParticipant) =>
		participant.roleLabel
			? `${participant.displayName}, ${participant.roleLabel}`
			: participant.displayName;
	const hasRoles = participants.some((p) => p.roleLabel);
	const names = participants.filter((p) => p.displayName).map(personLabel);
	const overflowLabel = translate('chatStage.participants.more', {
		count: overflow,
		defaultValue: '{{count}} weitere Teilnehmende'
	});

	return (
		<ul
			className={[
				'participantStack',
				overflow > 0 && 'participantStack--overflow',
				overflow > 0 &&
					overflowStyle !== 'pill' &&
					`participantStack--${overflowStyle}`,
				className
			]
				.filter(Boolean)
				.join(' ')}
			style={
				{
					'--participant-size': `${size}px`,
					'--participant-step': `${stackStepFor(size, overlap)}px`
				} as React.CSSProperties
			}
			aria-label={translate('chatStage.participants.label', {
				names: names.join(hasRoles ? '; ' : ', '),
				defaultValue: 'Teilnehmende: {{names}}'
			})}
			data-cy={dataCy}
			data-tour-target={tourTarget}
		>
			{leading && (
				<li
					className="participantStack__item participantStack__item--leading"
					style={{ zIndex: visible.length + 1 }}
				>
					{leading}
				</li>
			)}
			{visible.map((participant, index) => {
				const tipId = `${tipIdBase}-${index}`;
				return (
					<li
						key={participant.userId}
						className="participantStack__item"
						style={{
							zIndex:
								activeIndex === index
									? visible.length + 1
									: visible.length - index
						}}
						data-open={openIndex === index ? 'true' : 'false'}
						onMouseEnter={() => {
							setHoveredIndex(index);
							setDismissed(false);
						}}
						onMouseLeave={() =>
							setHoveredIndex((current) =>
								current === index ? null : current
							)
						}
						onFocus={() => {
							setFocusedIndex(index);
							setDismissed(false);
						}}
						onBlur={() =>
							setFocusedIndex((current) =>
								current === index ? null : current
							)
						}
					>
						<span
							className="participantStack__avatar"
							role="img"
							tabIndex={0}
							aria-label={personLabel(participant)}
							aria-describedby={
								openIndex === index ? tipId : undefined
							}
							data-cy="participant-avatar"
							data-user-id={participant.userId}
						>
							<MessageAvatar
								isGroup={!participant.isAsker}
								isSystemNotification={false}
								userId={participant.userId}
								username={
									participant.username ??
									participant.displayName
								}
								displayName={participant.displayName}
								firstName={participant.firstName}
								lastName={participant.lastName}
								choice={personAvatarChoiceOf(
									participant,
									Boolean(participant.isCounsellor)
								)}
								size={size}
							/>
						</span>
						<span
							role="tooltip"
							aria-hidden={openIndex !== index}
							id={tipId}
							className="participantStack__tip"
							data-cy="participant-tooltip"
						>
							{participant.displayName}
							{participant.roleLabel && (
								<span
									className="participantStack__tipRole"
									data-cy="participant-tooltip-role"
								>
									{participant.roleLabel}
								</span>
							)}
						</span>
					</li>
				);
			})}
			{overflow > 0 && (
				<li
					className="participantStack__item participantStack__item--overflow"
					style={{
						// Above the hovered avatar too, which it overlaps.
						zIndex:
							overflowStyle === 'badge' ? visible.length + 2 : 0
					}}
				>
					{overflowStyle === 'pill' || overflow > hidden.length ? (
						<span
							className="participantStack__overflow"
							role="img"
							title={overflowLabel}
							aria-label={overflowLabel}
							data-cy="participant-overflow"
						>
							+{overflow}
						</span>
					) : (
						<OverflowList
							count={overflow}
							label={overflowLabel}
							hidden={hidden}
						/>
					)}
				</li>
			)}
		</ul>
	);
};

export default ParticipantAvatarStack;

/**
 * The "+N" as a button: opens the folded people in a list under it. Rendered
 * in a portal (the card clips its children) and cut off from the card's own
 * click and key handling, so opening it never selects the conversation.
 */
const OverflowList = ({
	count,
	label,
	hidden
}: {
	count: number;
	label: string;
	hidden: StackParticipant[];
}) => {
	const { t: translate } = useTranslation();
	const [open, setOpen] = useState(false);
	const [anchor, setAnchor] = useState<DOMRect | null>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const panelId = useId();
	const [panelHeight, setPanelHeight] = useState(0);
	// Measured before paint, so a list that opens upwards never flashes below.
	useLayoutEffect(() => {
		if (open) setPanelHeight(panelRef.current?.offsetHeight ?? 0);
	}, [open, hidden.length]);

	useEffect(() => {
		if (!open) return;
		// Keyboard users land in the list; Escape there brings them back.
		panelRef.current?.focus();
		// Scroll and resize remove the focused list: hand focus back to the
		// badge. An outside click keeps the focus it moved to.
		const close = () => {
			const hadFocus = panelRef.current?.contains(document.activeElement);
			setOpen(false);
			if (hadFocus) buttonRef.current?.focus();
		};
		// Scrolling the list itself must not close it (long lists scroll).
		const closeOnScroll = (event: Event) => {
			const target = event.target;
			if (target instanceof Node && panelRef.current?.contains(target))
				return;
			close();
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.stopPropagation();
			setOpen(false);
			buttonRef.current?.focus();
		};
		const onPointer = (event: MouseEvent) => {
			const target = event.target as Node;
			if (
				panelRef.current?.contains(target) ||
				buttonRef.current?.contains(target)
			)
				return;
			setOpen(false);
		};
		document.addEventListener('keydown', onKey);
		document.addEventListener('mousedown', onPointer);
		window.addEventListener('resize', close);
		window.addEventListener('scroll', closeOnScroll, true);
		return () => {
			document.removeEventListener('keydown', onKey);
			document.removeEventListener('mousedown', onPointer);
			window.removeEventListener('resize', close);
			window.removeEventListener('scroll', closeOnScroll, true);
		};
	}, [open]);

	const stop = (event: React.SyntheticEvent) => event.stopPropagation();
	const onPanelKey = (event: React.KeyboardEvent) => {
		event.stopPropagation();
		// Escape closes; Tab closes too and continues from the badge, since
		// the portal sits at the end of the document.
		if (event.key !== 'Escape' && event.key !== 'Tab') return;
		setOpen(false);
		buttonRef.current?.focus();
	};
	const toggle = (event: React.MouseEvent) => {
		event.stopPropagation();
		// Inside a link (the group header's member view) the badge opens
		// its own list and must not follow the link.
		event.preventDefault();
		setAnchor(buttonRef.current?.getBoundingClientRect() ?? null);
		setOpen((value) => !value);
	};
	const title = translate('chatStage.participants.moreList', {
		count,
		defaultValue: 'Weitere Beteiligte ({{count}})'
	});

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				className="participantStack__overflow participantStack__overflow--button"
				aria-label={label}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-controls={open ? panelId : undefined}
				data-cy="participant-overflow"
				onClick={toggle}
				onKeyDown={(event) => {
					if (event.key === 'Enter' || event.key === ' ')
						event.stopPropagation();
				}}
			>
				{formatOverflowCount(count)}
			</button>
			{open &&
				anchor &&
				createPortal(
					<div
						ref={panelRef}
						id={panelId}
						role="dialog"
						tabIndex={-1}
						aria-label={title}
						className="participantStack__list"
						data-cy="participant-overflow-list"
						style={overflowPanelPosition(anchor, panelHeight, {
							width: window.innerWidth,
							height: window.innerHeight
						})}
						onClick={stop}
						onKeyDown={onPanelKey}
						onMouseDown={stop}
					>
						<p className="participantStack__listTitle">{title}</p>
						<ul className="participantStack__listItems">
							{hidden.map((participant) => (
								<li
									key={participant.userId}
									className="participantStack__listItem"
								>
									<MessageAvatar
										isGroup={!participant.isAsker}
										isSystemNotification={false}
										userId={participant.userId}
										username={
											participant.username ??
											participant.displayName
										}
										displayName={participant.displayName}
										firstName={participant.firstName}
										lastName={participant.lastName}
										choice={personAvatarChoiceOf(
											participant,
											Boolean(participant.isCounsellor)
										)}
										size={32}
									/>
									<span>{participant.displayName}</span>
								</li>
							))}
						</ul>
					</div>,
					document.body
				)}
		</>
	);
};
