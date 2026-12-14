import * as React from 'react';
import { useLayoutEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box, Typography } from '@mui/material';
import { expect, userEvent, waitFor } from 'storybook/test';
import { Stage } from '../../stage/stage';
import { GlobalComponentContext } from '../../../globalState/provider/GlobalComponentContext';
import { LegalLinksContext } from '../../../globalState/provider/LegalLinksProvider';
import { storyLegalLinks } from '../../waitingRoom/storyLegalLinks';
import { useGroupJoinHandoverCopy } from '../../groupChat/groupJoinHandoverCopy';
import {
	desktop1440Globals,
	phone390Globals,
	phone390SafariGlobals
} from '../../message/messageStoryShell';
import { PostRegistrationHandover } from './PostRegistrationHandover';
import {
	HANDOVER_MILESTONES,
	markHandoverMilestone,
	resetHandoverProgress,
	useHandoverProgress
} from './handoverProgress';
import { expectWaitingRoomLayout } from './waitingRoomLayoutContract';
import {
	processArtwork,
	visibleArtworkRows
} from '../../../resources/img/registration-md3/registrationArtwork';
import {
	expectArrowStepsOneCard,
	revealHoverArrow
} from '../../hoverScrollArrows/hoverScrollArrowsStoryPlay';

/**
 * The one waiting room between "Registrieren" and the message field (#1219).
 *
 * Every story renders the real `PostRegistrationHandover` — the component
 * the app mounts after the document load, in the same `WaitingRoomFrame` the
 * registration side uses — so what you see here is what stands on
 * both sides of the document load. Each story checks the layout contract
 * (`waitingRoomLayoutContract.ts`): stage beside the column, the shared bar at
 * the bottom edge, the button across the bar.
 */
const meta: Meta = {
	title: 'Entry flows/Waiting room/After Registrieren',
	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story) => (
			<GlobalComponentContext.Provider value={{ Stage }}>
				<LegalLinksContext.Provider value={storyLegalLinks}>
					{/* `#storybook-root` is not full height; the app root is. */}
					<Box sx={{ minHeight: '100vh' }}>
						<Story />
					</Box>
				</LegalLinksContext.Provider>
			</GlobalComponentContext.Provider>
		)
	]
};

export default meta;

/** Sets the real progress store to "the first `finished` milestones done". */
const Milestones = ({
	finished,
	children
}: {
	finished: number;
	children: React.ReactNode;
}) => {
	useLayoutEffect(() => {
		resetHandoverProgress();
		HANDOVER_MILESTONES.slice(0, finished).forEach(markHandoverMilestone);
		return () => resetHandoverProgress();
	}, [finished]);
	return <>{children}</>;
};

const Waiting = ({ finished }: { finished: number }) => (
	<Milestones finished={finished}>
		<PostRegistrationHandover
			ready={finished >= HANDOVER_MILESTONES.length}
			onEnter={() => undefined}
		/>
	</Milestones>
);

const expectFill = async (canvasElement: HTMLElement, fill: number) => {
	await waitFor(() =>
		expect(
			canvasElement.ownerDocument
				.querySelector('[data-cy="registration-handover"]')
				?.getAttribute('data-cy-progress')
		).toBe(String(fill))
	);
};

export const JustClicked: StoryObj = {
	name: '1 — Registrieren gedrückt (nichts fertig)',
	globals: desktop1440Globals,
	render: () => <Waiting finished={0} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectFill(canvasElement, 0);
	}
};

export const AtTheDocumentLoad: StoryObj = {
	name: '2 — Konto da, Seite lädt neu (3 von 7)',
	globals: desktop1440Globals,
	render: () => <Waiting finished={3} />,
	parameters: {
		docs: {
			description: {
				story: 'Der Moment des unsichtbaren Neuladens. Die App-Seite malt danach genau dieses Bild — gleicher Rahmen, gleicher Balken.'
			}
		}
	},
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectFill(canvasElement, 43);
	}
};

export const AlmostThere: StoryObj = {
	name: '3 — Chat verbunden, Bildschirme laden (6 von 7)',
	globals: desktop1440Globals,
	render: () => <Waiting finished={6} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectFill(canvasElement, 86);
	}
};

export const Ready: StoryObj = {
	name: '4 — Alles geladen: Anfrage schreiben',
	globals: desktop1440Globals,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		await expectFill(canvasElement, 100);
		await expect(
			await canvas.findByRole('button', { name: /Anfrage schreiben/i })
		).toBeEnabled();
	}
};

