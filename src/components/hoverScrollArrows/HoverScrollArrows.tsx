import * as React from 'react';
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { Box, ButtonBase, SxProps, Theme } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { useTranslation } from 'react-i18next';
import { orisoInputColors } from '../form/orisoInputDesign';
import { ReactComponent as ArrowLeftIcon } from '../../resources/img/icons/arrow-left.svg';
import { ReactComponent as ArrowRightIcon } from '../../resources/img/icons/arrow-right.svg';

/** -1 = towards the start (left), 1 = towards the end (right). */
export type ScrollDirection = -1 | 1;

export interface HoverScrollArrowsProps {
	/** The horizontally scrolling element the arrows move. */
	'targetRef': React.RefObject<HTMLElement | null>;
	/** The scroll container itself, rendered inside the wrapper. */
	'children': React.ReactNode;
	/**
	 * Move one step. Default: scroll to the next (or previous) snap
	 * position of the container's children. An owner that tracks its own
	 * position (e.g. carousel dots) hands in its own step so both agree.
	 */
	'onStep'?: (direction: ScrollDirection) => void;
	/**
	 * The scrollLeft positions one step can land on. Default: `snapTargets`.
	 * An owner with its own `onStep` hands in the targets that step uses, so
	 * an arrow exists exactly when its step can move.
	 */
	'targets'?: (track: HTMLElement) => number[];
	/**
	 * Minimum distance from an edge, in px, at which the pointer reveals that
	 * edge's arrow. The zone grows to a third of a card, and to all of a card
	 * the edge cuts off (see `edgeZoneWidth`).
	 */
	'edgeZone'?: number;
	/**
	 * Space the start arrow keeps from the left edge, e.g. for a sticky
	 * first column the content scrolls under (`overlay` only).
	 */
	'startInset'?: number;
	/**
	 * `overlay` (default): desktop-only arrows that fade in over the row's
	 * edges on hover. `below`: always-visible round buttons under the row,
	 * for touch screens too (Figma 7633-34734, "Create New Conversation");
	 * shown while the row overflows, disabled at either end.
	 */
	'placement'?: 'overlay' | 'below';
	/**
	 * `overlay` only: the round buttons alone, without the translucent strip
	 * behind them. For slim rows such as the filter icons, where the strip's
	 * square ends looked hard (Frank 2026-11-30).
	 */
	'bare'?: boolean;
	/** Accessible names; default "scroll previous / next". */
	'labels'?: { previous: string; next: string };
	'className'?: string;
	'data-cy'?: string;
	'sx'?: SxProps<Theme>;
}

/** Treat sub-pixel leftovers at either end as "at the end". */
const EDGE_TOLERANCE = 1;
const STRIP_WIDTH = 72;
const BUTTON_SIZE = 40;
const FADE = '180ms cubic-bezier(0.2, 0, 0, 1)';
/** The arrow pops in softly: a short ease-out with a little overshoot. */
const POP = '320ms cubic-bezier(0.34, 1.24, 0.44, 1)';
/** The `below` buttons: Figma pill, 128 x 96, radius 100. */
const PILL_WIDTH = 128;
const PILL_HEIGHT = 96;
const PILL_COLOR = 'var(--m3-secondary-container, #646d78)';

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/**
 * A computed `scroll-padding` value in px. A percentage stays a percentage in
 * the computed style and resolves against the scrollport's width.
 */
const scrollPaddingPx = (value: string, track: HTMLElement) =>
	value.trim().endsWith('%')
		? ((parseFloat(value) || 0) / 100) * track.clientWidth
		: parseFloat(value) || 0;

/**
 * The scrollLeft at which each child of `track` snaps in, honouring the
 * child's own `scroll-snap-align` (start, center or end), the track's
 * `scroll-padding` (the snap edge sits that far inside the track), and
 * clamped to what the track can actually scroll to.
 */
