import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import { CarouselDots } from '../../carouselDots/CarouselDots';
import {
	cardWidth,
	fluid,
	HANDOVER_BLOCK_HEIGHT_VAR,
	HANDOVER_BLOCK_WIDTH_VAR,
	cardMinHeight,
	cardMinHeightPortrait,
	DOTS_ROW_REM,
	cardWidthPortrait,
	PORTRAIT_SM,
	motifMinHeight,
	motifMinHeightPortrait,
	rem
} from './handoverCardSize';
import {
	HoverScrollArrows,
	ScrollDirection,
	stepTargetIndex
} from '../../hoverScrollArrows/HoverScrollArrows';
import {
	artworkFit,
	artworkPosition,
	processArtwork,
	RegistrationArtworkEntry
} from '../../../resources/img/registration-md3/registrationArtwork';

export interface HandoverStep {
	key: string;
	artwork: RegistrationArtworkEntry;
	/** i18n keys; default to the registration's `registration.handover.steps.<key>`. */
	titleKey?: string;
	textKey?: string;
	titleFallback?: string;
	textFallback?: string;
	/**
	 * What the picture shows, for someone who cannot see it. The registration's
	 * own motifs repeat the card's text and stay decorative (`alt=""`); a card
	 * whose picture carries meaning of its own hands in a description (Frank
	 * delivered them with the self-help motifs, 2026-09-07).
	 */
	altFallback?: string;
	altKey?: string;
}

const FOLLOW_UP_STEPS: HandoverStep[] = [
	{
		key: 'counsellor',
		artwork: processArtwork.counsellor
	},
	{
		key: 'reply',
		artwork: processArtwork.reply
	}
];

export interface HandoverCarouselProps {
	/**
	 * The three cards. Default: the registration's. The live-chat entry room
	 * hands in its own — the same cards, other words and pictures — so the
	 * handover screen is one module for every way in (Frank, 2026-09-05:
	 * "unser Entry Room, den wir ja so eigentlich als Standardmodul haben").
	 */
	steps?: HandoverStep[];
}

/*
 * One card size for every waiting room — the live-chat waiting room's, which
 * the design was judged on. A room used to pass its own width, so each new one
 * had to be told to match (Frank, 2026-10-15: "das kann nicht eine
 * Designentscheidung sein, das muss ich zehnmal testen"). The size is fluid
 * (rem + clamp), see `handoverCardSize`.
 */
const SCROLL_IDLE_MS = 120;
const MAX_DOT_SCROLL_MS = 800;
/** Mouse movement below this is a click on a card, not a drag of the track. */
const DRAG_THRESHOLD_PX = 4;

/**
 * Left edge of every card in the track's own scroll coordinates.
 *
 * Not `offsetLeft`: that counts from the nearest *positioned* ancestor, and
 * the track is not one. On desktop that ancestor is the page column, 600 px
 * and more to the left, so every card looked far right of where it was — the
 * dot never left the first card and every dot jumped to the end (#2139).
 */
const cardLefts = (track: HTMLElement) => {
	const origin = track.getBoundingClientRect().left - track.scrollLeft;
	return (Array.from(track.children) as HTMLElement[]).map(
		(card) => card.getBoundingClientRect().left - origin
	);
};

/**
 * The scrollLeft that centres card `index`, clamped to what the track can
 * actually scroll to. Where two cards fit at once the first and the last card
 * clamp to the track's ends, so comparing against these targets (not against
 * card centres) keeps a released drag at the end it was left at.
 */
const cardTargets = (track: HTMLElement) => {
	const max = Math.max(0, track.scrollWidth - track.clientWidth);
	const cards = Array.from(track.children) as HTMLElement[];
	return cardLefts(track).map((left, index) =>
		Math.min(
			max,
			Math.max(
				0,
				left - (track.clientWidth - cards[index].offsetWidth) / 2
			)
		)
	);
};