export const ReadyEnglish: StoryObj = {
	name: '4 — Ready: language-neutral illustration',
	globals: { ...desktop1440Globals, locale: 'en' },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		const artwork = canvasElement.querySelector<HTMLImageElement>(
			'[data-cy="handover-card-write"] img'
		);
		await waitFor(() => {
			expect(artwork?.currentSrc).toContain('step1-writing-neutral');
			expect(artwork?.naturalWidth).toBeGreaterThan(0);
		});
	}
};

/**
 * ORISO-Frontend#2139: on desktop the dots under "So geht es weiter" stayed
 * on the first card while the cards moved, and every dot jumped to the end,
 * so the visitor could not get back. The carousel measured its cards from the
 * page column instead of from its own track (`offsetLeft` of an unpositioned
 * track), which only matches where the column starts at x = 0 (phones).
 * This drives the real room at 1440 px: scroll, click a dot, drag with the
 * mouse — the active dot follows every time.
 */
export const ReadyDotsFollowTheCards: StoryObj = {
	/* Since the cards size themselves to fit (2026-11-13), all three stand
	   side by side from `sm` up and there is nothing to scroll there; the
	   carousel and its dots live on the phone. */
	name: '4b — Punkte folgen den Karten (Handy, Maus)',
	globals: phone390Globals,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		const doc = canvasElement.ownerDocument;
		const track = await waitFor(() => {
			const el = doc.querySelector<HTMLElement>(
				'[data-cy="handover-carousel"]'
			);
			expect(el).not.toBeNull();
			expect(el!.scrollWidth).toBeGreaterThan(el!.clientWidth);
			return el!;
		});
		const dots = () =>
			Array.from(
				doc.querySelectorAll<HTMLElement>(
					'[data-cy="handover-carousel-dots"] button'
				)
			);
		const activeDot = () =>
			dots().findIndex(
				(dot) => dot.getAttribute('aria-current') === 'true'
			);
		const last = dots().length - 1;

		// Scrolled to the end: the last dot is the active one.
		track.scrollTo({ left: track.scrollWidth, behavior: 'auto' });
		await waitFor(() => expect(activeDot()).toBe(last));

		// The first dot brings the first card back.
		await userEvent.click(dots()[0]);
		await waitFor(() => {
			expect(track.scrollLeft).toBe(0);
			expect(activeDot()).toBe(0);
		});

		// Dragging with the mouse moves the cards (no trackpad needed) and
		// the nearest card snaps in; the dots follow.
		const rect = track.getBoundingClientRect();
		const y = rect.top + rect.height / 2;
		const startX = rect.left + rect.width - 40;
		await userEvent.pointer([
			{
				keys: '[MouseLeft>]',
				target: track,
				coords: { clientX: startX, clientY: y }
			},
			// The drag takes over from its first move past the threshold
			// (#2222), so a small first step lets the whole way count.
			{ target: track, coords: { clientX: startX - 10, clientY: y } },
			{ target: track, coords: { clientX: startX - 200, clientY: y } },
			{ target: track, coords: { clientX: startX - 500, clientY: y } },
			{
				keys: '[/MouseLeft]',
				target: track,
				coords: { clientX: startX - 500, clientY: y }
			}
		]);
		await waitFor(() => {
			expect(track.scrollLeft).toBe(
				track.scrollWidth - track.clientWidth
			);
			expect(activeDot()).toBe(last);
		});
		await userEvent.click(dots()[0]);
		await waitFor(() => expect(track.scrollLeft).toBe(0));

		// The middle dot centres the middle card, and it stays there once
		// the browser's own snapping has settled.
		await userEvent.click(dots()[1]);
		await waitFor(() => expect(activeDot()).toBe(1));
		await new Promise((resolve) => setTimeout(resolve, 600));
		expect(activeDot()).toBe(1);

		// The last dot goes to the end again.
		await userEvent.click(dots()[last]);
		await waitFor(() => {
			expect(track.scrollLeft).toBe(
				track.scrollWidth - track.clientWidth
			);
			expect(activeDot()).toBe(last);
		});
	}
};

export const ReadyPhone: StoryObj = {
	name: '4 — Alles geladen (Handy 390)',
	globals: phone390Globals,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { fitsViewport: true });
	}
};

/* Frank, 2026-12-04: an empty scroll area between the encryption note and
   the button held only "v2.0.20 - fd2904d" ("Dieser Scrollbereich kann
   einfach weg"). The label is now a quiet line in the bar's bottom edge. */