export const snapTargets = (track: HTMLElement) => {
	const max = Math.max(0, track.scrollWidth - track.clientWidth);
	const origin = track.getBoundingClientRect().left - track.scrollLeft;
	const trackStyle = window.getComputedStyle(track);
	const padStart = scrollPaddingPx(trackStyle.scrollPaddingLeft, track);
	const padEnd = scrollPaddingPx(trackStyle.scrollPaddingRight, track);
	const snapport = track.clientWidth - padStart - padEnd;
	return (Array.from(track.children) as HTMLElement[]).map((child) => {
		const bounds = child.getBoundingClientRect();
		const left = bounds.left - origin;
		const width = child.offsetWidth || bounds.width || 0;
		// `scroll-snap-align` is "<block> <inline>" or one value for both.
		const align =
			window.getComputedStyle(child).scrollSnapAlign?.split(' ').pop() ??
			'start';
		if (align === 'center') {
			return clamp(left - padStart - (snapport - width) / 2, max);
		}
		if (align === 'end') {
			return clamp(left + width + padEnd - track.clientWidth, max);
		}
		return clamp(left - padStart, max);
	});
};

/**
 * Index of the snap target one step from `scrollLeft` in `direction`, or
 * `null` when there is none (already at that end).
 */
export const stepTargetIndex = (
	targets: number[],
	scrollLeft: number,
	direction: ScrollDirection
): number | null => {
	if (direction === 1) {
		const index = targets.findIndex(
			(target) => target > scrollLeft + EDGE_TOLERANCE
		);
		return index === -1 ? null : index;
	}
	for (let index = targets.length - 1; index >= 0; index -= 1) {
		if (targets[index] < scrollLeft - EDGE_TOLERANCE) return index;
	}
	return null;
};

const prefersReducedMotion = () =>
	window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Default step: scroll the container to its next snap position. */
export const scrollOneStep = (
	track: HTMLElement,
	direction: ScrollDirection
) => {
	const targets = snapTargets(track);
	const index = stepTargetIndex(targets, track.scrollLeft, direction);
	if (index === null) return;
	track.scrollTo({
		left: targets[index],
		behavior: prefersReducedMotion() ? 'auto' : 'smooth'
	});
};

export type Side = 'start' | 'end';

/**
 * How far into the track the pointer reveals one edge's arrow: the outer
 * third of the card standing at that edge (Frank, 2026-11-11: "so ein
 * Drittel der Card am Rand"), or all of it where the edge cuts it off.
 * Never less than `minimum`, never more than half the track.
 */
export const edgeZoneWidth = (
	track: HTMLElement | null,
	wrapper: DOMRect,
	side: Side,
	minimum: number
) => {
	const visible = (track ? (Array.from(track.children) as HTMLElement[]) : [])
		.map((card) => card.getBoundingClientRect())
		.filter(
			(card) =>
				card.width > 0 &&
				card.left < wrapper.right - EDGE_TOLERANCE &&
				card.right > wrapper.left + EDGE_TOLERANCE
		);
	let zone = minimum;
	if (visible.length) {
		if (side === 'start') {
			const card = visible[0];
			zone =
				card.left < wrapper.left - EDGE_TOLERANCE
					? card.right - wrapper.left
					: card.left + card.width / 3 - wrapper.left;
		} else {
			const card = visible[visible.length - 1];
			zone =
				card.right > wrapper.right + EDGE_TOLERANCE
					? wrapper.right - card.left
					: wrapper.right - (card.right - card.width / 3);
		}
	}
	return Math.min(Math.max(zone, minimum), wrapper.width / 2);
};

export interface EdgeArrowProps {
	'side': Side;
	/** The pointer is near this edge (or the arrow has keyboard focus). */
	'near': boolean;
	/** Already translated accessible name of the button. */
	'label': string;
	'onClick': () => void;
	/** Distance from the edge, e.g. to sit right of a sticky first column. */
	'inset'?: number;
	'buttonRef'?: React.Ref<HTMLButtonElement>;
	/** Only the button, no translucent strip behind it. */
	'bare'?: boolean;
	'data-cy'?: string;
}

/**
 * One edge of `HoverScrollArrows`: the translucent 72px strip with the 40px
 * round arrow button. Exported so the calendar pages its days with the same
 * look (Frank, 2026-11-14) instead of a second copy.
 */