/**
 * The words of one card. Text longer than the card (a long language at a
 * large text size in a short window) scrolls inside this box instead of being
 * cut off. Safari does not let the keyboard reach a scroll box that holds
 * nothing focusable (WebKit 277290), so while the text overflows the box
 * itself is a tab stop, named by the card's heading (#2842 review).
 */
export const HandoverCardText = ({
	title,
	titleSx,
	children
}: {
	title: React.ReactNode;
	titleSx?: SxProps<Theme>;
	children: React.ReactNode;
}) => {
	const headingId = useId();
	const boxRef = useRef<HTMLDivElement>(null);
	const [overflowing, setOverflowing] = useState(false);
	useEffect(() => {
		const box = boxRef.current;
		if (!box || typeof ResizeObserver === 'undefined') return undefined;
		const measure = () =>
			setOverflowing(box.scrollHeight - box.clientHeight > 1);
		const observer = new ResizeObserver(measure);
		observer.observe(box);
		Array.from(box.children).forEach((child) => observer.observe(child));
		measure();
		return () => observer.disconnect();
	}, []);
	return (
		<Box
			ref={boxRef}
			data-testid="handover-card-text"
			{...(overflowing
				? {
						'tabIndex': 0,
						'role': 'region',
						'aria-labelledby': headingId
					}
				: {})}
			sx={{
				// The motif gives way first, down to its strip.
				'flex': '0 1 auto',
				'minHeight': 0,
				'overflowY': 'auto',
				'px': { xs: rem(16), sm: fluid(20) },
				'pt': { xs: rem(14), sm: fluid(16) },
				'pb': { xs: rem(16), sm: fluid(20) },
				'&:focus-visible': {
					outline: `2px solid ${registrationMd3.focus}`,
					outlineOffset: -2
				}
			}}
		>
			<Typography component="h2" id={headingId} sx={titleSx}>
				{title}
			</Typography>
			{children}
		</Box>
	);
};

/**
 * "So geht es weiter" — three cards the user swipes through while the app
 * finishes loading behind the gate button.
 *
 * Only the first motif is fetched eagerly; the other two are lazy. Every image
 * box reserves its aspect ratio up front, so a slow image never shifts the text
 * the user is already reading.
 */