const withBuildLabel = () => {
	const holder = window as unknown as {
		__ORISO_RUNTIME_CONFIG__?: Record<string, string>;
	};
	const before = holder.__ORISO_RUNTIME_CONFIG__;
	holder.__ORISO_RUNTIME_CONFIG__ = {
		...before,
		REACT_APP_PLATFORM_VERSION: 'v2.0.20'
	};
	return () => {
		holder.__ORISO_RUNTIME_CONFIG__ = before;
	};
};

const expectQuietBuildLabel = async (canvasElement: HTMLElement) => {
	await expectWaitingRoomLayout(canvasElement, { fitsViewport: true });
	const doc = canvasElement.ownerDocument;
	const label = doc.querySelector<HTMLElement>(
		'[data-testid="build-identity"]'
	);
	await expect(label?.textContent).toContain('v2.0.20');
	// Inside the window, in the bar's bottom edge.
	const bar = doc
		.querySelector<HTMLElement>('[data-cy="registration-footer"]')!
		.getBoundingClientRect();
	const rect = label!.getBoundingClientRect();
	await expect(rect.bottom).toBeLessThanOrEqual(
		doc.defaultView!.innerHeight + 1
	);
	await expect(rect.top).toBeGreaterThan(bar.bottom - 16);
};

export const ReadyPhoneBuildLabel: StoryObj = {
	name: '4 — Alles geladen, mit Versionszeile (Handy 390)',
	globals: phone390Globals,
	beforeEach: withBuildLabel,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => expectQuietBuildLabel(canvasElement)
};

export const ReadyDesktopBuildLabel: StoryObj = {
	name: '4 — Alles geladen, mit Versionszeile (Desktop 1440)',
	globals: desktop1440Globals,
	beforeEach: withBuildLabel,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => expectQuietBuildLabel(canvasElement)
};

/* The phone in Safari: the cards take the free height, so the encryption
   note stays above the bar. */
export const ReadyPhoneSafari: StoryObj = {
	name: '4 — Alles geladen (Handy 390 in Safari, 664 px)',
	globals: phone390SafariGlobals,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { fitsViewport: true });
	}
};

export const PreparingPhone: StoryObj = {
	name: '2 — Seite lädt neu (Handy 390)',
	globals: phone390Globals,
	render: () => <Waiting finished={3} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

const GroupJoin = () => {
	const copy = useGroupJoinHandoverCopy();
	return (
		<Milestones finished={3}>
			<PostRegistrationHandover
				ready={false}
				forcedState="preparing"
				onEnter={() => undefined}
				copy={copy}
			/>
		</Milestones>
	);
};

export const GroupInvitation: StoryObj = {
	name: 'Gruppen-Einladung: derselbe Warteraum, eigene Worte',
	globals: desktop1440Globals,
	render: () => <GroupJoin />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

/**
 * The whole run, so the fill can be watched. The gaps between steps are
 * made up for the demo — in the app the bar moves only when a step is done.
 */
const Run = () => {
	const progress = useHandoverProgress();
	const [, setTick] = useState(0);
	useLayoutEffect(() => {
		resetHandoverProgress();
		const timers = HANDOVER_MILESTONES.map((milestone, i) =>
			window.setTimeout(
				() => {
					markHandoverMilestone(milestone);
					setTick((n) => n + 1);
				},
				900 * (i + 1)
			)
		);
		return () => {
			timers.forEach(window.clearTimeout);
			resetHandoverProgress();
		};
	}, []);
	return (
		<>
			<PostRegistrationHandover
				ready={progress >= 100}
				onEnter={() => undefined}
			/>
			<Typography
				sx={{
					position: 'fixed',
					top: 8,
					right: 8,
					zIndex: 99,
					px: 1,
					fontSize: 11,
					fontFamily: 'monospace',
					bgcolor: 'rgba(255,255,255,.9)'
				}}
			>
				Vorführung: Abstände erfunden, Schritte echt ({progress} %)
			</Typography>
		</>
	);
};

export const WholeRun: StoryObj = {
	name: 'Ablauf zum Zuschauen',
	globals: desktop1440Globals,
	render: () => <Run />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

/* A Träger with its own brand colour (#1735): the stage dots and glow follow
   the primary colour instead of a fixed red. */
export const ReadyBluePrimary: StoryObj = {
	name: '4 — Alles geladen, blaue Trägerfarbe',
	globals: desktop1440Globals,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	parameters: { orisoSeed: '#1D4ED8' },
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, {
			cards: true,
			stageNotRed: true
		});
	}
};

/**
 * The step cards are a CAROUSEL with arrows and dots at every desktop size
 * (#2179, #2198; product owner, 2026-11-20). #2247 had turned them into a
 * static row of three without arrows or dots, from a misread of "nicht ewig
 * viel rumscrollen" — Frank meant cards cut off behind the button. Do not
 * turn this back into a static grid without the product owner.
 *
 * At every size: the cards end above the bar (nothing cut off), they are
 * sized from the free height with a square motif, at most one and a half
 * across, and the dots are there. Where the track scrolls (every normal
 * desktop window), the hover arrow moves exactly one card and a dot click
 * moves the track.
 */
const expectCarouselAtThisSize = async (
	canvasElement: HTMLElement,
	{ scrolls }: { scrolls: boolean }
) => {
	await expectWaitingRoomLayout(canvasElement, { cards: true });
	const doc = canvasElement.ownerDocument;
	const cards = [
		...doc.querySelectorAll<HTMLElement>('[data-cy^="handover-card-"]')
	].map((card) => card.getBoundingClientRect());
	const track = doc.querySelector<HTMLElement>(
		'[data-cy="handover-carousel"]'
	)!;
	const bar = doc
		.querySelector<HTMLElement>('[data-cy="registration-footer"]')!
		.getBoundingClientRect();
	expect(cards).toHaveLength(3);
	// Nothing cut off behind the bar.
	expect(cards[0].bottom).toBeLessThan(bar.top);
	// A carousel: the third card is not in view at the start.
	if (scrolls) {
		expect(track.scrollWidth).toBeGreaterThan(track.clientWidth + 1);
	}
	// The dots are always there.
	const dots = doc.querySelectorAll<HTMLButtonElement>(
		'[data-cy="handover-carousel-dots"] button'
	);
	expect(dots).toHaveLength(3);
	if (!scrolls) return;
	await expectArrowStepsOneCard(
		canvasElement,
		'handover-carousel',
		'handover-carousel-arrows'
	);
	// A dot moves the track to its card.
	track.scrollTo({ left: 0, behavior: 'auto' });
	await waitFor(() => expect(track.scrollLeft).toBe(0));
	await userEvent.click(dots[2]);
	await waitFor(() => expect(track.scrollLeft).toBeGreaterThan(0));
};

/** 1440×900 desktop: the carousel scrolls, arrows and dots work. */
export const ReadyDesktopCarousel: StoryObj = {
	name: '4 — Alles geladen: Karussell mit Pfeilen und Punkten (1440)',
	globals: desktop1440Globals,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectCarouselAtThisSize(canvasElement, { scrolls: true });
	}
};