export const EdgeArrow = ({
	side,
	near,
	label,
	onClick,
	inset = 0,
	buttonRef,
	bare = false,
	'data-cy': dataCy = 'hover-scroll-arrows'
}: EdgeArrowProps) => {
	const isStart = side === 'start';
	const Icon = isStart ? ChevronLeftIcon : ChevronRightIcon;
	return (
		<Box
			data-cy={`${dataCy}-${side}`}
			data-near={near || undefined}
			sx={{
				'display': 'none',
				'@media (hover: hover) and (pointer: fine)': {
					display: 'flex'
				},
				'position': 'absolute',
				'top': 0,
				'bottom': 0,
				[isStart ? 'left' : 'right']: inset,
				'width': bare ? BUTTON_SIZE : STRIP_WIDTH,
				'alignItems': 'center',
				'justifyContent': 'center',
				'pointerEvents': 'none',
				'zIndex': 1,
				'opacity': 0,
				'transition': `opacity ${POP}`,
				'&[data-near], &:has(.Mui-focusVisible)': { opacity: 1 },
				// The button grows in from slightly smaller and slightly
				// outside, then settles.
				'& button': {
					transform: `translateX(${isStart ? -8 : 8}px) scale(0.8)`
				},
				'@media (prefers-reduced-motion: reduce)': {
					'& button, &[data-near] button, &:has(.Mui-focusVisible) button':
						{ transform: 'none' }
				},
				// Hidden arrows let the pointer through, so a drag that
				// starts at the edge still moves the cards.
				'&[data-near] button, &:has(.Mui-focusVisible) button': {
					pointerEvents: 'auto',
					transform: 'none'
				},
				// The translucent strip: the surface colour fading out
				// towards the cards, so the arrow reads on any motif. A bare
				// arrow lifts its button with a shadow instead.
				'&::before': bare
					? { display: 'none' }
					: {
							content: '""',
							position: 'absolute',
							inset: 0,
							opacity: 0.85,
							background: `linear-gradient(to ${
								isStart ? 'right' : 'left'
							}, ${orisoInputColors.surface}, transparent)`
						}
			}}
		>
			<ButtonBase
				ref={buttonRef}
				aria-label={label}
				data-cy={`${dataCy}-${isStart ? 'previous' : 'next'}`}
				onClick={onClick}
				sx={{
					'position': 'relative',
					'pointerEvents': 'none',
					'width': BUTTON_SIZE,
					'height': BUTTON_SIZE,
					'borderRadius': '50%',
					'bgcolor': orisoInputColors.surface,
					'color': orisoInputColors.primary,
					'border': `1px solid ${orisoInputColors.outline}`,
					'opacity': bare ? 1 : 0.8,
					'boxShadow': bare
						? '0 1px 3px rgba(0, 0, 0, 0.18), 0 2px 8px rgba(0, 0, 0, 0.12)'
						: 'none',
					'transition': `opacity ${FADE}, background-color ${FADE}, transform ${POP}`,
					'&:hover': {
						opacity: 1,
						bgcolor: orisoInputColors.surfaceContainerHigh
					},
					'&.Mui-focusVisible': {
						opacity: 1,
						outline: `2px solid ${orisoInputColors.focus}`,
						outlineOffset: 2
					}
				}}
			>
				<Icon fontSize="small" />
			</ButtonBase>
		</Box>
	);
};

/**
 * Desktop arrows for anything that scrolls sideways (a carousel, a gallery).
 *
 * A mouse without a trackpad cannot scroll sideways, and dragging is not
 * something people try. Hovering near an edge fades in a translucent strip
 * with a small round arrow button; a click moves one card. The left arrow
 * only exists once there is something to go back to, the right one only
 * while there is more to see (Frank, 2026-11-11).
 *
 * Only for a fine pointer that can hover: phones and tablets swipe and never
 * see the arrows. Keyboard focus on an arrow shows it too.
 *
 * `placement="below"` is the second look of the same control: round buttons
 * under the row that are always there, for layouts whose design draws them
 * (the create-chat format cards). Same steps, edges and focus hand-off.
 */
