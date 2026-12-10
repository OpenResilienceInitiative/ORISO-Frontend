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
	phone390Globals
} from '../../message/messageStoryShell';
import { PostRegistrationHandover } from './PostRegistrationHandover';
import { journeyHandoverCopy } from './journeyHandover';
import { endpoints } from '../../../resources/scripts/endpoints';
import {
	HANDOVER_MILESTONES,
	markHandoverMilestone,
	resetHandoverProgress,
	useHandoverProgress
} from './handoverProgress';
import { expectWaitingRoomLayout } from './waitingRoomLayoutContract';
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

const Waiting = ({
	finished,
	copy
}: {
	finished: number;
	copy?: React.ComponentProps<typeof PostRegistrationHandover>['copy'];
}) => (
	<Milestones finished={finished}>
		<PostRegistrationHandover
			ready={finished >= HANDOVER_MILESTONES.length}
			onEnter={() => undefined}
			copy={copy}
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

const UPLOADED_PICTURE_ID = '6b1f3c2e-4a5d-4e8f-9b70-1c2d3e4f5a6b';

const uploadedPicture = async () => {
	const canvas = new OffscreenCanvas(1200, 900);
	const context = canvas.getContext('2d')!;
	const sky = context.createLinearGradient(0, 0, 0, 900);
	sky.addColorStop(0, '#9cc9e8');
	sky.addColorStop(1, '#f4e3c3');
	context.fillStyle = sky;
	context.fillRect(0, 0, 1200, 900);
	context.fillStyle = '#5b7f4a';
	context.beginPath();
	context.ellipse(600, 900, 900, 260, 0, 0, Math.PI * 2);
	context.fill();
	context.fillStyle = '#f6c453';
	context.beginPath();
	context.arc(860, 240, 110, 0, Math.PI * 2);
	context.fill();
	return URL.createObjectURL(
		await canvas.convertToBlob({ type: 'image/png' })
	);
};

export const ReadyUploadedPictures: StoryObj = {
	name: '4d Eigene Bilder aus dem Boarding',
	globals: desktop1440Globals,
	async beforeEach() {
		const picture = await uploadedPicture();
		const journeyImage = endpoints.journeyImage;
		endpoints.journeyImage = (id) =>
			id === UPLOADED_PICTURE_ID ? picture : journeyImage(id);
		return () => {
			endpoints.journeyImage = journeyImage;
			URL.revokeObjectURL(picture);
		};
	},
	render: () => (
		<Waiting
			finished={HANDOVER_MILESTONES.length}
			copy={journeyHandoverCopy(
				{
					cards: [
						{
							id: 'write',
							title: { de: 'Sie schreiben uns' },
							text: {
								de: 'Erzählen Sie in Ruhe, was Sie gerade beschäftigt.'
							},
							image: UPLOADED_PICTURE_ID
						},
						{
							id: 'anonymous',
							title: { de: 'Anonym bleiben' },
							text: {
								de: 'Sie entscheiden, was Sie von sich erzählen.'
							},
							artwork: 'liveChat.anonymous'
						},
						{
							id: 'reply',
							title: { de: 'Wir antworten' },
							text: {
								de: 'Eine Beraterin meldet sich innerhalb von zwei Werktagen.'
							},
							image: UPLOADED_PICTURE_ID
						}
					]
				},
				'de'
			)}
		/>
	),
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		const picture = (key: string) =>
			canvasElement.ownerDocument.querySelector<HTMLImageElement>(
				`[data-cy="handover-card-${key}"] img`
			);
		await waitFor(() => {
			expect(picture('write')?.naturalWidth).toBe(1200);
		});
		await expect(picture('reply')?.getAttribute('src')).toBe(
			picture('write')?.getAttribute('src')
		);
		await expect(picture('write')?.alt).toBe('');
		await expect(getComputedStyle(picture('write')!).objectFit).toBe(
			'cover'
		);
		await expect(picture('reply')?.loading).toBe('lazy');
		await expect(picture('anonymous')?.getAttribute('src')).not.toBe(
			picture('write')?.getAttribute('src')
		);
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
		await expectWaitingRoomLayout(canvasElement);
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