export const ReadyQhd2560: StoryObj = {
	name: '4 — Alles geladen (großer Bildschirm 2560)',
	globals: { viewport: { value: 'desktop2560' } },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectCarouselAtThisSize(canvasElement, { scrolls: true });
	}
};

export const Ready4k3840: StoryObj = {
	name: '4 — Alles geladen (4K-Bildschirm 3840)',
	globals: { viewport: { value: 'desktop3840' } },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectCarouselAtThisSize(canvasElement, { scrolls: true });
	}
};

/** A 1366×768 laptop: smaller cards, still a carousel, nothing cut off. */
export const ReadyLaptop1366: StoryObj = {
	name: '4 — Alles geladen (Laptop 1366×768)',
	globals: { viewport: { value: 'desktop1366' } },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectCarouselAtThisSize(canvasElement, { scrolls: true });
	}
};

/**
 * 1920×1080 at 150 % browser zoom: so little height that the three small
 * cards fit side by side; nothing is cut off and the dots stay.
 */
export const ReadyZoom150: StoryObj = {
	name: '4 — Alles geladen (1920 bei 150 % Zoom)',
	globals: { viewport: { value: 'desktop1280x720' } },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectCarouselAtThisSize(canvasElement, { scrolls: false });
	}
};

/**
 * The first card's picture has words in it ("Was? Wo? Seit wann?"). In a
 * short window the picture is a low, wide strip; cropped around its centre
 * it lost "Was? Wo?" at 1280×633 and every word at 1024×506 (#2781). The
 * crop is anchored on the words instead: read from the rendered picture,
 * the rows it shows include all of them.
 */
const expectArtworkWordsWhole = async (canvasElement: HTMLElement) => {
	const img = canvasElement.ownerDocument.querySelector<HTMLImageElement>(
		'[data-cy="handover-card-write"] img'
	)!;
	await waitFor(() => expect(img.naturalHeight).toBeGreaterThan(0));
	const keep = processArtwork.writeGerman.keep!;
	await waitFor(() => {
		const box = img.getBoundingClientRect();
		const rows = visibleArtworkRows({
			boxWidth: box.width,
			boxHeight: box.height,
			naturalWidth: img.naturalWidth,
			naturalHeight: img.naturalHeight,
			positionY: parseFloat(
				getComputedStyle(img).objectPosition.split(' ')[1]
			)
		});
		// The picture really is cropped top and bottom here.
		expect(rows.bottom - rows.top).toBeLessThan(1);
		expect(rows.top).toBeLessThanOrEqual(keep.top + 0.005);
		expect(rows.bottom).toBeGreaterThanOrEqual(keep.bottom - 0.005);
	});
};