export const HoverScrollArrows = ({
	targetRef,
	children,
	onStep,
	targets = snapTargets,
	edgeZone = 120,
	startInset = 0,
	placement = 'overlay',
	bare = false,
	labels,
	className,
	'data-cy': dataCy = 'hover-scroll-arrows',
	sx
}: HoverScrollArrowsProps) => {
	const below = placement === 'below';
	const { t } = useTranslation();
	const [canPrev, setCanPrev] = useState(false);
	const [canNext, setCanNext] = useState(false);
	const [near, setNear] = useState<Side | null>(null);
	const wrapperRef = useRef<HTMLDivElement>(null);
	const previousRef = useRef<HTMLButtonElement>(null);
	const nextRef = useRef<HTMLButtonElement>(null);
	/** The arrow focus should move to once it is usable (see below). */
	const pendingFocusRef = useRef<Side | null>(null);

	useEffect(() => {
		const track = targetRef.current;
		if (!track) return undefined;
		const update = () => {
			// An arrow exists only while its step has somewhere to go, so it
			// never sits there doing nothing (e.g. a centred card wider than
			// the track overflows without a further target).
			const positions = targets(track);
			const prev =
				stepTargetIndex(positions, track.scrollLeft, -1) !== null;
			const next =
				stepTargetIndex(positions, track.scrollLeft, 1) !== null;
			// The arrow about to disappear may hold keyboard focus (the step
			// that reached the end). Hand focus on before it unmounts, so a
			// keyboard user keeps their place.
			const active = track.ownerDocument.activeElement;
			const losing =
				(!prev && active === previousRef.current) ||
				(!next && active === nextRef.current);
			if (losing) {
				const destination: Side | null =
					active === previousRef.current
						? next
							? 'end'
							: null
						: prev
							? 'start'
							: null;
				const button =
					destination === 'end'
						? nextRef.current
						: destination === 'start'
							? previousRef.current
							: null;
				if (button && !button.disabled) {
					button.focus({ preventScroll: true });
				} else {
					// The other arrow is not usable yet: one step can go from
					// start to end, so it is still disabled (`below`) or not
					// mounted (`overlay`). Park focus on the wrapper and move it
					// on once the new state is committed.
					wrapperRef.current?.focus({ preventScroll: true });
					pendingFocusRef.current = destination;
				}
			}
			setCanPrev(prev);
			setCanNext(next);
		};
		update();
		const resizeObserver =
			typeof ResizeObserver !== 'undefined'
				? new ResizeObserver(update)
				: undefined;
		// The track changes size with the window, its content with the cards
		// (a card growing): observe both. A card added or removed later can
		// change the overflow without any observed box resizing, so watch
		// the child list too and observe the new cards.
		const observeCards = () =>
			Array.from(track.children).forEach((child) =>
				resizeObserver?.observe(child)
			);
		resizeObserver?.observe(track);
		observeCards();
		const mutationObserver =
			typeof MutationObserver !== 'undefined'
				? new MutationObserver(() => {
						observeCards();
						update();
					})
				: undefined;
		mutationObserver?.observe(track, { childList: true });
		track.addEventListener('scroll', update, { passive: true });
		return () => {
			resizeObserver?.disconnect();
			mutationObserver?.disconnect();
			track.removeEventListener('scroll', update);
		};
	}, [targetRef, targets]);

	// Finish a hand-off the scroll update had to park on the wrapper.
	useLayoutEffect(() => {
		const destination = pendingFocusRef.current;
		if (!destination) return;
		pendingFocusRef.current = null;
		const button =
			destination === 'end' ? nextRef.current : previousRef.current;
		const wrapper = wrapperRef.current;
		if (
			button &&
			!button.disabled &&
			wrapper &&
			wrapper.ownerDocument.activeElement === wrapper
		) {
			button.focus({ preventScroll: true });
		}
	}, [canPrev, canNext]);

	// Pointer position rather than `:hover` on the strips: the strips let
	// the pointer through, so cards under them stay draggable and clickable.
	const onPointerMove = useCallback(
		(event: React.PointerEvent<HTMLElement>) => {
			if (below || event.pointerType === 'touch') return;
			const bounds = event.currentTarget.getBoundingClientRect();
			const x = event.clientX - bounds.left;
			const track = targetRef.current;
			setNear(
				x >= startInset &&
					x <=
						startInset +
							edgeZoneWidth(track, bounds, 'start', edgeZone)
					? 'start'
					: x >=
						  bounds.width -
								edgeZoneWidth(track, bounds, 'end', edgeZone)
						? 'end'
						: null
			);
		},
		[below, edgeZone, startInset, targetRef]
	);

	// A sideways wheel (two fingers on a trackpad) over an arrow button
	// would stop at the button, which is not part of the row: hand it on.
	const onWheel = useCallback(
		(event: React.WheelEvent<HTMLElement>) => {
			const track = targetRef.current;
			if (
				!track ||
				(event.target instanceof Node &&
					track.contains(event.target)) ||
				Math.abs(event.deltaX) <= Math.abs(event.deltaY)
			) {
				return;
			}
			// Instant, like the native trackpad scroll: the row's smooth
			// scrolling would restart on every wheel event and barely move.
			track.scrollTo({
				left: track.scrollLeft + event.deltaX,
				behavior: 'instant'
			});
		},
		[targetRef]
	);

	const step = (direction: ScrollDirection) => {
		if (onStep) {
			onStep(direction);
			return;
		}
		const track = targetRef.current;
		if (track) scrollOneStep(track, direction);
	};

	const label = (isStart: boolean) =>
		isStart
			? (labels?.previous ?? t('app.scrollPrevious'))
			: (labels?.next ?? t('app.scrollNext'));

	/** `below`: both pills while the row overflows, disabled at its ends. */
	const renderControls = () => {
		if (!canPrev && !canNext) return null;
		return (
			<Box
				data-cy={`${dataCy}-controls`}
				sx={{ display: 'flex', justifyContent: 'space-between' }}
			>
				{([true, false] as const).map((isStart) => {
					const Icon = isStart ? ArrowLeftIcon : ArrowRightIcon;
					return (
						<ButtonBase
							key={isStart ? 'previous' : 'next'}
							ref={isStart ? previousRef : nextRef}
							aria-label={label(isStart)}
							data-cy={`${dataCy}-${isStart ? 'previous' : 'next'}`}
							disabled={isStart ? !canPrev : !canNext}
							onClick={() => step(isStart ? -1 : 1)}
							sx={{
								'width': PILL_WIDTH,
								'height': PILL_HEIGHT,
								'borderRadius': '100px',
								'bgcolor': PILL_COLOR,
								'color': orisoInputColors.onPrimary,
								'transition': `opacity ${FADE}, background-color ${FADE}`,
								'& svg': {
									fill: 'currentcolor',
									width: 24,
									height: 24
								},
								'&:hover': {
									bgcolor: `color-mix(in srgb, ${PILL_COLOR} 85%, black)`
								},
								'&.Mui-focusVisible': {
									outline: `3px solid ${orisoInputColors.focus}`,
									outlineOffset: 2
								},
								'&.Mui-disabled': { opacity: 0.38 },
								'@media (prefers-reduced-motion: reduce)': {
									transition: 'none'
								}
							}}
						>
							<Icon aria-hidden />
						</ButtonBase>
					);
				})}
			</Box>
		);
	};

	const renderSide = (side: Side) => {
		const isStart = side === 'start';
		if (isStart ? !canPrev : !canNext) return null;
		return (
			<EdgeArrow
				key={side}
				side={side}
				near={near === side}
				inset={isStart ? startInset : 0}
				buttonRef={isStart ? previousRef : nextRef}
				bare={bare}
				label={label(isStart)}
				onClick={() => step(isStart ? -1 : 1)}
				data-cy={dataCy}
			/>
		);
	};

	return (
		<Box
			ref={wrapperRef}
			className={className}
			// Focus lands here only when the last arrow it was on goes away.
			tabIndex={-1}
			data-cy={dataCy}
			onPointerMove={onPointerMove}
			onPointerLeave={() => setNear(null)}
			onWheel={onWheel}
			sx={[
				{
					// A column, so the wrapped track lays out exactly as it
					// did without the wrapper (its `flex` stays vertical).
					position: 'relative',
					display: 'flex',
					flexDirection: 'column',
					gap: below ? '16px' : 0,
					minWidth: 0,
					outline: 'none'
				},
				...(Array.isArray(sx) ? sx : [sx])
			]}
		>
			{children}
			{below ? (
				renderControls()
			) : (
				<>
					{renderSide('start')}
					{renderSide('end')}
				</>
			)}
		</Box>
	);
};