export const HandoverCarousel = ({
	steps: providedSteps
}: HandoverCarouselProps) => {
	const { t, i18n } = useTranslation();
	const isGerman = /^de(?:[-_@]|$)/i.test(i18n?.language ?? '');
	const steps = providedSteps ?? [
		{
			key: 'write',
			artwork: isGerman
				? processArtwork.writeGerman
				: processArtwork.writeNeutral
		},
		...FOLLOW_UP_STEPS
	];
	const trackRef = useRef<HTMLDivElement>(null);
	const blockRef = useRef<HTMLDivElement>(null);

	/* The free height between the headline and the bar, as a CSS variable
	   the card width is computed from (`handoverCardSize`). Container query
	   units cannot do it: Chromium resolves `cqh` of a flex-sized container
	   to 0. The block's height comes from the layout, not from the cards
	   (`flex: 1`, `contain: size` from `sm`), so this cannot feed back. */
	useEffect(() => {
		const block = blockRef.current;
		if (!block) return undefined;
		const note = () => {
			block.style.setProperty(
				HANDOVER_BLOCK_HEIGHT_VAR,
				`${block.clientHeight}px`
			);
			block.style.setProperty(
				HANDOVER_BLOCK_WIDTH_VAR,
				`${block.clientWidth}px`
			);
		};
		note();
		if (typeof ResizeObserver === 'undefined') return undefined;
		const observer = new ResizeObserver(note);
		observer.observe(block);
		return () => observer.disconnect();
	}, []);
	const [activeIndex, setActiveIndex] = useState(0);
	const selectDotRef = useRef<((index: number) => void) | null>(null);

	useEffect(() => {
		const track = trackRef.current;
		if (!track) {
			return undefined;
		}

		const updateFromScrollPosition = () => {
			// Read the real card positions rather than an averaged card
			// width: where several cards fit at once, the browser clamps
			// scrollLeft well before the averaged target for the last card,
			// and the dot then reported a step the user was not on.
			const lefts = cardLefts(track);
			if (!lefts.length) {
				return;
			}
			const cards = Array.from(track.children) as HTMLElement[];
			const centre = track.scrollLeft + track.clientWidth / 2;
			let nearest = 0;
			let best = Infinity;
			lefts.forEach((left, index) => {
				const cardCentre = left + cards[index].offsetWidth / 2;
				const distance = Math.abs(cardCentre - centre);
				if (distance < best) {
					best = distance;
					nearest = index;
				}
			});
			// At either end the clamp decides, not the centre: the first and
			// the last card are fully in view there (several fit at once on
			// desktop, so the centre never reaches them).
			const max = track.scrollWidth - track.clientWidth;
			if (max > 0 && track.scrollLeft >= max - 1) {
				nearest = cards.length - 1;
			} else if (track.scrollLeft <= 1) {
				nearest = 0;
			}
			setActiveIndex(nearest);
		};

		let selectedByDot: number | null = null;
		let settleTimer: number | undefined;
		let settleDeadline = 0;

		const selectedCardIsVisible = () => {
			const card =
				selectedByDot === null ? null : track.children[selectedByDot];
			if (!card) return false;
			const trackLeft = track.getBoundingClientRect().left;
			const bounds = card.getBoundingClientRect();
			const centre = bounds.left + bounds.width / 2;
			return (
				centre >= trackLeft && centre <= trackLeft + track.clientWidth
			);
		};

		const clearSettleTimer = () => {
			window.clearTimeout(settleTimer);
			settleTimer = undefined;
		};

		const followScrollPosition = () => {
			selectedByDot = null;
			updateFromScrollPosition();
		};

		const settleDotScroll = () => {
			if (settleTimer === undefined) return;
			clearSettleTimer();
			if (!selectedCardIsVisible()) followScrollPosition();
		};

		const scheduleSettle = () => {
			clearSettleTimer();
			const remaining = Math.max(0, settleDeadline - performance.now());
			settleTimer = window.setTimeout(
				settleDotScroll,
				Math.min(SCROLL_IDLE_MS, remaining)
			);
		};

		const beginSettlement = () => {
			settleDeadline = performance.now() + MAX_DOT_SCROLL_MS;
			scheduleSettle();
		};

		let trackWidth = track.clientWidth;
		const reconcileTrackWidth = () => {
			const width = track.clientWidth;
			if (width === trackWidth) return false;
			trackWidth = width;
			if (selectedCardIsVisible()) {
				beginSettlement();
			} else {
				clearSettleTimer();
				followScrollPosition();
			}
			return true;
		};

		const onScroll = () => {
			// A resize can re-snap before or after the observer callback.
			if (reconcileTrackWidth()) return;
			// Protect explicit selection only while its movement is settling.
			// The next independent scroll follows geometry regardless of input.
			if (settleTimer !== undefined) {
				scheduleSettle();
				return;
			}
			followScrollPosition();
		};

		selectDotRef.current = (index) => {
			const card = track.children[index] as HTMLElement | undefined;
			if (!card) return;
			selectedByDot = index;
			setActiveIndex(index);
			const reducedMotion = window.matchMedia?.(
				'(prefers-reduced-motion: reduce)'
			).matches;
			const previousLeft = track.scrollLeft;
			// Centre the card the dot stands for; the first and the last
			// card clamp to the track's ends (#2139: not `offsetLeft`).
			const target = cardTargets(track)[index];
			beginSettlement();
			track.scrollTo({
				left: target,
				behavior: reducedMotion ? 'auto' : 'smooth'
			});
			// An unchanged position does not generate a scrollend event.
			if (
				target === previousLeft ||
				(reducedMotion && track.scrollLeft === previousLeft)
			) {
				settleDotScroll();
			}
		};

		const resizeObserver =
			typeof ResizeObserver !== 'undefined'
				? new ResizeObserver(reconcileTrackWidth)
				: undefined;
		resizeObserver?.observe(track);
		track.addEventListener('scroll', onScroll, { passive: true });
		track.addEventListener('scrollend', settleDotScroll);
		return () => {
			selectDotRef.current = null;
			clearSettleTimer();
			resizeObserver?.disconnect();
			track.removeEventListener('scroll', onScroll);
			track.removeEventListener('scrollend', settleDotScroll);
		};
	}, []);

	/** Scroll to card `index` and hold its dot while the scroll settles. */
	const scrollToCard = (index: number) => selectDotRef.current?.(index);

	/** The desktop arrows move one card, through the dots' own path. */
	const stepCard = (direction: ScrollDirection) => {
		const track = trackRef.current;
		if (!track) return;
		const index = stepTargetIndex(
			cardTargets(track),
			track.scrollLeft,
			direction
		);
		if (index !== null) scrollToCard(index);
	};

	/*
	 * A mouse cannot swipe: without a trackpad the cards could not be moved at
	 * all, and the scrollbar is hidden. Dragging with the mouse scrolls the
	 * track like a finger would; on release the nearest card snaps in.
	 * Touch and pen keep the browser's own scrolling.
	 */
	const drag = useRef<{ x: number; left: number; moving: boolean } | null>(
		null
	);
	const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
		const track = trackRef.current;
		if (
			!track ||
			event.pointerType !== 'mouse' ||
			event.button !== 0 ||
			track.scrollWidth <= track.clientWidth
		) {
			return;
		}
		// Not a drag yet: a click on a card must not take over the track.
		// `left` is set when the drag actually begins.
		drag.current = {
			x: event.clientX,
			left: 0,
			moving: false
		};
	};
	const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
		const track = trackRef.current;
		if (!track || !drag.current) {
			return;
		}
		if (!drag.current.moving) {
			// Without capture a release outside the track never reaches it:
			// a press whose button is no longer held is over.
			if ((event.buttons & 1) === 0) {
				drag.current = null;
				return;
			}
			if (Math.abs(event.clientX - drag.current.x) < DRAG_THRESHOLD_PX) {
				return;
			}
			// The press became a drag: take the track over from here on, from
			// where it is now (a dot's smooth scroll may have moved it since
			// the press).
			drag.current = {
				x: event.clientX,
				left: track.scrollLeft,
				moving: true
			};
			track.setPointerCapture?.(event.pointerId);
			track.dataset.dragging = 'true';
		}
		track.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
	};
	const endDrag = (event: React.PointerEvent<HTMLElement>) => {
		const track = trackRef.current;
		if (!track || !drag.current) {
			return;
		}
		const { moving } = drag.current;
		drag.current = null;
		// A click is not a drag. Snapping here would re-pick the card from
		// the current position and cancel a dot selection whose smooth
		// scroll is still under way (ORISO-Admin#1506).
		if (!moving) {
			return;
		}
		track.releasePointerCapture?.(event.pointerId);
		delete track.dataset.dragging;
		// Snap is off while dragging; hand the position back to it. The
		// nearest card is the one whose (clamped) scroll target is closest,
		// so a drag released at either end stays there.
		const targets = cardTargets(track);
		let nearest = 0;
		targets.forEach((target, index) => {
			if (
				Math.abs(target - track.scrollLeft) <
				Math.abs(targets[nearest] - track.scrollLeft)
			) {
				nearest = index;
			}
		});
		scrollToCard(nearest);
	};

	return (
		<Box
			ref={blockRef}
			sx={{
				// The block takes the room between the headline and the bar,
				// and the cards size themselves from its height, so there is
				// no dead space above the bar at any zoom.
				flex: 1,
				display: 'flex',
				flexDirection: 'column',
				// The block's height comes from the layout, never from the
				// cards, on phones too: the cards fit the free height instead
				// of pushing what stands under them behind the bar. A screen
				// too short for the smallest whole card keeps that card and
				// scrolls the page (320 × 568; a desktop window at high
				// zoom, #2781).
				contain: 'size',
				minHeight: {
					xs: `calc(${cardMinHeight.xs} + ${DOTS_ROW_REM}rem)`,
					sm: `calc(${cardMinHeight.sm} + ${DOTS_ROW_REM}rem)`
				},
				[PORTRAIT_SM]: {
					minHeight: `calc(${cardMinHeightPortrait} + ${DOTS_ROW_REM}rem)`
				}
			}}
		>
			<HoverScrollArrows
				targetRef={trackRef}
				onStep={stepCard}
				targets={cardTargets}
				data-cy="handover-carousel-arrows"
				sx={{ flex: 1, minHeight: 0 }}
			>
				<Box
					ref={trackRef}
					component="ul"
					data-cy="handover-carousel"
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={endDrag}
					onPointerCancel={endDrag}
					onDragStart={(event: React.DragEvent) =>
						event.preventDefault()
					}
					sx={{
						'flex': 1,
						'minHeight': 0,
						'display': 'flex',
						// Mobile: cards fill the available height, the motif grows
						// with them (design 8c). Desktop: cards are content-height
						// with a square motif (8d), so a tall window does not leave
						// a dead white area under each card's text.
						'alignItems': { xs: 'stretch', sm: 'flex-start' },
						'gap': { xs: rem(12), sm: rem(20) },
						'm': 0,
						'p': 0,
						'listStyle': 'none',
						'overflowX': 'auto',
						'overflowY': 'hidden',
						'scrollSnapType': 'x mandatory',
						'scrollbarWidth': 'none',
						'&::-webkit-scrollbar': { display: 'none' },
						'@media (hover: hover) and (pointer: fine)': {
							cursor: 'grab'
						},
						'&[data-dragging]': {
							cursor: 'grabbing',
							scrollSnapType: 'none',
							userSelect: 'none'
						}
					}}
				>
					{steps.map((step, index) => (
						<Box
							key={step.key}
							component="li"
							data-cy={`handover-card-${step.key}`}
							sx={{
								flex: 'none',
								width: cardWidth,
								// Desktop and tablet: exactly the free height
								// between headline and bar, like a phone — the
								// motif takes what the text leaves (Frank,
								// 2026-11-20: use the space, no dead white).
								// Not below the smallest whole card; the block
								// keeps room for it and the page scrolls.
								height: {
									xs: `max(calc(var(${HANDOVER_BLOCK_HEIGHT_VAR}) - ${DOTS_ROW_REM}rem), ${cardMinHeight.xs})`,
									sm: `max(calc(var(${HANDOVER_BLOCK_HEIGHT_VAR}) - ${DOTS_ROW_REM}rem), ${cardMinHeight.sm})`
								},
								// Centre on every width: the dots and a released
								// drag centre their card (`cardTargets`), and a
								// start snap would pull the middle card off to an
								// end where two cards fit at once.
								scrollSnapAlign: 'center',
								// Tablet upright: the same card as the same tablet
								// turned sideways (its long side sets the size).
								[PORTRAIT_SM]: {
									width: cardWidthPortrait,
									height: `max(calc(var(${HANDOVER_BLOCK_HEIGHT_VAR}) - ${DOTS_ROW_REM}rem), ${cardMinHeightPortrait})`
								},
								display: 'flex',
								flexDirection: 'column',
								bgcolor: registrationMd3.surface,
								border: `1px solid ${registrationMd3.outlineVariant}`,
								borderRadius: { xs: rem(18), sm: rem(20) },
								overflow: 'hidden'
							}}
						>
							<Box
								sx={{
									position: 'relative',
									// Either way the box has a definite size before
									// the image arrives, so a late motif never
									// shifts the text the user is already reading.
									// Every size: the motif takes the card's height
									// left over by the text and is cropped to it
									// (at 1440 × 900 that is the approved 372 px).
									// Words inside a motif stay whole (#2781), see
									// `artworkPosition`.
									flex: 1,
									minHeight: motifMinHeight,
									[PORTRAIT_SM]: {
										minHeight: motifMinHeightPortrait
									},
									bgcolor: registrationMd3.surfaceContainer
								}}
							>
								<Box
									component="img"
									src={step.artwork.src}
									alt={
										step.altKey || step.altFallback
											? t(
													step.altKey ??
														`registration.handover.steps.${step.key}.alt`,
													step.altFallback ?? ''
												)
											: ''
									}
									// Card 1 is what everyone sees; 2 and 3 are one
									// swipe away and can wait for spare bandwidth.
									loading={index === 0 ? 'eager' : 'lazy'}
									fetchPriority={index === 0 ? 'high' : 'low'}
									decoding="async"
									sx={{
										width: '100%',
										height: '100%',
										objectFit: artworkFit(step.artwork),
										// A motif with words in it is cropped
										// around them, never through them.
										objectPosition: artworkPosition(
											step.artwork
										),
										p: step.artwork.pending ? rem(40) : 0,
										opacity: step.artwork.pending
											? 0.45
											: 1,
										display: 'block'
									}}
								/>
								<Box
									component="span"
									aria-hidden
									sx={{
										position: 'absolute',
										left: { xs: rem(12), sm: fluid(14) },
										top: { xs: rem(12), sm: fluid(14) },
										width: { xs: rem(34), sm: fluid(36) },
										height: { xs: rem(34), sm: fluid(36) },
										borderRadius: '50%',
										bgcolor: registrationMd3.primary,
										color: registrationMd3.onPrimary,
										fontSize: {
											xs: rem(16),
											sm: fluid(17)
										},
										fontWeight: 700,
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center'
									}}
								>
									{index + 1}
								</Box>
							</Box>
							<HandoverCardText
								title={t(
									step.titleKey ??
										`registration.handover.steps.${step.key}.title`
								)}
								titleSx={{
									fontSize: {
										xs: rem(17),
										sm: fluid(18)
									},
									fontWeight: 700,
									lineHeight: {
										xs: 23 / 17,
										sm: 24 / 18
									},
									// Two title lines are reserved so every
									// card is the same height regardless of
									// how its headline wraps.
									minHeight: '2lh',
									mb: '0.33em',
									color: registrationMd3.onSurface
								}}
							>
								<Typography
									sx={{
										fontSize: {
											xs: rem(13),
											sm: fluid(14)
										},
										lineHeight: {
											xs: 19 / 13,
											sm: 20 / 14
										},
										color: registrationMd3.onSurfaceVariant,
										// Always the same box for short copy;
										// longer copy (a longer language, a
										// larger text size) takes more lines
										// from the motif above it, never cut
										// off without a way to read it.
										minHeight: '3lh'
									}}
								>
									{t(
										step.textKey ??
											`registration.handover.steps.${step.key}.text`
									)}
								</Typography>
							</HandoverCardText>
						</Box>
					))}
				</Box>
			</HoverScrollArrows>

			<CarouselDots
				data-cy="handover-carousel-dots"
				count={steps.length}
				activeIndex={activeIndex}
				onSelect={scrollToCard}
				getLabel={(index, total) =>
					t('registration.handover.goToStep', {
						position: index + 1,
						total
					})
				}
				// The 24 px targets add 9 px above the mark: same gap as before.
				sx={{ flex: 'none', pt: { xs: rem(3), sm: rem(7) } }}
			/>
		</Box>
	);
};