/**
 * A window too short for the smallest whole card keeps that card and scrolls
 * the page, as on a phone. The card used to shrink below its words there and
 * was cut off by its own row, the title half hidden (#2781).
 */
const expectWholeCardsInShortWindow = async (canvasElement: HTMLElement) => {
	const doc = canvasElement.ownerDocument;
	const view = doc.defaultView!;
	await waitFor(() => {
		const track = doc
			.querySelector<HTMLElement>('[data-cy="handover-carousel"]')!
			.getBoundingClientRect();
		const bar = doc
			.querySelector<HTMLElement>('[data-cy="registration-footer"]')!
			.getBoundingClientRect();
		const card = doc
			.querySelector<HTMLElement>('[data-cy="handover-card-write"]')!
			.getBoundingClientRect();
		// Its own row does not cut the card off.
		expect(card.bottom).toBeLessThanOrEqual(track.bottom + 1);
		// Title and text are whole: nothing left to scroll inside a card.
		doc.querySelectorAll<HTMLElement>(
			'[data-testid="handover-card-text"]'
		).forEach((text) =>
			expect(text.scrollHeight).toBeLessThanOrEqual(text.clientHeight + 1)
		);
		// The window is too short for it, so the page scrolls: far enough
		// to bring the whole card above the bar.
		const scrollable =
			doc.scrollingElement!.scrollHeight - view.innerHeight;
		expect(scrollable).toBeGreaterThan(0);
		expect(card.bottom + view.scrollY - scrollable).toBeLessThanOrEqual(
			bar.top + 1
		);
	});
};

/** 1280×633, the window the defect was reported in. */
export const ReadyShortWindow1280x633: StoryObj = {
	name: '4 — Alles geladen (kurzes Fenster 1280×633): Bildtext bleibt ganz',
	globals: { viewport: { value: 'desktop1280x633' } },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		await expectArtworkWordsWhole(canvasElement);
	}
};

/** The same window at 125 % zoom: the picture is down to its strip. */
export const ReadyShortWindowZoom125: StoryObj = {
	name: '4 — Alles geladen (1280×633 bei 125 % Zoom): Bildtext bleibt ganz',
	globals: { viewport: { value: 'desktop1024x506' } },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		await expectArtworkWordsWhole(canvasElement);
		await expectWholeCardsInShortWindow(canvasElement);
	}
};

/**
 * A wide and very low window: the cards are wide, so a 3rem strip of the
 * picture was too low for the three questions at any crop. The strip is at
 * least as high as the words need at this card width.
 */
export const ReadyWideLowWindow: StoryObj = {
	name: '4 — Alles geladen (breites, sehr niedriges Fenster 1600×400): Bildtext bleibt ganz',
	globals: { viewport: { value: 'desktop1600x400' } },
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		await expectArtworkWordsWhole(canvasElement);
		await expectWholeCardsInShortWindow(canvasElement);
	}
};

/**
 * Hover arrows (Frank, 2026-11-11): with a mouse and no trackpad the cards
 * could not be moved to the right. Hover near the right edge of the cards:
 * a strip with a round arrow fades in, a click moves one card, and then the
 * same appears on the left edge. Phones and tablets never show them.
 *
 * Shown in a 390 px window with a mouse; the desktop sizes are checked by
 * `ReadyDesktopCarousel` and the size stories above.
 */
export const ReadyHoverArrows: StoryObj = {
	name: '4c — Pfeile beim Darüberfahren (schmales Fenster, Maus)',
	globals: phone390Globals,
	render: () => <Waiting finished={HANDOVER_MILESTONES.length} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		await expectArrowStepsOneCard(
			canvasElement,
			'handover-carousel',
			'handover-carousel-arrows'
		);
		await revealHoverArrow(
			canvasElement,
			'start',
			'handover-carousel-arrows'
		);
	}
};

export const GroupInvitationHoverArrows: StoryObj = {
	name: 'Gruppen-Einladung: Pfeile beim Darüberfahren',
	globals: phone390Globals,
	render: () => <GroupJoin />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await revealHoverArrow(
			canvasElement,
			'end',
			'handover-carousel-arrows'
		);
	}
};
