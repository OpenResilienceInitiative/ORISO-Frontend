/**
 * Templates/ConsultantSessionStage — the wired consultant view as Frank
 * wants to see it before any app wiring: list column + chat card + side
 * room + FAB, all real organisms (see `__storybook__/ConsultantSessionStage`).
 *
 * Every story follows the viewport: use the toolbar (Phone 390 / Tablet 834
 * / Desktop 1280 / Desktop 1440) or `_shots/shoot.mjs`, which shoots each
 * story at 1280×820, 1440×900 and 390×844.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { a11yExcept } from '../../../.storybook/a11yExceptions';
import {
	expectNoResizeRing,
	expectResizeRing,
	expectRestingPillNeutral,
	holdGrip
} from '../../../.storybook/resizeGripAssertions';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
	ConsultantSessionStage,
	MOUNT_SETTLE_MS
} from './__storybook__/ConsultantSessionStage';
import { PANEL_WIDTH_STORAGE_KEY, STAGE_LAYOUT } from './stageLayout';
import { BOTTOM_TOLERANCE_PX } from '../messageSubmitInterface/timelineFollow';
import {
	CLIENT_NAME,
	COUNSELLOR_NAME,
	stageRoute,
	SUPERVISOR_NAME,
	THREAD_ROOT_ID
} from './__storybook__/chatStageFixtures';
import { phone390Globals } from '../message/messageStoryShell';
import {
	expectComposerOnOneRow,
	expectToolbarOnOneLine
} from '../../../.storybook/composerRowAssertions';
import './chatStage.styles.scss';

const CHAT_ROOM_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=1320-38278';
const FAB_MENU_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=9748-60084';
const CHANNEL_MENU_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=9763-62964';

const desktop1280Globals = { viewport: { value: 'desktop1280' } };
const desktop1440Globals = { viewport: { value: 'desktop1440' } };

const meta = {
	title: 'Templates/ConsultantSessionStage',
	component: ConsultantSessionStage,
	tags: ['autodocs'],
	/**
	 * The stage persists the dragged panel width (`chatStage_panelWidth`), and
	 * Storybook runs every story of a file in ONE iframe — so without this a
	 * story that drags the divider silently decides the next story's layout.
	 * Each story starts from its own args.
	 */
	beforeEach: () => {
		try {
			window.localStorage.removeItem(PANEL_WIDTH_STORAGE_KEY);
		} catch {
			/* private mode: nothing was persisted anyway */
		}
	},
	parameters: {
		// #1338: while the thread scrolls under the header, the call buttons and the
		// menu icon are partly covered in these stories; their size is as designed.
		a11y: a11yExcept({
			'target-size': [
				'.sessionMenu__videoCallButtons .button__item',
				'.sessionMenu__icon'
			]
		}),
		layout: 'fullscreen',
		router: { initialPath: stageRoute },
		design: [
			{
				type: 'figma',
				name: 'Chat with threads',
				url: CHAT_ROOM_FIGMA_URL
			},
			{ type: 'figma', name: 'FAB menu', url: FAB_MENU_FIGMA_URL },
			{
				type: 'figma',
				name: 'Channel menu card',
				url: CHANNEL_MENU_FIGMA_URL
			}
		],
		viewport: {
			options: {
				desktop1280: {
					name: 'Desktop 1280 (with list column)',
					styles: { width: '1280px', height: '820px' },
					type: 'desktop'
				}
			}
		},
		docs: {
			description: {
				component:
					'Consultant session stage composed from the real list column, session header, MessageTimeline, composer, SidePanel and ChannelSwitcherFab. ' +
					'Stories (a)–(e) are the decisions Frank asked to see on 04.09.: supervision inside the card vs. second card, list snapped to the icon rail, thread + supervision at once, phone main/secondary with the FAB. ' +
					'The former (f) "FAB label topic vs. person" was retired after T20 fixed the card labels ("Supervisionschat", "Thread #n"); the person shows in the preview line.'
			}
		}
	}
} satisfies Meta<typeof ConsultantSessionStage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Real chat parts on stage: list rows, session header, bubbles, composers. */
const expectStageParts = async (
	canvasElement: HTMLElement,
	{ composers, bubblesAtLeast }: { composers: number; bubblesAtLeast: number }
) => {
	await waitFor(
		() => {
			expect(
				canvasElement.querySelectorAll(
					'.textarea__wrapper-send-message'
				).length
			).toBe(composers);
			expect(
				canvasElement.querySelectorAll('.messageItem').length
			).toBeGreaterThanOrEqual(bubblesAtLeast);
		},
		{ timeout: 10_000 }
	);
};

const expectFabClearsComposer = async (
	fab: HTMLElement,
	composer: HTMLElement
) => {
	await waitFor(() => {
		const clearance =
			composer.getBoundingClientRect().top -
			fab.getBoundingClientRect().bottom;
		expect(clearance).toBeGreaterThanOrEqual(15);
	});
};

const paneWidths = (canvasElement: HTMLElement) => ({
	main:
		canvasElement
			.querySelector('[data-cy="stage-main"]')
			?.getBoundingClientRect().width ?? 0,
	panel:
		canvasElement
			.querySelector('[data-cy="stage-panel-slot"]')
			?.getBoundingClientRect().width ?? 0,
	list:
		canvasElement
			.querySelector('[data-cy="stage-list"]')
			?.getBoundingClientRect().width ?? 0
});

/**
 * T22: the composer's action bar scrolls horizontally when the pane is
 * narrow — the expand icon (last button) stays fully reachable and never
 * slides under the send button, which keeps its place at the right.
 * `overflow: 'expected'` (phone, narrow panel) insists that the bar
 * actually overflows; `'either'` (D10: the snapped list gives the panel
 * room) checks the reachability rule whether or not it overflows.
 */
const expectActionBarScrolls = async (
	pane: HTMLElement,
	{ overflow = 'expected' }: { overflow?: 'expected' | 'either' } = {}
) => {
	const bar = pane.querySelector<HTMLElement>('.composerToolbar--default')!;
	const buttons = Array.from(bar.querySelectorAll('button'));
	const expand = buttons[buttons.length - 1];
	const send = pane.querySelector<HTMLElement>('.sendButton')!;
	if (overflow === 'expected') {
		await waitFor(() =>
			expect(bar.scrollWidth).toBeGreaterThan(bar.clientWidth)
		);
	}
	const sendBox = send.getBoundingClientRect();
	// The bar itself ends before the send button: whatever overflows is
	// clipped inside the bar, never painted under the button.
	await expect(bar.getBoundingClientRect().right).toBeLessThanOrEqual(
		sendBox.left + 1
	);
	await expect(getComputedStyle(bar).overflowX).toBe('auto');
	bar.scrollLeft = bar.scrollWidth;
	await waitFor(() => {
		const barBox = bar.getBoundingClientRect();
		const box = expand.getBoundingClientRect();
		expect(box.left).toBeGreaterThanOrEqual(barBox.left - 1);
		expect(box.right).toBeLessThanOrEqual(barBox.right + 1);
		expect(box.right).toBeLessThanOrEqual(sendBox.left + 1);
	});
	bar.scrollLeft = 0;
};

/**
 * T23 (desktop): the action bar starts with the scroll-to-newest arrow —
 * a real arrow glyph — with no reserved space for the phone's back arrow.
 */
const expectDesktopActionBarStart = async (pane: HTMLElement) => {
	const bar = pane.querySelector<HTMLElement>('.composerToolbar--default')!;
	const first = bar.querySelector('button')!;
	await expect(first.getAttribute('data-cy')).toBe(
		'composer-scroll-to-newest'
	);
	await expect(bar.querySelector('[data-cy="composer-back"]')).toBeNull();
	await expect(
		first.querySelector('[data-testid="ArrowDownwardIcon"]')
	).not.toBeNull();
	const field = pane.querySelector<HTMLElement>('.textarea__inputWrapper')!;
	await expect(
		first.getBoundingClientRect().left - field.getBoundingClientRect().left
	).toBeLessThanOrEqual(16);
};

/**
 * T30: the VISIBLE avatar (48 px inside the 60 px frame with its 6 px
 * white ring) sits at the timeline's 16 px inset on both sides — Figma
 * 1320:38278 "Chat Container" — so bubbles and avatars are as close to
 * the card edge as the design draws them, in the main chat and the panel.
 */
const expectAvatarsAtCardInset = async (pane: HTMLElement) => {
	const timeline = pane.querySelector<HTMLElement>(
		'.session__content, .sidePanel__timeline'
	)!;
	const box = timeline.getBoundingClientRect();
	await expect(getComputedStyle(timeline).paddingRight).toBe('16px');
	const items = Array.from(
		pane.querySelectorAll<HTMLElement>('.messageItem')
	);
	const outgoing = items.filter((item) =>
		item.classList.contains('messageItem--right')
	);
	const incoming = items.filter(
		(item) =>
			!item.classList.contains('messageItem--right') &&
			item.querySelector('.messageItem__avatar')
	);
	await expect(outgoing.length).toBeGreaterThan(0);
	await expect(incoming.length).toBeGreaterThan(0);
	const ring = 6;
	// The rows animate in (`.messageItem` enters at scale 0.98) — measure
	// once they have settled.
	await waitFor(() => {
		for (const item of outgoing) {
			const avatar = item
				.querySelector('.messageItem__avatar')!
				.getBoundingClientRect();
			expect(Math.round(box.right - (avatar.right - ring))).toBe(16);
		}
		for (const item of incoming) {
			const avatar = item
				.querySelector('.messageItem__avatar')!
				.getBoundingClientRect();
			expect(Math.round(avatar.left + ring - box.left)).toBe(16);
		}
	});
};

/**
 * T35: with a side panel open every desktop composer rests at one line —
 * card height ≤ 84 px (border + dock + toolbar strip) + one line + 36 px
 * (editor inset + dock + border) — and grows with the typed content.
 */
const expectCompactComposers = async (canvasElement: HTMLElement) => {
	const shells = Array.from(
		canvasElement.querySelectorAll<HTMLElement>(
			'.textarea__wrapper-send-message'
		)
	);
	await expect(shells.length).toBe(2);
	for (const shell of shells) {
		await expect(
			shell.classList.contains('textarea__wrapper-send-message--compact')
		).toBe(true);
		const editor = shell.querySelector<HTMLElement>('.ProseMirror')!;
		const lineHeight = Number.parseFloat(
			getComputedStyle(editor.firstElementChild || editor).lineHeight
		);
		await waitFor(() => {
			// One line plus rounding — a second line would add a whole
			// line-height (the browsers round the 21–22.4 px line and the
			// two 1 px borders differently, hence the quarter line).
			expect(shell.getBoundingClientRect().height).toBeLessThanOrEqual(
				84 + 36 + lineHeight * 1.25
			);
			expect(editor.getBoundingClientRect().height).toBeLessThanOrEqual(
				lineHeight * 1.5
			);
		});
		await expect(shell.querySelector('.dragHandle')).not.toBeNull();
	}
	// Checklist 14 (review v11 / B2): both composers rest at the SAME
	// height — the panel's field must not sit 2 px taller than the main
	// chat's (108 vs 106 was the flush-vs-compact drift). Product owner,
	// 02.12.2026: a pane wide enough puts the bar beside the text (one
	// row, 56 px field); the rule holds between composers of one layout.
	const oneRow = shells.map((shell) => shell.hasAttribute('data-one-row'));
	await waitFor(() => {
		if (oneRow[0] !== oneRow[1]) return;
		const [first, second] = shells.map(
			(shell) => shell.getBoundingClientRect().height
		);
		expect(Math.abs(first - second)).toBeLessThanOrEqual(1);
		const [firstField, secondField] = shells.map(
			(shell) =>
				shell
					.querySelector<HTMLElement>('.textarea__input')!
					.getBoundingClientRect().height
		);
		expect(Math.abs(firstField - secondField)).toBeLessThanOrEqual(1);
	});
	// Typing three lines into the panel's composer grows it by two lines
	// (D1: 20 px lines — measured from the editor, minus 2 px rounding).
	const panelShell = canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-panel"] .textarea__wrapper-send-message'
	)!;
	const panelEditor = panelShell.querySelector<HTMLElement>('.ProseMirror')!;
	const panelLine = Number.parseFloat(
		getComputedStyle(panelEditor.firstElementChild || panelEditor)
			.lineHeight
	);
	const oneLine = panelShell.getBoundingClientRect().height;
	await userEvent.click(panelEditor);
	await userEvent.keyboard(
		'Zeile eins{Shift>}{Enter}{/Shift}Zeile zwei{Shift>}{Enter}{/Shift}Zeile drei'
	);
	await waitFor(() =>
		expect(
			panelShell.getBoundingClientRect().height
		).toBeGreaterThanOrEqual(oneLine + 2 * panelLine - 2)
	);
	// Cleared → back to one line (+8 px rounding slack, as in (g)).
	(panelEditor as any).editor?.commands.clearContent(true);
	await waitFor(() =>
		expect(panelShell.getBoundingClientRect().height).toBeLessThanOrEqual(
			oneLine + 8
		)
	);
	(document.activeElement as HTMLElement | null)?.blur();
};

/**
 * Header rows sit 12 px below the card edge (Frank, 2 Dec 2026: 4 px higher
 * than before, so the 48 px avatar rings get 10 px of air above the
 * hairline). The main left block additionally moves up 2px so its bottom
 * matches the outlined menu above the divider. The panel's row box starts
 * at the card edge (it carries the inset and the tint itself).
 */
const expectHeaderRowsAtCardTop = async (canvasElement: HTMLElement) => {
	const card = canvasElement.querySelector<HTMLElement>('.chatStage__card')!;
	const cardInnerTop =
		card.getBoundingClientRect().top +
		Number.parseFloat(getComputedStyle(card).borderTopWidth);
	const mainRow = canvasElement.querySelector<HTMLElement>(
		'.sessionInfo__headerWrapper'
	)!;
	const mainStack = canvasElement.querySelector<HTMLElement>(
		'.sessionInfo__memberStack'
	)!;
	const panelRow =
		canvasElement.querySelector<HTMLElement>('.panelHeader__row')!;
	const panelStack = canvasElement.querySelector<HTMLElement>(
		'.panelHeader__participants'
	)!;
	await expect(
		Math.round(mainRow.getBoundingClientRect().top - cardInnerTop)
	).toBe(12);
	// Approved header geometry: larger avatars, unchanged row, left block up 2px.
	await expect(
		Math.round(mainStack.getBoundingClientRect().top - cardInnerTop)
	).toBe(8);
	await expect(
		Math.round(panelRow.getBoundingClientRect().top - cardInnerTop)
	).toBe(0);
	await expect(
		Math.round(panelStack.getBoundingClientRect().top - cardInnerTop)
	).toBe(10);
	// Nothing sits between the card edge and the header: the header is
	// the pane's first box and starts on the card's inner edge.
	const mainHeader = canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-main"] .sessionInfo'
	)!;
	const panelHeader = canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-panel"] .panelHeader'
	)!;
	await expect(
		Math.round(mainHeader.getBoundingClientRect().top - cardInnerTop)
	).toBe(0);
	await expect(
		Math.round(panelHeader.getBoundingClientRect().top - cardInnerTop)
	).toBe(0);
	// Frank, 2 Dec 2026: the row 4 px higher (12 + 2 above it) and 10 px of
	// air below it, so the avatar rings clear the hairline; the hairline
	// itself stays on the same y (T3). The panel's row carries the inset
	// itself (its tint reaches the card edge).
	await expect(getComputedStyle(mainHeader).paddingTop).toBe('12px');
	await expect(getComputedStyle(panelHeader).paddingTop).toBe('0px');
	await expect(getComputedStyle(mainRow).paddingTop).toBe('2px');
	await expect(getComputedStyle(panelRow).paddingTop).toBe('14px');
	await expect(getComputedStyle(mainRow).paddingBottom).toBe('10px');
	await expect(getComputedStyle(panelRow).paddingBottom).toBe('10px');
};

/**
 * T40: dual mode — exactly ONE bordered box around each composer. The
 * outer shell has no border; it keeps only the card's outer bottom corner
 * (main column: bottom-left, side panel: bottom-right = the card's own
 * radius) and 0 on the inner corners; the field is the bordered box with
 * corners ≤ 4 px and takes the freed inset (it fills the shell).
 */
const expectSingleBoxComposers = async (canvasElement: HTMLElement) => {
	const card = canvasElement.querySelector<HTMLElement>('.chatStage__card')!;
	const cardRadius = getComputedStyle(card).borderTopLeftRadius;
	await expect(cardRadius).toBe('28px');
	const radii = (el: Element) => {
		const cs = getComputedStyle(el);
		return {
			tl: cs.borderTopLeftRadius,
			tr: cs.borderTopRightRadius,
			br: cs.borderBottomRightRadius,
			bl: cs.borderBottomLeftRadius
		};
	};
	const borderWidths = (el: Element) => {
		const cs = getComputedStyle(el);
		return [
			cs.borderTopWidth,
			cs.borderRightWidth,
			cs.borderBottomWidth,
			cs.borderLeftWidth
		];
	};
	for (const [pane, corner] of [
		['stage-main', 'bottom-left'],
		['stage-panel', 'bottom-right']
	] as const) {
		const root = canvasElement.querySelector<HTMLElement>(
			`[data-cy="${pane}"]`
		)!;
		const shell = root.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		const field = root.querySelector<HTMLElement>('.textarea__input')!;
		await expect(shell.getAttribute('data-flush-corner')).toBe(corner);
		// The shell: no border, no frame.
		await expect(borderWidths(shell)).toEqual(['0px', '0px', '0px', '0px']);
		const r = radii(shell);
		await expect(r.tl).toBe('0px');
		await expect(r.tr).toBe('0px');
		if (corner === 'bottom-left') {
			await expect(r.bl).toBe(cardRadius);
			await expect(r.br).toBe('0px');
		} else {
			await expect(r.br).toBe(cardRadius);
			await expect(r.bl).toBe('0px');
		}
		// The field: the one bordered box (1 px at rest, 2 px while the
		// composer is selected — the test runner focuses it), corners ≤ 4 px.
		const fieldBorders = borderWidths(field);
		await expect(['1px', '2px']).toContain(fieldBorders[0]);
		await expect(new Set(fieldBorders).size).toBe(1);
		// T44 (round 7): the field's OUTER bottom corner is the card's
		// corner minus the 16 px inset (28 − 16 = 12) — the "double
		// radius"; the three other corners stay ≤ 4 px.
		const fieldRadii = radii(field);
		const outerRadius = `${Number.parseFloat(cardRadius) - 16}px`;
		const outerCorner = corner === 'bottom-left' ? 'bl' : 'br';
		await expect(fieldRadii[outerCorner]).toBe(outerRadius);
		for (const [key, value] of Object.entries(fieldRadii)) {
			if (key === outerCorner) continue;
			expect(Number.parseFloat(value)).toBeLessThanOrEqual(4);
		}
		// No other bordered box between the dock and the editor.
		const bordered = Array.from(
			root.querySelectorAll<HTMLElement>('.messageSubmit__wrapper *')
		).filter(
			(el) =>
				el.contains(field) &&
				el !== field &&
				borderWidths(el).some((w) => Number.parseFloat(w) > 0)
		);
		await expect(bordered).toEqual([]);
		// The freed inset went to the field: it fills the shell.
		const shellBox = shell.getBoundingClientRect();
		const fieldBox = field.getBoundingClientRect();
		await expect(Math.round(fieldBox.left - shellBox.left)).toBe(0);
		await expect(Math.round(shellBox.right - fieldBox.right)).toBe(0);
		await expect(Math.round(fieldBox.top - shellBox.top)).toBe(0);
		await expect(Math.round(shellBox.bottom - fieldBox.bottom)).toBe(0);
		// T45: the send button sticks to the field's top-right corner —
		// flush, no gap (its 4 px corner meets the field's 4 px corner).
		const sendBox = root
			.querySelector<HTMLElement>('.textarea__buttons .sendButton')!
			.getBoundingClientRect();
		await expect(
			Math.abs(sendBox.right - fieldBox.right)
		).toBeLessThanOrEqual(1);
		await expect(Math.abs(sendBox.top - fieldBox.top)).toBeLessThanOrEqual(
			1
		);
		// T46: the field ends 16 px before the card edge on its outer side
		// (main column: left, panel: right) — the pane's dock, like the
		// bubbles — and 16 px before the hairline on the inner side
		// (measured from the pane's inner edge — the joined panel carries
		// the 1 px hairline as its left border).
		const paneBox = root.getBoundingClientRect();
		const paneStyle = getComputedStyle(root);
		const paneInnerLeft =
			paneBox.left + Number.parseFloat(paneStyle.borderLeftWidth);
		const paneInnerRight =
			paneBox.right - Number.parseFloat(paneStyle.borderRightWidth);
		await expect(Math.round(fieldBox.left - paneInnerLeft)).toBe(16);
		await expect(Math.round(paneInnerRight - fieldBox.right)).toBe(16);
		// … and 16 px above the card's bottom edge at EVERY desktop width
		// (review v11 B-1: `$fromDesktopWide` used to drop the dock's
		// bottom padding at ≥ 1367 px, so the field sat on the card edge
		// and the 12 px outer corner was cut off).
		const paneInnerBottom =
			paneBox.bottom - Number.parseFloat(paneStyle.borderBottomWidth);
		await expect(Math.round(paneInnerBottom - fieldBox.bottom)).toBe(16);
		// The drag pill sits on the field's top edge (no frame above it).
		const pill = root
			.querySelector('.dragHandle__pill')!
			.getBoundingClientRect();
		await expect(
			Math.abs((pill.top + pill.bottom) / 2 - fieldBox.top)
		).toBeLessThanOrEqual(1);
	}
};

/**
 * T41: the supervision header is unmistakable — its surface, hairline and
 * channel tag carry the pink accent, the supervision composer's field
 * border too; a thread header stays neutral.
 */
/** T49: supervision uses the canonical assistant presentation, with the
 * recorded supervision topic separate from the configurable assistant sender.
 * The notice remains first in the timeline and has no generic system chrome. */
const CARIMAT_ORGANISM_PARTS = [
	'.carimatMessageFrame.erstantwort',
	'.carimatMessageFrame__row',
	'.carimatMessageFrame__avatarColumn > .carimatMessageFrame__avatar > .carimatMessageFrame__avatarIcon > svg',
	'.carimatMessageFrame__content',
	'.carimatMessageFrame__header > .carimatMessageFrame__name',
	'.carimatMessageFrame__header > .carimatMessageFrame__subtitle',
	'.carimatMessageFrame__bubble.erstantwort__bubble > p',
	'.carimatMessageFrame__bubble > .carimatMessageFrame__topic'
];
const expectCarimatOrganism = async (
	item: HTMLElement,
	{ topic, subtitle }: { topic: string; subtitle: string }
) => {
	for (const part of CARIMAT_ORGANISM_PARTS) {
		await expect(item.querySelector(part), part).not.toBeNull();
	}
	const message = within(item);
	await expect(message.getByText('Carimat', { exact: true })).toBeVisible();
	await expect(message.getByText(topic, { exact: true })).toBeVisible();
	await expect(message.getByText(subtitle, { exact: true })).toBeVisible();
	await expect(item.querySelector('.messageItem__kebabButton')).toBeNull();
	await expect(
		item.querySelector('.messageItem__message--systemNotification')
	).toBeNull();
	await expect(item.querySelector('.messageItem__avatar--bot')).toBeNull();
};

/** Width inside a header row's inline padding (what title and actions share). */
const rowContentWidth = (row: HTMLElement) => {
	const cs = getComputedStyle(row);
	return Math.round(
		row.getBoundingClientRect().width -
			parseFloat(cs.paddingLeft) -
			parseFloat(cs.paddingRight)
	);
};

const panelTint = async (canvasElement: HTMLElement) => {
	// The field border is measured at rest — a selected composer wears the
	// 2 px `primary` focus border instead (#597, Frontend#1134). A freshly
	// mounted panel composer may take focus AFTER our first blur (its
	// autofocus runs a tick later), so the blur is repeated inside the
	// wait: every retry drops the focus again and the 240 ms `all`
	// transition then has 3 s to settle on the 1 px rest border (review
	// B2 D-5 — the single blur + 1 s default timeout flaked 1/2).
	const focusRing = (() => {
		const hex = getComputedStyle(document.documentElement)
			.getPropertyValue('--m3-primary')
			.trim();
		const n = parseInt(hex.replace('#', ''), 16);
		return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
	})();
	// The composer wears TWO different focused borders, and the first version
	// of this guard only knew one of them: `--m3-primary-container` (#597,
	// the selected-composer ring) AND `$inputBorderActive` #cc1e1c from
	// `messageSubmitInterface.styles.scss` `:focus-within`. The second one
	// slipped straight through, which is why (d2) read rgb(204, 30, 28) and
	// failed 2 runs in 3 once the file grew past ~70 stories.
	//
	// The second half of the bug was WHERE the value was read: the old code
	// waited for a settled state and then measured afterwards, so the
	// composer's autofocus had a whole tick to come back between the wait
	// and the read. The border is now captured INSIDE the settled state and
	// returned from here, so what is asserted is what was verified.
	const inputBorderActive = 'rgb(204, 30, 28)';
	let restingComposerBorder = '';
	await waitFor(
		() => {
			const input = canvasElement.querySelector<HTMLElement>(
				'[data-cy="stage-panel"] .textarea__input'
			);
			expect(input).not.toBeNull();
			const active = document.activeElement as HTMLElement | null;
			if (active && active !== document.body) {
				active.blur();
			}
			expect(
				canvasElement.querySelector(
					'.textarea__wrapper-send-message--selected'
				)
			).toBeNull();
			// Nothing inside the panel may hold focus — `:focus-within` is
			// what paints the active border, so this is the root condition
			// rather than another colour to exclude.
			expect(
				canvasElement
					.querySelector('[data-cy="stage-panel"]')!
					.contains(document.activeElement)
			).toBe(false);
			const field = getComputedStyle(input!);
			expect(field.borderTopWidth).toBe('1px');
			expect(field.borderTopColor).not.toBe(focusRing);
			expect(field.borderTopColor).not.toBe(inputBorderActive);
			restingComposerBorder = field.borderTopColor;
		},
		{ timeout: 5000, interval: 50 }
	);
	const header = canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-panel"] .panelHeader'
	)!;
	const cs = getComputedStyle(header);
	const divider = header.querySelector<HTMLElement>('.panelHeader__divider')!;
	// T48: the tint is painted on the name row (Frank, 2 Dec 2026: so it
	// follows the row at larger text sizes) and stops at the hairline —
	// `tintHeight` is how far down it reaches (px), `hairlineY` where the
	// hairline actually sits under the header's top edge.
	const row = header.querySelector<HTMLElement>('.panelHeader__row')!;
	const tintHeight = Math.round(
		row.getBoundingClientRect().bottom - header.getBoundingClientRect().top
	);
	return {
		kind: header.getAttribute('data-kind'),
		surface: cs.backgroundColor,
		tint: getComputedStyle(row).backgroundColor,
		tintHeight,
		hairlineY: Math.round(
			divider.getBoundingClientRect().top -
				header.getBoundingClientRect().top
		),
		hairline: getComputedStyle(divider).borderTopColor,
		tag: getComputedStyle(header.querySelector('.panelHeader__kindButton')!)
			.backgroundColor,
		// Captured while the composer was verified to be at rest — see above.
		composerBorder: restingComposerBorder,
		composerAccent: canvasElement
			.querySelector(
				'[data-cy="stage-panel"] .textarea__wrapper-send-message'
			)
			?.getAttribute('data-accent')
	};
};

/**
 * The channel card must hang below the header — never over the title —
 * and (T33) open left-aligned with its trigger, the channel tag: card left
 * edge = trigger left edge ± 1 px.
 */
const expectMenuBelowHeader = async (canvasElement: HTMLElement) => {
	const menu = canvasElement.querySelector<HTMLElement>(
		'[data-cy="panel-header-channel-menu"]'
	)!;
	const hairline = canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-panel"] .panelHeader__divider'
	)!;
	await expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
		hairline.getBoundingClientRect().bottom - 1
	);
	const trigger = canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-panel"] [data-cy="panel-header-channel-options"]'
	)!;
	const card = menu.querySelector<HTMLElement>('.channelMenu')!;
	await waitFor(() =>
		expect(
			Math.abs(
				card.getBoundingClientRect().left -
					trigger.getBoundingClientRect().left
			)
		).toBeLessThanOrEqual(1)
	);
};

/** (a) Frank's choice: the supervision room joined inside the chat card. */
export const SupervisionInsideTheCard: Story = {
	name: '(a) Supervision inside the card',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 0
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		await expect(
			canvasElement.querySelectorAll('.sessionsListItem').length
		).toBe(3);
		await expect(
			canvasElement.querySelector('.sessionsListItem--active')
		).not.toBeNull();
		// D10: the list snaps to the icon rail while the panel is open.
		await expectListSnappedToRail(canvasElement);
		await expect(
			canvasElement.querySelector('.sessionInfo')
		).not.toBeNull();
		await expect(
			canvas.getByText(SUPERVISOR_NAME, {
				selector: '.panelHeader__titleName'
			})
		).toBeVisible();
		// The side room never shows the client's name.
		await expect(
			canvasElement.querySelector('[data-cy="stage-panel"]')
				?.textContent ?? ''
		).not.toContain(CLIENT_NAME);
		// T22: the panel's action bar keeps expand reachable (it scrolls
		// when narrow; with the D10 rail the panel has room at 1280).
		await expectActionBarScrolls(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="stage-panel"]'
			)!,
			{ overflow: 'either' }
		);
		// T23: desktop bar starts with the arrow-down, nothing reserved.
		await expectDesktopActionBarStart(
			canvasElement.querySelector<HTMLElement>('[data-cy="stage-main"]')!
		);
		// T30: avatars at the 16 px inset, both panes.
		await expectAvatarsAtCardInset(
			canvasElement.querySelector<HTMLElement>('[data-cy="stage-main"]')!
		);
		await expectAvatarsAtCardInset(
			canvasElement.querySelector<HTMLElement>('[data-cy="stage-panel"]')!
		);
		// Same card: the panel is a child of the `.session` card.
		await expect(
			canvasElement.querySelector('.session [data-cy="stage-panel"]')
		).not.toBeNull();
		// T3: both hairlines end on the same y.
		const mainRow = canvasElement.querySelector(
			'.sessionInfo__headerWrapper'
		)!;
		const panelDivider = canvasElement.querySelector(
			'.panelHeader__divider'
		)!;
		await expect(
			Math.round(
				mainRow.getBoundingClientRect().bottom -
					panelDivider.getBoundingClientRect().top
			)
		).toBe(1);
		// T2: the real handle sits on the panel's start edge, pill centred.
		const handle = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel-handle"]'
		)!;
		await expect(handle).not.toBeNull();
		const pill = handle.querySelector('.sessionsList__resizeHandlePill')!;
		const slot = canvasElement.querySelector(
			'[data-cy="stage-panel-slot"]'
		)!;
		const h = slot.getBoundingClientRect();
		const p = pill.getBoundingClientRect();
		await expect(
			Math.abs(p.top + p.height / 2 - (h.top + h.height / 2))
		).toBeLessThanOrEqual(1);
		// T13/T34: the list handle is centred in the VISIBLE gap between the
		// list cards and the chat card (centre = midpoint of the rightmost
		// list card edge … card.left), and that gap is the Figma 24 px
		// (1320:38278) — no wider, equal on both sides of the handle.
		const listHandle = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-list-handle"]'
		)!;
		const listCardsRightNow = () =>
			Math.max(
				...Array.from(
					canvasElement.querySelectorAll('.sessionsListItem')
				).map((item) => item.getBoundingClientRect().right)
			);
		const cardBox = canvasElement
			.querySelector('.chatStage__card')!
			.getBoundingClientRect();
		const listPill = listHandle
			.querySelector('.sessionsList__resizeHandlePill')!
			.getBoundingClientRect();
		// (the list rows enter at scale 0.98 — measure once they settled)
		await waitFor(() =>
			expect(
				Math.abs(
					cardBox.left -
						listCardsRightNow() -
						STAGE_LAYOUT.LIST_CARD_GAP
				)
			).toBeLessThanOrEqual(1)
		);
		const listCardsRight = listCardsRightNow();
		const gapMid = (listCardsRight + cardBox.left) / 2;
		await expect(
			Math.abs(listPill.left + listPill.width / 2 - gapMid)
		).toBeLessThanOrEqual(1);
		const handleBox = listHandle.getBoundingClientRect();
		await expect(
			Math.abs(handleBox.left + handleBox.width / 2 - gapMid)
		).toBeLessThanOrEqual(1);
		// T6: the composer's drag pill exists in the panel too.
		await expect(
			canvasElement.querySelector('[data-cy="stage-panel"] .dragHandle')
		).not.toBeNull();
		// T39/T43: header rows start at the card's top padding (16 + 2).
		await expectHeaderRowsAtCardTop(canvasElement);
		// T40: one bordered box per composer, outer corner = card radius.
		await expectSingleBoxComposers(canvasElement);
		// T41: the supervision header wears the accent; the main chat's
		// own header stays white. T48 (Frank, 06.09.): the tint covers ONLY
		// the name row — it is painted down to the hairline and stops there,
		// the channel-chip row underneath sits on the plain surface.
		const supervisionTint = await panelTint(canvasElement);
		await expect(supervisionTint.kind).toBe('supervision');
		const whiteHeader = getComputedStyle(
			canvasElement.querySelector('[data-cy="stage-main"] .sessionInfo')!
		).backgroundColor;
		await expect(supervisionTint.surface).toBe(whiteHeader);
		await expect(supervisionTint.tint).not.toBe('rgba(0, 0, 0, 0)');
		await expect(supervisionTint.tintHeight).toBe(
			supervisionTint.hairlineY
		);
		await expect(supervisionTint.composerAccent).toBe('supervision');
		// T35: dual mode — both composers rest at ONE line (toolbar strip +
		// one line + insets, no spare space under the placeholder) and grow
		// while typing; the drag pill stays.
		await expectCompactComposers(canvasElement);
		// T16: desktop — the scroll-to-newest arrow leads every action bar,
		// the phone-only back arrow is absent.
		await expect(
			canvasElement.querySelectorAll(
				'[data-cy="composer-scroll-to-newest"]'
			).length
		).toBe(2);
		await expect(
			canvasElement.querySelector('[data-cy="composer-back"]')
		).toBeNull();
		for (const bar of Array.from(
			canvasElement.querySelectorAll('.composerToolbar--default')
		)) {
			await expect(
				bar.querySelector('button')?.getAttribute('data-cy')
			).toBe('composer-scroll-to-newest');
		}
		// D6: the composer toolbar's arrow is THE scroll-to-newest control —
		// the old desktop FAB (`session__scrollToBottom`) never renders next
		// to it, in NEITHER pane (B2 drops the FAB block in
		// SessionItemComponent AND the composer's lookup of it in
		// messageSubmitInterfaceComponent — both carry a TODO(B2) marker).
		for (const pane of ['stage-main', 'stage-panel']) {
			await expect(
				canvasElement.querySelector(
					`[data-cy="${pane}"] .session__scrollToBottom`
				)
			).toBeNull();
		}
		await expect(
			canvasElement.querySelector('.session__scrollToBottom')
		).toBeNull();
		// The panel's arrow scrolls the panel timeline, not the main chat.
		const panelTimeline = canvasElement.querySelector<HTMLElement>(
			'[data-cy="side-panel-timeline"]'
		)!;
		panelTimeline.scrollTop = 0;
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="stage-panel"] [data-cy="composer-scroll-to-newest"]'
			)!
		);
		await waitFor(() =>
			expect(
				panelTimeline.scrollHeight -
					panelTimeline.clientHeight -
					panelTimeline.scrollTop
			).toBeLessThanOrEqual(1)
		);
		// T5: no chevron collapse button at the list edge.
		await expect(
			canvasElement.querySelector('.sessionsList__resizeToggle')
		).toBeNull();
		// T8: no "•••" next to the topic tag.
		await expect(canvasElement.textContent ?? '').not.toContain('•••');
		// Review 05.09.: with the panel open the main title must end in an
		// ellipsis before the call buttons — never underneath them.
		const title = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .sessionInfo__username h3'
		)!;
		const actions = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .sessionInfo__headerWrapper > .sessionMenu__wrapper'
		)!;
		await expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(
			actions.getBoundingClientRect().left + 0.5
		);
	}
};

/**
 * (a-1440) The same card at Desktop 1440 — T44/T45/T46 (field's outer corner
 * 12 px, send button flush in the field's corner, field 16 px before the
 * card edge) and the header offsets (T43) hold at the wider toolbar
 * viewport too. Same play as (a).
 */
/**
 * Frank, 2 Dec 2026: a counselling centre with a very long name. The
 * postcode keeps its own container, the name stays on one line and is
 * shortened with an ellipsis; on own messages the postcode sits left of the
 * house, so the name shortens toward the left, away from the avatar.
 */
const LONG_AGENCY_NAME =
	'Katholische Beratungsstelle für Ehe-, Familien- und Lebensfragen Mainz-Altstadt';

const expectShortAgencyLines = async (
	canvasElement: HTMLElement,
	{ withIncoming }: { withIncoming: boolean }
) => {
	const lines = await waitFor(() => {
		const found = [
			...canvasElement.querySelectorAll<HTMLElement>('.agencyLine')
		];
		expect(found.length).toBeGreaterThanOrEqual(1);
		return found;
	});
	for (const line of lines) {
		const postcode = line.querySelector<HTMLElement>(
			'[data-cy="agency-postcode"]'
		)!;
		const name = line.querySelector<HTMLElement>(
			'[data-cy="agency-name"]'
		)!;
		const icon = line.querySelector<HTMLElement>(
			'[data-testid="agency-icon"]'
		)!;
		await expect(postcode.textContent).toBe('55116');
		// One line, shortened, and the full line stays in the tooltip.
		await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		await expect(getComputedStyle(name).textOverflow).toBe('ellipsis');
		await expect(line.getBoundingClientRect().height).toBeLessThan(24);
		await expect(line.title).toBe(`55116 ${LONG_AGENCY_NAME}`);
		const p = postcode.getBoundingClientRect();
		const n = name.getBoundingClientRect();
		const i = icon.getBoundingClientRect();
		if (line.classList.contains('agencyLine--own')) {
			// name … | postcode | house (avatar side)
			await expect(n.right).toBeLessThanOrEqual(p.left + 0.5);
			await expect(p.right).toBeLessThanOrEqual(i.left + 0.5);
		} else {
			// house | postcode | name …
			await expect(i.right).toBeLessThanOrEqual(p.left + 0.5);
			await expect(p.right).toBeLessThanOrEqual(n.left + 0.5);
		}
	}
	await expect(
		canvasElement.querySelector('.agencyLine--own')
	).not.toBeNull();
	// The avatar ring still cuts the own bubble's corner (Frank, 2 Dec 2026):
	// the taller sender block must not push the avatar below the bubble, and
	// name and centre stay left of the ring.
	for (const item of canvasElement.querySelectorAll<HTMLElement>(
		'.messageItem--right:has(.agencyLine--own)'
	)) {
		const bubble = item
			.querySelector('.messageItem__message')!
			.getBoundingClientRect();
		const avatar = item
			.querySelector('.messageItem__avatar')!
			.getBoundingClientRect();
		const sender = item
			.querySelector('.messageItem__senderInfo')!
			.getBoundingClientRect();
		const nameRow = item
			.querySelector('.messageItem__senderInfoName')!
			.getBoundingClientRect();
		const centre = item
			.querySelector('.agencyLine--own')!
			.getBoundingClientRect();
		await expect(avatar.top).toBeLessThan(bubble.bottom - 8);
		await expect(avatar.left).toBeLessThan(bubble.right);
		await expect(nameRow.top).toBeGreaterThanOrEqual(bubble.bottom);
		await expect(Math.max(nameRow.right, centre.right)).toBeLessThanOrEqual(
			avatar.left
		);
		await expect(sender.bottom).toBeLessThanOrEqual(avatar.bottom + 1);
	}
	// On the phone only the main chat is on screen: the asker's messages
	// carry no centre, the supervisor's are in the other room.
	if (withIncoming)
		await expect(
			canvasElement.querySelector('.agencyLine--incoming')
		).not.toBeNull();
};

export const SupervisionLongAgencyName: Story = {
	name: '(a-long) Supervision inside the card — long centre name',
	globals: desktop1440Globals,
	args: { ...SupervisionInsideTheCard.args, agencyName: LONG_AGENCY_NAME },
	play: async ({ canvasElement }) =>
		expectShortAgencyLines(canvasElement, { withIncoming: true })
};

export const SupervisionLongAgencyNamePhone: Story = {
	name: '(a-long-390) Long centre name — Phone 390',
	globals: phone390Globals,
	args: { ...SupervisionInsideTheCard.args, agencyName: LONG_AGENCY_NAME },
	play: async ({ canvasElement }) =>
		expectShortAgencyLines(canvasElement, { withIncoming: false })
};

export const SupervisionInsideTheCard1440: Story = {
	name: '(a-1440) Supervision inside the card — Desktop 1440',
	globals: desktop1440Globals,
	args: SupervisionInsideTheCard.args,
	play: async (context) => {
		// The toolbar viewport must really be 1440 wide, otherwise this is
		// (a) twice.
		await expect(window.innerWidth).toBeGreaterThanOrEqual(1440);
		await SupervisionInsideTheCard.play!(context);
		// Product owner, 02.12.2026 (dev v2.0.19 showed the bar in two rows
		// with the placeholder peeking between the buttons): the main chat's
		// composer is ONE row — tools beside the one-line text, no label
		// text outside sr-only. The 520 px side room has no room for that;
		// its bar stays above the text, still on one line.
		const { canvasElement } = context;
		await expectComposerOnOneRow(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="stage-main"] .textarea__wrapper-send-message'
			)!
		);
		await expectToolbarOnOneLine(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="stage-panel"] .textarea__wrapper-send-message'
			)!
		);
	}
};

/**
 * (a-grip) FE#1134 (Frank, 2026-11-30): the side panel's grip held, the
 * PANEL wears the 2 px active ring — an overlay 1 px inside it, rounded
 * like the card's inner corner, above the docked composer — while the chat
 * card keeps its resting 1 px line (the #597 focus ring must not take over
 * because the grip inside the card has the focus). The list grip held,
 * the card wears the ring and the list none.
 */
export const PanelGripRingsThePanel: Story = {
	name: '(a-grip) Held grips ring what they resize',
	globals: desktop1440Globals,
	args: SupervisionInsideTheCard.args,
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const card =
			canvasElement.querySelector<HTMLElement>('.chatStage__card')!;
		const panel = canvasElement.querySelector<HTMLElement>(
			'.chatStage__panel > .sidePanel'
		)!;
		const panelGrip = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel-handle"]'
		)!;
		await expectRestingPillNeutral(panelGrip);
		const restingLine = {
			width: getComputedStyle(card).borderTopWidth,
			colour: getComputedStyle(card).borderTopColor
		};
		await expect(restingLine.width).toBe('1px');

		const release = await holdGrip(panelGrip);
		await expect(document.activeElement).toBe(panelGrip);
		await expectResizeRing(panel, { hostBorder: false });
		const ring = getComputedStyle(panel, '::after');
		// Flush against the card's line: a gap would read as a double line
		// (Frank 2026-11-30). Its right corners follow the card's inner curve,
		// so the card's clip leaves the full 2 px.
		await expect([ring.top, ring.right, ring.bottom]).toEqual([
			'0px',
			'0px',
			'0px'
		]);
		const cardRadius = Number.parseFloat(
			getComputedStyle(card).borderTopRightRadius
		);
		await expect(Number.parseFloat(ring.borderTopRightRadius)).toBe(
			cardRadius - 1
		);
		await expect(Number.parseFloat(ring.borderBottomRightRadius)).toBe(
			cardRadius - 1
		);
		// Above the panel's docked composer.
		const composerZ = Number(
			getComputedStyle(
				panel.querySelector<HTMLElement>('.messageSubmit__wrapper') ??
					panel
			).zIndex
		);
		await expect(Number(ring.zIndex)).toBeGreaterThan(
			Number.isNaN(composerZ) ? 0 : composerZ
		);
		// The card keeps its resting line and wears no ring of its own.
		await expect(getComputedStyle(card).borderTopWidth).toBe(
			restingLine.width
		);
		await expect(getComputedStyle(card).borderTopColor).toBe(
			restingLine.colour
		);
		await expectNoResizeRing(card);
		await release();
		// Still focused after the release: still the resting line.
		await expect(document.activeElement).toBe(panelGrip);
		await expect(getComputedStyle(card).borderTopWidth).toBe(
			restingLine.width
		);
		await waitFor(() =>
			expect(getComputedStyle(panel, '::after').content).toBe('none')
		);

		// The list grip held: the card wears the ring, the list none.
		const listGrip = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-list-handle"]'
		)!;
		const listRelease = await holdGrip(listGrip);
		await expectResizeRing(card);
		await expectNoResizeRing(
			canvasElement.querySelector<HTMLElement>('[data-cy="stage-list"]')!
		);
		await listRelease();
	}
};

/**
 * (a4) Frank, 02.12.2026 (replaces *4 of 01.12.): a focused ("selected")
 * composer puts the focus ring on its inner field and its drag pill takes
 * the same active colour; at rest the pill is neutral. Checked on the
 * panel's composer and on the main chat's.
 */
export const FocusedComposerPillTakesActiveColour: Story = {
	name: '(a4) Desktop 1440 — focused composer: field ring and drag pill in the active colour',
	globals: desktop1440Globals,
	args: SupervisionInsideTheCard.args,
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const activeBorder = (() => {
			const hex = getComputedStyle(document.documentElement)
				.getPropertyValue('--m3-primary')
				.trim();
			const n = parseInt(hex.replace('#', ''), 16);
			return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
		})();
		for (const pane of ['stage-panel', 'stage-main']) {
			const shell = canvasElement.querySelector<HTMLElement>(
				`[data-cy="${pane}"] .textarea__wrapper-send-message`
			)!;
			const pill = shell.querySelector<HTMLElement>('.dragHandle__pill')!;
			const resting = getComputedStyle(pill).backgroundColor;
			await userEvent.click(shell.querySelector('.ProseMirror')!);
			await waitFor(() =>
				expect(
					shell.classList.contains(
						'textarea__wrapper-send-message--selected'
					)
				).toBe(true)
			);
			const field = shell.querySelector<HTMLElement>('.textarea__input')!;
			await waitFor(() =>
				expect(getComputedStyle(field).borderTopColor).toBe(
					activeBorder
				)
			);
			await waitFor(() =>
				expect(getComputedStyle(pill).backgroundColor).toBe(
					activeBorder
				)
			);
			expect(resting).not.toBe(activeBorder);
		}
	}
};

/**
 * (a2) T7: the side room opens with the system notice "Supervision durch
 * Bettina B. …" as its first item — the real `[SYSTEM_NOTIFICATION]` bubble
 * the timeline renders, no panel-specific markup. The play scrolls the
 * panel to the top so the screenshot shows it.
 */
export const SupervisionSystemNoticeAtTheTop: Story = {
	name: '(a2) Supervision — system notice at the top of the side room',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 0
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const timeline = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"] .sidePanel__timeline'
		)!;
		await expect(timeline).not.toBeNull();
		// The panel opens at its newest message; wait for that, then go up.
		await waitFor(() => expect(timeline.scrollTop).toBeGreaterThan(0));
		await new Promise((resolve) => setTimeout(resolve, 500));
		timeline.scrollTop = 0;
		const notice = canvas.getByText(/Supervision durch Bettina B\./);
		await waitFor(() => expect(notice).toBeVisible());
		const noticeRect = notice.getBoundingClientRect();
		const timelineRect = timeline.getBoundingClientRect();
		await expect(noticeRect.top).toBeGreaterThanOrEqual(timelineRect.top);
		await expect(noticeRect.bottom).toBeLessThanOrEqual(
			timelineRect.bottom
		);
		// First item of the supervision timeline. T49 (Frank, 06.09.): it is
		// the SAME organism as the main chat's Carimat message ("Carimat /
		// Ihre ersten Schritte", `ErstantwortSequence` → `CarimatMessageFrame`):
		// robot in the ringed avatar frame, assistant name + subtitle kicker,
		// recorded supervision topic inside the bubble —
		// and, like Carimat, no kebab and none of the generic
		// system-notification chrome.
		const firstItem = timeline.querySelector<HTMLElement>('.messageItem')!;
		await expect(firstItem.contains(notice)).toBe(true);
		await expectCarimatOrganism(firstItem, {
			topic: 'Supervision',
			subtitle: 'Systembenachrichtigung'
		});
		// Wording matches the UI: the plus sits next to the mail glyph.
		await expect(notice.textContent).toContain(
			'über das Plus neben dem Mail-Symbol'
		);
	}
};

/** (b) The alternative to compare: a second chat card next to the first. */
export const SupervisionAsSecondCard: Story = {
	name: '(b) Supervision as second card',
	globals: desktop1280Globals,
	args: { panel: 'supervision', panelVariant: 'card', supervisionUnread: 1 },
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		await expect(
			canvasElement.querySelector('.session [data-cy="stage-panel"]')
		).toBeNull();
		await expect(
			canvasElement.querySelector('.sidePanel--card')
		).not.toBeNull();
	}
};

/**
 * (c) D10: the snap to the icon rail is the DEFAULT now — (a) and (d)
 * show it at 1280. This story is the comparison: the list column stays
 * expanded next to an open panel (`snapList: false`), which at 1280 AND
 * 1440 leaves the two panes below the 520 px floor (1440 − 420 − 36 =
 * 984 < 2 × 520) — so there is no viewport in the toolbar where the
 * expanded list "fits"; the rule snaps at both.
 */
export const ListExpandedNoSnap: Story = {
	name: '(c) List column NOT snapped while panel open — comparison (D10: snap is the default)',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		snapList: false,
		listWidth: 420,
		panelWidth: 400
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		await expect(
			canvasElement
				.querySelector('[data-cy="stage-list"]')
				?.getAttribute('data-list-mode')
		).toBe('expanded');
		const widths = paneWidths(canvasElement);
		await expect(widths.list).toBeGreaterThan(STAGE_LAYOUT.RAIL_WIDTH);
		// The price of the expanded list: at least one pane below the floor.
		await expect(Math.min(widths.main, widths.panel)).toBeLessThan(
			STAGE_LAYOUT.MIN_PANE_WIDTH
		);
	}
};

/** D10: with a panel open the list column sits in the icon rail by default. */
const expectListSnappedToRail = async (canvasElement: HTMLElement) => {
	await expect(
		canvasElement
			.querySelector('[data-cy="stage-list"]')
			?.getAttribute('data-list-mode')
	).toBe('rail');
	const widths = paneWidths(canvasElement);
	await expect(widths.list).toBeLessThanOrEqual(STAGE_LAYOUT.RAIL_WIDTH + 1);
	await expect(widths.main).toBeGreaterThanOrEqual(
		STAGE_LAYOUT.MIN_PANE_WIDTH
	);
	await expect(widths.panel).toBeGreaterThanOrEqual(
		STAGE_LAYOUT.MIN_PANE_WIDTH
	);
};

/** (d) Thread occupies the panel; the FAB menu offers Thread #2 + Supervision. */
export const ThreadAndSupervisionOpenAtOnce: Story = {
	name: '(d) Thread and supervision open at once',
	globals: desktop1280Globals,
	args: {
		panel: 'thread',
		panelVariant: 'inside',
		openThreads: 2,
		supervisionUnread: 2,
		threadUnread: 0
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 9
		});
		// D10: the list snaps to the icon rail while the panel is open.
		await expectListSnappedToRail(canvasElement);
		// T40: the thread panel's composer is a single box as well.
		await expectSingleBoxComposers(canvasElement);
		// T41: a thread header is neutral — white like the main header.
		const threadTint = await panelTint(canvasElement);
		await expect(threadTint.kind).toBe('thread');
		await expect(threadTint.surface).toBe(
			getComputedStyle(
				canvasElement.querySelector(
					'[data-cy="stage-main"] .sessionInfo'
				)!
			).backgroundColor
		);
		await expect(threadTint.composerAccent).toBe('default');
		// T1: with a panel open the FAB steps back; the panel header's
		// channel icon opens the same options (Thread #2 + Supervision).
		await expect(
			canvasElement.querySelector('[data-cy="channel-switcher-fab"]')
		).toBeNull();
		const options = canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="panel-header-channel-options"]'
		)!;
		await expect(options).toHaveAttribute('aria-haspopup', 'menu');
		// T19: the word visibly opens a menu — chevron present, turns open.
		const chevron = options.querySelector<HTMLElement>(
			'[data-cy="panel-header-kind-chevron"]'
		)!;
		await expect(chevron).not.toBeNull();
		await userEvent.click(options);
		await expect(options).toHaveAttribute('aria-expanded', 'true');
		const menu = await canvas.findByRole('menu');
		const items = within(menu).getAllByRole('menuitem');
		// T20/T27/T29: the card is the app's menu organism — eyebrow and
		// title describe the function; supervision first (⇧S), then the
		// threads by their latest message, the shown one current. Review v6:
		// the NUMBER follows the root message — the newer thread ranks
		// first but is "Thread #2"; the original stays "Thread #1" / ⇧1.
		await expect(
			canvasElement.querySelector(
				'.channelMenu .chatMenuDropdown__subtitle'
			)?.textContent
		).toBe('Weitere Gespräche');
		await expect(
			canvasElement.querySelector('.channelMenu .chatMenuDropdown__title')
				?.textContent
		).toBe('Threads und Supervision');
		await expect(items).toHaveLength(3);
		await expect(items[0]).toHaveAttribute(
			'data-channel-id',
			'supervision'
		);
		await expect(items[0].textContent).toContain('Supervisionschat');
		await expect(items[0].textContent).toContain('⇧S');
		await expect(items[1]).toHaveAttribute('data-channel-id', '$thread-2');
		await expect(items[1].textContent).toContain('Thread #2');
		await expect(items[1].textContent).toContain('⇧2');
		await expect(items[2]).toHaveAttribute(
			'data-channel-id',
			THREAD_ROOT_ID
		);
		await expect(items[2].textContent).toContain('Thread #1');
		await expect(items[2].textContent).toContain('⇧1');
		await expect(items[2]).toHaveAttribute('aria-current', 'true');
		// T28: each row's "Author: last message…" runs two lines (the
		// organism's 17 px description line), then the ellipsis.
		const previews = items.map(
			(item) =>
				item.querySelector('[data-cy="channel-menu-preview"]')
					?.textContent ?? ''
		);
		await expect(previews[0]).toContain(`${COUNSELLOR_NAME}:`);
		await expect(previews[2]).toContain(`${CLIENT_NAME}:`);
		items.forEach((item) => {
			const preview = item.querySelector<HTMLElement>(
				'[data-cy="channel-menu-preview"]'
			)!;
			const style = getComputedStyle(preview);
			expect(style.webkitLineClamp).toBe('2');
			expect(preview.getBoundingClientRect().height).toBeLessThanOrEqual(
				2 * parseFloat(style.lineHeight) + 1
			);
			expect(preview.scrollHeight).toBeGreaterThan(preview.clientHeight);
		});
		await expectMenuBelowHeader(canvasElement);
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(canvasElement.querySelector('[role="menu"]')).toBeNull()
		);
		await expect(options).toHaveAttribute('aria-expanded', 'false');
		// T6: the thread composer carries the drag pill as well.
		await expect(
			canvasElement.querySelector('[data-cy="stage-panel"] .dragHandle')
		).not.toBeNull();
	}
};

/** The panel's channel word / counterpart name as the stage shows them. */
const panelTitle = (canvasElement: HTMLElement) => ({
	kind:
		canvasElement.querySelector('[data-cy="panel-header-kind-label"]')
			?.textContent ?? '',
	name:
		canvasElement.querySelector('[data-cy="panel-header-name"]')
			?.textContent ?? ''
});

/** Open the panel header's channel menu and pick a channel by id. */
const pickChannelFromHeader = async (
	canvasElement: HTMLElement,
	channelId: string
) => {
	const canvas = within(canvasElement);
	await userEvent.click(
		canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="panel-header-channel-options"]'
		)!
	);
	const menu = await canvas.findByRole('menu');
	await userEvent.click(
		within(menu)
			.getAllByRole('menuitem')
			.find((item) => item.getAttribute('data-channel-id') === channelId)!
	);
	await waitFor(() =>
		expect(canvasElement.querySelector('[role="menu"]')).toBeNull()
	);
};

/**
 * (d2) T15: jump between channels while a panel is open — the header menu
 * lists every thread and the supervision, the shown one marked, and swaps
 * the panel content: thread → supervision → thread.
 */
export const PanelChannelMenuSwitchesChannels: Story = {
	name: '(d2) Panel header menu — thread → supervision → thread (T15)',
	globals: desktop1280Globals,
	args: {
		panel: 'thread',
		panelVariant: 'inside',
		openThreads: 2,
		supervisionUnread: 2
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 9
		});
		// T26: the channel line names the shown thread with its card number.
		await expect(panelTitle(canvasElement).kind).toBe('Thread #1');
		await expect(panelTitle(canvasElement).name).toBe(CLIENT_NAME);
		// The menu lists all three channels; the shown thread is current.
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="panel-header-channel-options"]'
			)!
		);
		const items = within(await canvas.findByRole('menu')).getAllByRole(
			'menuitem'
		);
		await expect(
			items.map((i) => i.getAttribute('data-channel-id'))
		).toEqual(['supervision', '$thread-2', THREAD_ROOT_ID]);
		await expect(items[2]).toHaveAttribute('aria-current', 'true');
		await expect(items[0].textContent).toContain('2');
		await userEvent.keyboard('{Escape}');
		// Selecting another thread preserves that exact channel identity.
		await pickChannelFromHeader(canvasElement, '$thread-2');
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Thread #2')
		);
		const secondThreadOptions =
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="panel-header-channel-options"]'
			)!;
		await userEvent.click(secondThreadOptions);
		const secondThreadItems = within(
			await canvas.findByRole('menu')
		).getAllByRole('menuitem');
		await expect(secondThreadItems[1]).toHaveAttribute(
			'aria-current',
			'true'
		);
		await userEvent.keyboard('{Escape}');
		const threadTint = await panelTint(canvasElement);
		// → supervision
		await pickChannelFromHeader(canvasElement, 'supervision');
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Supervision')
		);
		await expect(panelTitle(canvasElement).name).toBe(SUPERVISOR_NAME);
		(document.activeElement as HTMLElement | null)?.blur();
		// T41: supervision header ≠ thread header — surface, hairline, tag
		// and the composer's field border all change with the channel.
		const supervisionTint = await panelTint(canvasElement);
		await expect(threadTint.kind).toBe('thread');
		await expect(supervisionTint.kind).toBe('supervision');
		// T48: both surfaces are white; the supervision header carries the
		// tint as an image that ends at the hairline, the thread header none.
		await expect(supervisionTint.surface).toBe(threadTint.surface);
		await expect(supervisionTint.tint).not.toBe('rgba(0, 0, 0, 0)');
		await expect(supervisionTint.tintHeight).toBe(
			supervisionTint.hairlineY
		);
		await expect(threadTint.tint).toBe('rgba(0, 0, 0, 0)');
		await expect(supervisionTint.hairline).not.toBe(threadTint.hairline);
		await expect(supervisionTint.tag).not.toBe(threadTint.tag);
		await expect(supervisionTint.composerBorder).not.toBe(
			threadTint.composerBorder
		);
		const root = getComputedStyle(document.documentElement);
		const toRgb = (hex: string) => {
			const n = parseInt(hex.replace('#', ''), 16);
			return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
		};
		const fixedDim = toRgb(
			root.getPropertyValue('--m3-primary-fixed-dim').trim()
		);
		await expect(supervisionTint.hairline).toBe(fixedDim);
		await expect(supervisionTint.tag).toBe(fixedDim);
		await expect(supervisionTint.composerBorder).toBe(fixedDim);
		// Frank, 2 Dec 2026: every hairline wears its pennant's colour.
		await expect(threadTint.hairline).toBe(threadTint.tag);
		await expect(threadTint.tag).toBe(
			toRgb(root.getPropertyValue('--m3-surface-container-high').trim())
		);
		await expect(
			canvasElement.querySelector('[data-cy="stage-panel"]')
				?.textContent ?? ''
		).not.toContain(CLIENT_NAME);
		// → back to the thread
		await pickChannelFromHeader(canvasElement, THREAD_ROOT_ID);
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Thread #1')
		);
		await expect(panelTitle(canvasElement).name).toBe(CLIENT_NAME);
		// The FAB stays hidden throughout — the header is the switcher.
		await expect(
			canvasElement.querySelector('[data-cy="channel-switcher-fab"]')
		).toBeNull();
	}
};

/**
 * (d3) T20 keyboard: the card opens with focus on the current row; arrows,
 * Home and End move it; Escape closes and returns focus to the channel
 * button; ⇧S jumps to the supervision chat, ⇧1 back to the original
 * thread (its number is fixed by its root message, review v6).
 */
export const PanelChannelCardKeyboardAndShortcuts: Story = {
	name: '(d3) Panel channel card — keyboard, shortcuts, below the header (T19/T20)',
	globals: desktop1280Globals,
	args: {
		panel: 'thread',
		panelVariant: 'inside',
		openThreads: 2,
		supervisionUnread: 1
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 9
		});
		const options = canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="panel-header-channel-options"]'
		)!;
		await userEvent.click(options);
		const items = within(await canvas.findByRole('menu')).getAllByRole(
			'menuitem'
		);
		// Focus lands on the current row (the shown thread, third row).
		await waitFor(() => expect(document.activeElement).toBe(items[2]));
		await userEvent.keyboard('{ArrowDown}');
		await expect(document.activeElement).toBe(items[0]);
		await userEvent.keyboard('{ArrowUp}');
		await expect(document.activeElement).toBe(items[2]);
		await userEvent.keyboard('{Home}');
		await expect(document.activeElement).toBe(items[0]);
		await userEvent.keyboard('{End}');
		await expect(document.activeElement).toBe(items[2]);
		await expectMenuBelowHeader(canvasElement);
		// Escape: closed, focus back on the channel button.
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(canvasElement.querySelector('[role="menu"]')).toBeNull()
		);
		await expect(document.activeElement).toBe(options);
		// ⇧S → supervision.
		await userEvent.click(options);
		await canvas.findByRole('menu');
		await userEvent.keyboard('{Shift>}S{/Shift}');
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Supervision')
		);
		await expect(panelTitle(canvasElement).name).toBe(SUPERVISOR_NAME);
		// ⇧1 → the original thread (third row, but "Thread #1").
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="panel-header-channel-options"]'
			)!
		);
		await canvas.findByRole('menu');
		await userEvent.keyboard('{Shift>}1{/Shift}');
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Thread #1')
		);
		await expect(panelTitle(canvasElement).name).toBe(CLIENT_NAME);
	}
};

/**
 * (d6) T27: the channel card IS the app's menu organism ("Chatraum
 * Einstellungen"): the same rows, the same hover — the pale blue
 * surface (D3: Figma "Hellblau" #e7effc via `--oriso-menu-hover-surface`)
 * with the label and icon in `primary`, never the pink — on a card with
 * a hint of `primary-fixed`. T29/D4: eyebrow "Weitere Gespräche" and
 * title say what the card does. T36: no switch on the supervision row.
 */
export const PanelChannelCardOrganismHover: Story = {
	name: '(d6) Panel channel card — organism rows, hover tint (T27/T29; T36: no switch)',
	globals: desktop1280Globals,
	args: {
		panel: 'thread',
		panelVariant: 'inside',
		openThreads: 2,
		supervisionUnread: 2
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 9
		});
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="panel-header-channel-options"]'
			)!
		);
		const menu = await canvas.findByRole('menu');
		const card = canvasElement.querySelector<HTMLElement>('.channelMenu')!;
		// The organism: card, header, divider, rows.
		await expect(card.classList.contains('chatMenuDropdown')).toBe(true);
		await expect(
			card.querySelector('.chatMenuDropdown__subtitle')?.textContent
		).toBe('Weitere Gespräche');
		await expect(
			card.querySelector('.chatMenuDropdown__title')?.textContent
		).toBe('Threads und Supervision');
		await expect(
			card.querySelector('.chatMenuDropdown__divider')
		).not.toBeNull();
		const items = within(menu).getAllByRole('menuitem');
		items.forEach((item) => {
			expect(item.classList.contains('chatMenuDropdown__item')).toBe(
				true
			);
			expect(
				item.querySelector('.chatMenuDropdown__itemIcon')
			).not.toBeNull();
			expect(
				item.querySelector('.chatMenuDropdown__itemTitle')
			).not.toBeNull();
			expect(
				item.querySelector('.chatMenuDropdown__itemShortcut')
			).not.toBeNull();
			expect(
				item.querySelector('.chatMenuDropdown__itemDescription')
			).not.toBeNull();
		});
		// The selected and focused rows use the shared menu surface alias.
		// Its light tint follows the generated on-secondary-container role.
		const root = getComputedStyle(document.documentElement);
		const secondaryFixed = root
			.getPropertyValue('--oriso-menu-hover-surface')
			.trim();
		const engineHover = root
			.getPropertyValue('--m3-on-secondary-container')
			.trim();
		await expect(secondaryFixed.toLowerCase()).toBe(
			engineHover.toLowerCase()
		);
		const primary = root.getPropertyValue('--m3-primary').trim();
		const primaryFixed = root.getPropertyValue('--m3-primary-fixed').trim();
		const toRgb = (hex: string) => {
			const n = parseInt(hex.replace('#', ''), 16);
			return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
		};
		await expect(secondaryFixed).toMatch(/^#/);
		const selected = items.find(
			(item) => item.getAttribute('aria-current') === 'true'
		)!;
		// (the organism fades its surface in over 150 ms — wait for it)
		await waitFor(() =>
			expect(getComputedStyle(selected).backgroundColor).toBe(
				toRgb(secondaryFixed)
			)
		);
		await waitFor(() =>
			expect(
				getComputedStyle(
					selected.querySelector('.chatMenuDropdown__itemTitle')!
				).color
			).toBe(toRgb(primary))
		);
		// Hover and keyboard focus share one rule in the organism; a
		// synthetic hover cannot switch CSS `:hover`, so the keyboard walks
		// onto a row (focus-visible) and the `:hover` selector is checked in
		// the stylesheet itself.
		const hovered = items[1];
		await expect(getComputedStyle(hovered).backgroundColor).not.toBe(
			toRgb(secondaryFixed)
		);
		await userEvent.keyboard('{ArrowUp}');
		await waitFor(() => expect(document.activeElement).toBe(hovered));
		await waitFor(() =>
			expect(getComputedStyle(hovered).backgroundColor).toBe(
				toRgb(secondaryFixed)
			)
		);
		await waitFor(() =>
			expect(
				getComputedStyle(
					hovered.querySelector('.chatMenuDropdown__itemIcon')!
				).color
			).toBe(toRgb(primary))
		);
		// Never the pink on a row.
		await expect(getComputedStyle(hovered).backgroundColor).not.toBe(
			toRgb(primaryFixed)
		);
		const hoverRule = Array.from(document.styleSheets)
			.flatMap((sheet) => {
				try {
					return Array.from(sheet.cssRules) as CSSStyleRule[];
				} catch {
					return [];
				}
			})
			.find(
				(rule) =>
					rule.selectorText?.includes(
						'.chatMenuDropdown__item:hover'
					) && rule.style?.backgroundColor
			);
		await expect(hoverRule?.style.backgroundColor).toContain(
			'--oriso-menu-hover-surface'
		);
		await userEvent.keyboard('{ArrowDown}');
		// T36: the supervision row is a plain menu row — no switch, nothing
		// but `menuitem`s inside `role="menu"` (review v8 structural finding).
		const supervisionRow = items[0];
		await expect(supervisionRow).toHaveAttribute(
			'data-channel-id',
			'supervision'
		);
		await expect(
			card.querySelector('[role="switch"], input[type="checkbox"]')
		).toBeNull();
		for (const child of Array.from(menu.children)) {
			expect(child.getAttribute('role')).toBe('none');
			expect(child.children.length).toBe(1);
			expect(child.firstElementChild?.getAttribute('role')).toBe(
				'menuitem'
			);
		}
		await expect(supervisionRow).not.toHaveAttribute('aria-disabled');
		await userEvent.click(supervisionRow);
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Supervision')
		);
	}
};

/**
 * (d4) Review v6: on the desktop the FAB disappears the moment a pick
 * opens the panel — focus must not fall to <body>: the panel header's
 * channel button takes it.
 */
export const FabPickHandsFocusToThePanelHeader: Story = {
	name: '(d4) Desktop — a pick from the FAB opens the panel and hands focus to its channel button (review v6)',
	globals: desktop1280Globals,
	args: {
		panel: null,
		panelVariant: 'inside',
		openThreads: 2,
		supervisionUnread: 1
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 1,
			bubblesAtLeast: 6
		});
		const fab = canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="channel-switcher-fab"]'
		)!;
		await expect(fab).not.toBeNull();
		await userEvent.click(fab);
		const items = within(await canvas.findByRole('menu')).getAllByRole(
			'menuitem'
		);
		await userEvent.click(
			items.find(
				(item) => item.getAttribute('data-channel-id') === 'supervision'
			)!
		);
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Supervision')
		);
		// The FAB is gone (the header is the switcher now) …
		await expect(
			canvasElement.querySelector('[data-cy="channel-switcher-fab"]')
		).toBeNull();
		// … and focus sits on the header's channel button, not on <body>.
		await waitFor(() =>
			expect(document.activeElement).toBe(
				canvasElement.querySelector(
					'[data-cy="panel-header-channel-options"]'
				)
			)
		);
		// From there the keyboard carries on: the card opens on Enter.
		await userEvent.keyboard('{Enter}');
		await canvas.findByRole('menu');
	}
};

/**
 * (d4b) Review B2 N-1: the panel opens AFTER mount (FAB pick) — the main
 * composer re-frames from framed (196) to flush (106) over a 240 ms
 * transition. The auto-height effect must not lock the mid-transition
 * height (138 = MIN_HEIGHT_COMPACT_DESKTOP) in `--composer-height`: once the
 * transition settled both composers rest at ONE line and the same height.
 */
export const PanelOpensAfterMountComposersSettleEqual: Story = {
	name: '(d4b) Desktop — panel opens after mount: both composers settle at one line (review B2 N-1)',
	globals: desktop1280Globals,
	args: {
		panel: null,
		panelVariant: 'inside',
		openThreads: 2,
		supervisionUnread: 1
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 1,
			bubblesAtLeast: 6
		});
		const fab = canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="channel-switcher-fab"]'
		)!;
		await userEvent.click(fab);
		const items = within(await canvas.findByRole('menu')).getAllByRole(
			'menuitem'
		);
		await userEvent.click(
			items.find(
				(item) => item.getAttribute('data-channel-id') === 'supervision'
			)!
		);
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Supervision')
		);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 6
		});
		// #1613: measure once the re-frame has run out. It is not one 240 ms
		// transition: the mid-flight lock (138) animates in first, and the
		// settle re-measure animates on to 106 — on a slow runner that took
		// longer than a fixed pause. Wait for both shells to be compact and
		// no longer animating; a height that stays wrong still fails below.
		await waitFor(
			() => {
				for (const shell of canvasElement.querySelectorAll<HTMLElement>(
					'.textarea__wrapper-send-message'
				)) {
					expect(
						shell.classList.contains(
							'textarea__wrapper-send-message--compact'
						)
					).toBe(true);
					expect(shell.getAnimations()).toHaveLength(0);
				}
			},
			{ timeout: 5_000 }
		);
		await expectCompactComposers(canvasElement);
	}
};

/**
 * (d5) Review v6: six open threads — the header card ends above the
 * panel's composer (never behind it) and its list scrolls inside; End
 * reaches the last row.
 */
export const PanelChannelCardSixThreadsScrolls: Story = {
	name: '(d5) Panel channel card — six threads: ends above the composer, scrolls inside (review v6)',
	globals: desktop1280Globals,
	args: {
		panel: 'thread',
		panelVariant: 'inside',
		openThreads: 6,
		supervisionUnread: 1
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 9
		});
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="panel-header-channel-options"]'
			)!
		);
		const menu = await canvas.findByRole('menu');
		const items = within(menu).getAllByRole('menuitem');
		await expect(items).toHaveLength(7);
		// Stable numbers: the original thread is #1 wherever recency puts it.
		await expect(
			items.find(
				(item) =>
					item.getAttribute('data-channel-id') === THREAD_ROOT_ID
			)?.textContent
		).toContain('Thread #1');
		const composer = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"] .textarea__wrapper-send-message'
		)!;
		const list =
			canvasElement.querySelector<HTMLElement>('.channelMenu__list')!;
		// The panel's composer keeps settling (TipTap) for a while after the
		// card opened; the card follows it (ResizeObserver) — give it time.
		await waitFor(
			() => {
				const card = canvasElement
					.querySelector<HTMLElement>('.channelMenu')!
					.getBoundingClientRect();
				expect(card.bottom).toBeLessThanOrEqual(
					composer.getBoundingClientRect().top
				);
				expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
			},
			{ timeout: 4000 }
		);
		await expectMenuBelowHeader(canvasElement);
		// End reaches the last row and it stays whole — also after the card
		// re-clamps while the composer settles.
		await userEvent.keyboard('{End}');
		await waitFor(
			() => {
				const last = items[6].getBoundingClientRect();
				expect(document.activeElement).toBe(items[6]);
				expect(last.bottom).toBeLessThanOrEqual(
					list.getBoundingClientRect().bottom + 1
				);
			},
			{ timeout: 4000 }
		);
	}
};

/**
 * (e3) T15 on the phone: the FAB in the main chat opens the same channel
 * list and switches to the secondary view; inside it, the header menu
 * jumps on to the next channel.
 */
export const PhoneChannelMenuFromFabAndHeader: Story = {
	name: '(e3) Phone — channel menu from the FAB and from the panel header (T15)',
	globals: phone390Globals,
	args: {
		panel: 'supervision',
		phone: 'main',
		openThreads: 2,
		supervisionUnread: 1
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectStageParts(canvasElement, {
			composers: 1,
			bubblesAtLeast: 6
		});
		// Collapsed phone state: the FAB offers every channel.
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="channel-switcher-fab"]'
			)!
		);
		const fabItems = within(await canvas.findByRole('menu')).getAllByRole(
			'menuitem'
		);
		await expect(fabItems).toHaveLength(3);
		await userEvent.click(
			fabItems.find(
				(item) => item.getAttribute('data-channel-id') === 'supervision'
			)!
		);
		// → the secondary view with the supervision room (D7: no header
		// back arrow — the composer's arrow is the one back control).
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="stage-panel"]')
			).not.toBeNull()
		);
		await expect(
			canvasElement.querySelector('[data-cy="panel-header-back"]')
		).toBeNull();
		await expect(panelTitle(canvasElement).kind).toBe('Supervision');
		// Inside the secondary view the header menu lists all channels …
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="panel-header-channel-options"]'
			)!
		);
		const headerItems = within(
			await canvas.findByRole('menu')
		).getAllByRole('menuitem');
		await expect(
			headerItems.map((i) => i.getAttribute('data-channel-id'))
		).toEqual(['supervision', '$thread-2', THREAD_ROOT_ID]);
		await expect(headerItems[0]).toHaveAttribute('aria-current', 'true');
		// … and switches on selection.
		await userEvent.click(headerItems[2]);
		await waitFor(() =>
			expect(panelTitle(canvasElement).kind).toBe('Thread #1')
		);
		await expect(
			canvasElement.querySelector('[data-cy="stage-panel"]')
		).not.toBeNull();
		// The phone FAB still leads back to the main chat.
		await expect(
			canvasElement
				.querySelector('[data-cy="channel-switcher-fab"]')
				?.getAttribute('aria-label')
		).toMatch(/Beratungschat|counselling|Nebenkanäle|side channels/i);
	}
};

/**
 * D7/D8 (phone): exactly ONE back control on the screen — the composer's
 * arrow, no header arrow — and no inline call buttons in the header row:
 * they are rows of the kebab menu, and the title keeps ≥ 40 % of the row.
 */
const expectPhoneHeaderRules = async (
	canvasElement: HTMLElement,
	{ header }: { header: 'main' | 'panel' }
) => {
	await expect(
		canvasElement.querySelectorAll('[data-cy="composer-back"]').length
	).toBe(1);
	await expect(
		canvasElement.querySelector('.sessionInfo__backButton')
	).toBeNull();
	await expect(
		canvasElement.querySelector('[data-cy="panel-header-back"]')
	).toBeNull();
	// Every "back" navigation control on screen, by accessible name —
	// the phone FAB ("Zurück zum Beratungschat") is the channel switcher
	// (T15), the toolbar's "Zurück zu allen Werkzeugen" a formatting
	// sub-menu; neither is a screen back control.
	const backControls = Array.from(
		canvasElement.querySelectorAll<HTMLElement>('a, button')
	).filter(
		(el) =>
			/^(zurück|back)$/i.test(
				(el.getAttribute('aria-label') ?? '').trim()
			) ||
			el.matches(
				'.sessionInfo__backButton, [data-cy="panel-header-back"]'
			)
	);
	await expect(backControls.length).toBe(1);
	await expect(backControls[0].getAttribute('data-cy')).toBe('composer-back');
	if (header === 'main') {
		await expect(
			canvasElement.querySelector('.sessionMenu__videoCallButtons')
		).toBeNull();
		const row = canvasElement.querySelector<HTMLElement>(
			'.sessionInfo__headerWrapper'
		)!;
		const title = canvasElement.querySelector<HTMLElement>(
			'.sessionInfo__username'
		)!;
		await expect(
			title.getBoundingClientRect().width /
				row.getBoundingClientRect().width
		).toBeGreaterThanOrEqual(0.4);
		// The calls live in the kebab menu (D8) — open it and look.
		const kebab = canvasElement.querySelector<HTMLButtonElement>(
			'.sessionMenu__icon--mobile'
		)!;
		await userEvent.click(kebab);
		// The flyout is portalled to <body>, outside the canvas.
		await waitFor(() =>
			expect(
				document.querySelector('.sessionMenu__content--open')
			).not.toBeNull()
		);
		const flyout = document.querySelector<HTMLElement>(
			'.sessionMenu__content--open'
		)!;
		const videoRow = flyout.querySelector<HTMLElement>(
			'[data-cy="session-menu-start-video-call"]'
		)!;
		const audioRow = flyout.querySelector<HTMLElement>(
			'[data-cy="session-menu-start-call"]'
		)!;
		await expect(videoRow).not.toBeNull();
		await expect(audioRow).not.toBeNull();
		// Review v10 D8: the call rows are real controls — native buttons
		// (role button, Tab reaches them, Enter/Space activate) with the
		// visible title as their name; not `div onClick`.
		for (const row of [videoRow, audioRow]) {
			await expect(row.tagName).toBe('BUTTON');
			await expect((row as HTMLButtonElement).type).toBe('button');
			await expect(row.tabIndex).toBe(0);
			// (the flyout fades in — focus lands once it is visible)
			await waitFor(() => {
				row.focus();
				expect(document.activeElement).toBe(row);
			});
			await expect(row.textContent?.trim().length).toBeGreaterThan(0);
		}
		// (the organism keeps its rows mounted; "closed" = the open class gone)
		await userEvent.click(kebab);
		await waitFor(() =>
			expect(
				document.querySelector('.sessionMenu__content--open')
			).toBeNull()
		);
	}
};

/** (e1) Phone: the main chat with the FAB above the composer + bottom nav. */
export const PhoneMainChatWithFab: Story = {
	name: '(e) Phone — main chat with FAB',
	globals: phone390Globals,
	args: { panel: 'supervision', phone: 'main', supervisionUnread: 3 },
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 1,
			bubblesAtLeast: 6
		});
		const root = canvasElement.querySelector(
			'[data-cy="channel-switcher"]'
		);
		await expect(root?.getAttribute('data-variant')).toBe('attention');
		const fab = canvasElement.querySelector<HTMLElement>(
			'[data-cy="channel-switcher-fab"]'
		)!;
		const composer = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .textarea__wrapper-send-message'
		)!;
		// Phone keeps the bar above the one-line text: one line of buttons,
		// no label text showing, nothing over the placeholder.
		await expectToolbarOnOneLine(composer);
		// #1302: the switcher belongs above the movable composer. It must keep
		// the 16 px FAB gap instead of falling back to the viewport bottom and
		// covering the input field.
		await expectFabClearsComposer(fab, composer);
		const initialFabTop = fab.getBoundingClientRect().top;
		composer.style.height = `${composer.getBoundingClientRect().height + 64}px`;
		await waitFor(() => {
			expect(fab.getBoundingClientRect().top).toBeLessThanOrEqual(
				initialFabTop - 63
			);
		});
		await expectFabClearsComposer(fab, composer);
		composer.style.removeProperty('height');
		await expect(
			canvasElement.querySelector('.sessionsListItem')
		).toBeNull();
		// D7/D8: one back control (composer), calls in the kebab menu.
		await expectPhoneHeaderRules(canvasElement, { header: 'main' });
	}
};

/**
 * Frank 2026-11-30 (*10): a chat without a composer (read-only, archived)
 * kept the FAB at the composer's fallback height, floating mid-right. It
 * docks to the pane's bottom-right corner instead.
 */
const expectFabInPaneCorner = async (canvasElement: HTMLElement) => {
	const fab = canvasElement.querySelector<HTMLElement>(
		'[data-cy="channel-switcher-fab"]'
	)!;
	const pane = canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-main"]'
	)!;
	await expect(
		pane.querySelector('.textarea__wrapper-send-message')
	).toBeNull();
	await waitFor(() => {
		const gap =
			pane.getBoundingClientRect().bottom -
			fab.getBoundingClientRect().bottom;
		expect(gap).toBeGreaterThanOrEqual(0);
		expect(gap).toBeLessThanOrEqual(24);
	});
};

export const FabWithoutComposerDesktop: Story = {
	name: '(d6) Desktop — chat without composer: the FAB sits in the corner',
	globals: desktop1280Globals,
	args: {
		panel: null,
		panelVariant: 'inside',
		openThreads: 2,
		supervisionUnread: 1,
		withoutComposer: true
	},
	play: async ({ canvasElement }) => expectFabInPaneCorner(canvasElement)
};

export const FabWithoutComposerPhone: Story = {
	name: '(e2) Phone — chat without composer: the FAB sits in the corner',
	globals: phone390Globals,
	args: {
		panel: 'supervision',
		phone: 'main',
		supervisionUnread: 3,
		withoutComposer: true
	},
	play: async ({ canvasElement }) => expectFabInPaneCorner(canvasElement)
};

/** (g) Phone: the composer is one line and grows while typing (T10). */
export const PhoneComposerGrowsWhileTyping: Story = {
	name: '(g) Phone — composer one line, grows while typing',
	globals: phone390Globals,
	args: { panel: 'supervision', phone: 'main', supervisionUnread: 0 },
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 1,
			bubblesAtLeast: 6
		});
		const shell = canvasElement.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		const editor = canvasElement.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message .ProseMirror'
		)!;
		const oneLine = shell.getBoundingClientRect().height;
		// One line: ~100 px (composerResize MIN_HEIGHT_MOBILE + the rendered
		// line's rounding), a far cry from the old 180 px block.
		await expect(oneLine).toBeGreaterThanOrEqual(98);
		await expect(oneLine).toBeLessThanOrEqual(110);
		// One visual line: the card ends ≤ 12 px under the editor line.
		await expect(
			shell.getBoundingClientRect().bottom -
				editor.getBoundingClientRect().bottom
		).toBeLessThanOrEqual(12);
		// T16: no navigator row (◂ ▬ ▾) at all any more; its arrows sit at
		// the start of the composer's action bar — back (phone only) first,
		// then scroll-to-newest — and the drag pill stays on the phone too.
		await expect(
			canvasElement.querySelector('.textarea__mobileNavigator')
		).toBeNull();
		const bar = canvasElement.querySelector<HTMLElement>(
			'.composerToolbar--default'
		)!;
		const barButtons = Array.from(bar.querySelectorAll('button'));
		await expect(barButtons[0].getAttribute('data-cy')).toBe(
			'composer-back'
		);
		await expect(barButtons[1].getAttribute('data-cy')).toBe(
			'composer-scroll-to-newest'
		);
		// T23: a real arrow-down glyph, not a chevron.
		await expect(
			barButtons[1].querySelector('[data-testid="ArrowDownwardIcon"]')
		).not.toBeNull();
		// Frank (03.11.): at 390 the bar fits without scrolling, and its last
		// button never hides under send.
		await expectActionBarScrolls(
			canvasElement.querySelector<HTMLElement>('[data-cy="stage-main"]')!,
			{ overflow: 'either' }
		);
		await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
		const dragHandle = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .dragHandle'
		)!;
		await expect(dragHandle).not.toBeNull();
		// T31: the phone composer card — 4 px bottom corners, the first icon
		// close to the left edge, the drag pill centred ON the card's top
		// edge (`position="edge"`, the stage-v4 placement; assumption noted).
		const card = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .textarea__input'
		)!;
		await expect(getComputedStyle(card).borderRadius).toBe(
			'0px 0px 4px 4px'
		);
		await expect(
			barButtons[0].getBoundingClientRect().left -
				card.getBoundingClientRect().left
		).toBeLessThanOrEqual(8);
		await expect(dragHandle.classList.contains('dragHandle--edge')).toBe(
			true
		);
		const pillBox = dragHandle
			.querySelector('.dragHandle__pill')!
			.getBoundingClientRect();
		await expect(
			Math.abs(
				(pillBox.top + pillBox.bottom) / 2 -
					card.getBoundingClientRect().top
			)
		).toBeLessThanOrEqual(1);
		// The down arrow scrolls the timeline to its newest message.
		const timeline = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .session__content'
		)!;
		timeline.scrollTop = 0;
		await expect(timeline.scrollTop).toBe(0);
		await userEvent.click(
			canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="composer-scroll-to-newest"]'
			)!
		);
		await waitFor(() =>
			expect(
				timeline.scrollHeight -
					timeline.clientHeight -
					timeline.scrollTop
			).toBeLessThanOrEqual(1)
		);
		await expect(
			canvasElement.querySelector('[data-cy="channel-switcher"]')
		).not.toBeNull();
		// The app's bottom navigation, not a placeholder.
		await expect(
			canvasElement.querySelector(
				'[data-cy="stage-bottom-nav"] .navigation__wrapper'
			)
		).not.toBeNull();
		// Nothing but the dock (16 px) between composer and bottom nav.
		const nav = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-bottom-nav"]'
		)!;
		await expect(
			Math.round(
				nav.getBoundingClientRect().top -
					shell.getBoundingClientRect().bottom
			)
		).toBeLessThanOrEqual(16);
		// Type three lines → the composer grows with the content.
		await userEvent.click(editor);
		// Focused: the FAB steps back so it cannot ride over the avatar /
		// last bubble; still no navigator row (T16).
		await waitFor(() => {
			expect(
				canvasElement.querySelector('[data-cy="channel-switcher"]')
			).toBeNull();
		});
		await expect(
			canvasElement.querySelector('.textarea__mobileNavigator')
		).toBeNull();
		const phoneLine = Number.parseFloat(
			getComputedStyle(editor.firstElementChild || editor).lineHeight
		);
		await userEvent.keyboard(
			'Zeile eins{Shift>}{Enter}{/Shift}Zeile zwei{Shift>}{Enter}{/Shift}Zeile drei'
		);
		// Two more lines (D1: measured line height, 2 px rounding).
		await waitFor(() =>
			expect(shell.getBoundingClientRect().height).toBeGreaterThanOrEqual(
				oneLine + 2 * phoneLine - 2
			)
		);
		await expect(
			canvasElement.querySelector('[data-cy="channel-switcher"]')
		).toBeNull();
		// Clear through the TipTap handle on the DOM node (synthetic Backspace
		// does not reach ProseMirror). Focus still holds the composer open:
		// an empty phone composer grows when it is clicked and stays open
		// until the person leaves it.
		(editor as any).editor?.commands.clearContent(true);
		await waitFor(() =>
			expect(shell.getBoundingClientRect().height).toBeGreaterThan(
				oneLine + 8
			)
		);
		// Blur → one line again, and the FAB comes back.
		(document.activeElement as HTMLElement | null)?.blur();
		await waitFor(() => {
			expect(shell.getBoundingClientRect().height).toBeLessThanOrEqual(
				110
			);
			expect(
				canvasElement.querySelector('[data-cy="channel-switcher"]')
			).not.toBeNull();
		});
	}
};

/** The visible handle must receive a real pointer on a 390px phone. */
export const PhoneComposerDragHandleIsReachable: Story = {
	name: 'Phone — drag handle receives pointer',
	globals: phone390Globals,
	args: { panel: 'supervision', phone: 'main', supervisionUnread: 0 },
	play: async ({ canvasElement }) => {
		const handle = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .dragHandle'
		)!;
		const shell = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .textarea__wrapper-send-message'
		)!;
		const box = handle.getBoundingClientRect();
		const x = box.left + box.width / 2;
		const y = box.top + box.height / 2;
		const hit = canvasElement.ownerDocument.elementFromPoint(x, y);

		await expect(hit === handle || handle.contains(hit)).toBe(true);
		const bar = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] [data-cy="composer-action-bar"]'
		)!;
		const barBox = bar.getBoundingClientRect();
		const buttons = Array.from(
			bar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
		);
		for (const button of buttons) {
			const buttonBox = button.getBoundingClientRect();
			const cx = buttonBox.left + buttonBox.width / 2;
			const cy = buttonBox.top + buttonBox.height / 2;
			if (
				cx < barBox.left ||
				cx > barBox.right ||
				cy < barBox.top ||
				cy > barBox.bottom
			)
				continue;
			const buttonHit = canvasElement.ownerDocument.elementFromPoint(
				cx,
				cy
			);
			await expect(
				buttonHit === button || button.contains(buttonHit)
			).toBe(true);
		}
		const before = shell.getBoundingClientRect().height;
		await userEvent.pointer([
			{
				keys: '[MouseLeft>]',
				target: handle,
				coords: { clientX: x, clientY: y }
			},
			{ target: handle, coords: { clientX: x, clientY: y - 48 } },
			{
				keys: '[/MouseLeft]',
				target: handle,
				coords: { clientX: x, clientY: y - 48 }
			}
		]);
		await waitFor(() =>
			expect(shell.getBoundingClientRect().height).toBeGreaterThan(before)
		);
	}
};

/** (e2) Phone: inside the supervision chat, the FAB switches back. */
export const PhoneSecondaryChatWithBackFab: Story = {
	name: '(e) Phone — secondary chat, FAB as back switcher',
	globals: phone390Globals,
	args: { panel: 'supervision', phone: 'secondary' },
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 1,
			bubblesAtLeast: 4
		});
		await expect(
			canvasElement.querySelector('[data-cy="stage-panel"]')
		).not.toBeNull();
		const fab = canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="channel-switcher-fab"]'
		)!;
		const composer = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"] .textarea__wrapper-send-message'
		)!;
		await expectFabClearsComposer(fab, composer);
		await expect(fab.getAttribute('aria-label')).toMatch(
			/Beratungschat|counselling/i
		);
		// D7: the composer's arrow is the only back control — the panel
		// header renders none.
		await expectPhoneHeaderRules(canvasElement, { header: 'panel' });
	}
};

/**
 * (h) T37 → D1: chat text size. Compact is the DEFAULT now (Frank, 05.09.
 * evening): message body 14/20 (M3 body/medium), list preview 12/16,
 * sender name line 12/16 and thread entry 12/16 (label/medium), composer
 * text + placeholder 14. One switch: the custom properties in
 * `mui-variables-mapping.scss`. The legacy 16/21 comparison story and its
 * `.chatStage--legacyText` modifier were removed after Frank's acceptance
 * (review v11, checklist 12).
 */
const expectChatTextSize = async (
	canvasElement: HTMLElement,
	{
		fontSize,
		lineHeight,
		preview,
		previewLineHeight,
		name,
		nameLineHeight,
		threadEntry,
		threadEntryLineHeight,
		composer
	}: {
		fontSize: string;
		lineHeight: string;
		preview: string;
		previewLineHeight: string;
		name: string;
		nameLineHeight: string;
		threadEntry: string;
		threadEntryLineHeight: string;
		composer: string;
	}
) => {
	await expectStageParts(canvasElement, {
		composers: 2,
		bubblesAtLeast: 9
	});
	const bubbles = Array.from(
		canvasElement.querySelectorAll<HTMLElement>('.messageItem__message')
	);
	await expect(bubbles.length).toBeGreaterThan(0);
	for (const bubble of bubbles) {
		const style = getComputedStyle(bubble);
		expect(style.fontSize).toBe(fontSize);
		expect(style.lineHeight).toBe(lineHeight);
	}
	// Preview line of every list row — in the icon rail the rows carry no
	// preview, so the assertion holds for whatever is rendered.
	for (const line of Array.from(
		canvasElement.querySelectorAll<HTMLElement>(
			'.sessionsListItem__subject'
		)
	)) {
		expect(getComputedStyle(line).fontSize).toBe(preview);
		// (review v10: the preview line follows the label scale, not a
		// hard 20 px)
		expect(getComputedStyle(line).lineHeight).toBe(previewLineHeight);
	}
	// Sender name line ("Mona S.") — review v10 D1: M3 label/medium 12/16,
	// visibly smaller than the 14 px body.
	const names = Array.from(
		canvasElement.querySelectorAll<HTMLElement>('.messageItem__username')
	);
	await expect(names.length).toBeGreaterThan(0);
	for (const line of names) {
		expect(getComputedStyle(line).fontSize).toBe(name);
		expect(getComputedStyle(line).lineHeight).toBe(nameLineHeight);
	}
	// Thread entry under the root message ("2 Antworten · …").
	const entry = canvasElement.querySelector<HTMLElement>(
		'[data-cy="thread-entry"]'
	)!;
	await expect(entry).not.toBeNull();
	await expect(getComputedStyle(entry).fontSize).toBe(threadEntry);
	await expect(getComputedStyle(entry).lineHeight).toBe(
		threadEntryLineHeight
	);
	// Composer text and its placeholder (the placeholder is a ::before of
	// the empty paragraph and inherits the editor's size).
	const editors = Array.from(
		canvasElement.querySelectorAll<HTMLElement>('.ProseMirror')
	);
	await expect(editors.length).toBe(2);
	for (const editor of editors) {
		expect(getComputedStyle(editor).fontSize).toBe(composer);
		const empty = editor.querySelector('p.is-editor-empty');
		if (empty) {
			expect(getComputedStyle(empty, '::before').fontSize).toBe(composer);
		}
	}
};

export const ChatTextSizeCompact: Story = {
	name: '(h2) Chat text size — compact 14/20 (preview 12/16, name 12/16, thread entry 12/16, composer 14) = DEFAULT',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 0,
		openThreads: 1
	},
	play: async ({ canvasElement }) => {
		await expectChatTextSize(canvasElement, {
			fontSize: '14px',
			lineHeight: '20px',
			preview: '12px',
			previewLineHeight: '16px',
			name: '12px',
			nameLineHeight: '16px',
			threadEntry: '12px',
			threadEntryLineHeight: '16px',
			composer: '14px'
		});
		// The default needs no modifier class — nothing on the stage root.
		await expect(
			canvasElement.querySelector('[class*="chatStage--"][class*="Text"]')
		).toBeNull();
	}
};

/* ------------------------------------------------------------------ *
 * The 487 was the number DevTools reports on `.panelHeader__row` while the
 * pane sits on the old floor: 520 px slot (`STAGE_LAYOUT.MIN_PANE_WIDTH`)
 * − 1 px `.sidePanel--inside` hairline − 2 × 16 px header inset.
 * `MIN_PANE_DRAG_WIDTH` now lets the handle reach 320 px on either side;
 * the AUTO floor stays 520 so the list still snaps to the rail (D10).
 * ------------------------------------------------------------------ */

/** Drive the real handle to a width — no reliance on the persisted value. */
/**
 * Seeds the persisted panel width so a story MOUNTS at that width.
 *
 * This is not a shortcut around the product: `chatStage_panelWidth` is how a
 * returning reader lands on a width they set earlier (`readPanelWidth` in
 * `stageLayout.ts`, unclamped on read), so a story that seeds it exercises
 * the real restore path.
 *
 * Why the layout stories use it instead of dragging: every key press on the
 * handle re-renders the stage, and Storybook runs a file's stories in one
 * iframe. Once this file passed ~70 stories, a press landing during a
 * re-render started failing with "Not implemented. The result of this
 * interaction is unreliable." — five stories at once, none of which is ABOUT
 * dragging. The drag itself is proven in
 * `ResizableHandle.keyboard.test.tsx` — in jsdom, outside Storybook's
 * instrumenter, which is the only place it stopped being flaky.
 *
 * A value above the card width is clamped down by `clampPanelWidth`, which is
 * how (j) puts the MAIN chat on its floor without knowing the card width.
 */
const seedPanelWidth = (px: number) => () => {
	try {
		window.localStorage.setItem(PANEL_WIDTH_STORAGE_KEY, String(px));
	} catch {
		/* private mode: the story then renders at the default width */
	}
};

/**
 * The boxes that must not overflow horizontally. Everything between them is
 * laid out with negative margins (the bubble is wider than its content
 * column on purpose), so measuring every descendant would report layout, not
 * overflow — these are the containers a reader would actually see scroll.
 */
const OVERFLOW_CONTAINERS = [
	':scope',
	'.panelHeader',
	'.panelHeader__row',
	'.panelHeader__divider',
	'.panelHeader__actions',
	'.sessionInfo',
	'.sessionInfo__headerWrapper',
	'.sessionInfo__username',
	'.sidePanel__timeline',
	'.session__content',
	'.textarea__wrapper-send-message',
	'.textarea__inputWrapper'
];

/**
 * Horizontal overflow is measured as `scrollWidth > clientWidth` on the
 * container. A container that declares `overflow-x: auto` is allowed
 * to overflow — that is T22's composer action bar, which scrolls. Returns
 * the offenders so a failure names them instead of just saying `false`.
 */
const overflowOffenders = (pane: HTMLElement) => {
	const offenders: string[] = [];
	for (const selector of OVERFLOW_CONTAINERS) {
		const el =
			selector === ':scope'
				? pane
				: pane.querySelector<HTMLElement>(selector);
		if (!el || el.clientWidth === 0) {
			continue;
		}
		const over = el.scrollWidth - el.clientWidth;
		const style = getComputedStyle(el);
		if (
			over > 1 &&
			style.overflowX !== 'auto' &&
			style.overflowX !== 'scroll'
		) {
			offenders.push(`${selector} +${over}px`);
		}
	}
	return offenders;
};

/**
 * Nothing in normal flow paints past the pane's edges. Absolutely positioned
 * overlays (the avatar tooltips, the hover kebab) are deliberately outside
 * this rule — they are drawn above the pane, not inside its column.
 */
const paintsOutside = (pane: HTMLElement) => {
	const box = pane.getBoundingClientRect();
	// An ancestor that clips (the timeline, T22's scrolling action bar)
	// already keeps its children inside — only what nothing clips can spill.
	const isClipped = (el: HTMLElement) => {
		for (
			let node = el.parentElement;
			node && node !== pane;
			node = node.parentElement
		) {
			if (getComputedStyle(node).overflowX !== 'visible') {
				return true;
			}
		}
		return false;
	};
	return Array.from(pane.querySelectorAll<HTMLElement>('*'))
		.filter((el) => {
			const style = getComputedStyle(el);
			if (style.position === 'absolute' || style.position === 'fixed') {
				return false;
			}
			const rect = el.getBoundingClientRect();
			if (rect.width === 0 || isClipped(el)) {
				return false;
			}
			return rect.right > box.right + 1 || rect.left < box.left - 1;
		})
		.map(
			(el) =>
				`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`
		);
};

/** Controls fit the header without overlapping when they wrap onto another line. */
const expectRowControlsFit = async (row: HTMLElement) => {
	const box = row.getBoundingClientRect();
	const controls = Array.from(row.children).flatMap((child) =>
		getComputedStyle(child).display === 'contents'
			? Array.from(child.children)
			: [child]
	);
	const rects = controls
		.map((control) => control.getBoundingClientRect())
		.filter((rect) => rect.width > 0 && rect.height > 0);
	for (const rect of rects) {
		await expect(Math.round(rect.left)).toBeGreaterThanOrEqual(
			Math.round(box.left) - 1
		);
		await expect(Math.round(rect.right)).toBeLessThanOrEqual(
			Math.round(box.right) + 1
		);
	}
	for (const [index, rect] of rects.entries()) {
		for (const other of rects.slice(index + 1)) {
			const horizontalOverlap =
				Math.min(rect.right, other.right) -
				Math.max(rect.left, other.left);
			const verticalOverlap =
				Math.min(rect.bottom, other.bottom) -
				Math.max(rect.top, other.top);
			await expect(
				Math.min(horizontalOverlap, verticalOverlap)
			).toBeLessThanOrEqual(1);
		}
	}
};

/**
 * Text that does not fit is ellipsised or wrapped — never simply cut. Only
 * leaf nodes that CLIP themselves (`overflow: hidden`) can cut a glyph; the
 * rest wrap. So every clipping leaf must carry `text-overflow: ellipsis`.
 */
const expectTruncationIsEllipsis = async (pane: HTMLElement) => {
	const cut = Array.from(pane.querySelectorAll<HTMLElement>('*')).filter(
		(el) =>
			el.children.length === 0 &&
			// A 1 px box is the screen-reader-only pattern, not visible text.
			el.clientWidth > 1 &&
			el.scrollWidth - el.clientWidth > 1 &&
			(el.textContent ?? '').trim().length > 0 &&
			getComputedStyle(el).overflowX === 'hidden'
	);
	for (const el of cut) {
		await expect(getComputedStyle(el).textOverflow).toBe('ellipsis');
	}
};

/** Both extremes assert the same things — only the narrow pane changes. */
const expectNarrowPaneSurvives = async (
	canvasElement: HTMLElement,
	which: 'panel' | 'main'
) => {
	const pane = canvasElement.querySelector<HTMLElement>(
		which === 'panel' ? '[data-cy="stage-panel"]' : '[data-cy="stage-main"]'
	)!;
	await expect(overflowOffenders(pane)).toEqual([]);
	await expect(paintsOutside(pane)).toEqual([]);
	const stage = canvasElement.querySelector<HTMLElement>('.chatStage')!;
	await expect(stage.scrollWidth - stage.clientWidth).toBeLessThanOrEqual(1);
	await expectTruncationIsEllipsis(pane);
	await expectRowControlsFit(
		pane.querySelector<HTMLElement>(
			'.panelHeader__row, .sessionInfo__headerWrapper'
		)!
	);
	// Every bubble stays inside its pane — nothing paints over the divider.
	const paneBox = pane.getBoundingClientRect();
	for (const item of Array.from(
		pane.querySelectorAll<HTMLElement>('.messageItem')
	)) {
		const box = item.getBoundingClientRect();
		await expect(Math.round(box.left)).toBeGreaterThanOrEqual(
			Math.round(paneBox.left) - 1
		);
		await expect(Math.round(box.right)).toBeLessThanOrEqual(
			Math.round(paneBox.right) + 1
		);
	}
	// T22: the composer's action bar is the one strip that may overflow —
	// it scrolls, and expand never slides under the send button.
	await expectActionBarScrolls(pane, { overflow: 'either' });
};

/** (i) The divider pushed fully right; the side room is at the 320 px floor. */
export const PanelAtTheDragFloor320: Story = {
	name: '(i) Divider fully right — side room at 320 px',
	globals: desktop1280Globals,
	// Mounts at the floor through the persisted width — see `seedPanelWidth`.
	beforeEach: seedPanelWidth(STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH),
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 3,
		openThreads: 1
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const widths = paneWidths(canvasElement);
		await expect(widths.panel).toBe(320);
		// The header row was 487 px on the old floor
		// (520 − 1 hairline − 2 × 16 inset).
		const panelRow = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"] .panelHeader__row'
		)!;
		// The row reaches the card edges now (its tint does); the content
		// box inside its 16 px insets is what the title shares.
		await expect(rowContentWidth(panelRow)).toBe(287);
		await expectNarrowPaneSurvives(canvasElement, 'panel');
		// The wide main chat keeps its roomy header (calls stay in the row).
		// Same measured source as (j), so awaited for the same reason.
		await waitFor(() =>
			expect(
				canvasElement
					.querySelector('[data-cy="stage-main"] .sessionInfo')
					?.getAttribute('data-density')
			).toBe('roomy')
		);
		await expect(
			canvasElement.querySelector(
				'[data-cy="session-header-video-call-buttons"]'
			)
		).not.toBeNull();
	}
};

/**
 * (i2) The same 320 px floor, but the side room is a thread. The two channels
 * squeeze differently only in their chrome (thread: grey tag,
 * `primary-fixed` hairline; supervision:
 * tinted header, `primary-fixed-dim`), never in their geometry. Both land on
 * the same 287 px header row, so the channel is never the reason a panel
 * overflows.
 */
export const ThreadAtTheDragFloor320: Story = {
	name: '(i2) Divider fully right — thread at 320 px',
	globals: desktop1280Globals,
	beforeEach: seedPanelWidth(STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH),
	args: {
		panel: 'thread',
		panelVariant: 'inside',
		openThreads: 1
	},
	play: async ({ canvasElement }) => {
		// 9, like every other thread story — the thread fixture is one bubble
		// shorter than the supervision one.
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 9
		});
		const widths = paneWidths(canvasElement);
		await expect(widths.panel).toBe(320);
		// Same geometry as the supervision channel in (i): 320 − 1 hairline
		// − 2 × 16 inset. The channel decides colour, not width.
		const panelRow = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"] .panelHeader__row'
		)!;
		// The row reaches the card edges now (its tint does); the content
		// box inside its 16 px insets is what the title shares.
		await expect(rowContentWidth(panelRow)).toBe(287);
		// It really is the thread chrome, not supervision's.
		const header = canvasElement.querySelector(
			'[data-cy="stage-panel"] .panelHeader'
		)!;
		await expect(header.classList.contains('panelHeader--thread')).toBe(
			true
		);
		await expect(
			header.classList.contains('panelHeader--supervision')
		).toBe(false);
		await expectNarrowPaneSurvives(canvasElement, 'panel');
	}
};

/**
 * (j) The divider pushed fully to the LEFT — "aber auch gern auf der linken
 * Seite". The main chat sits on the 320 px floor, so its header takes D8's
 * compact form: the calls move into the kebab, the stack folds into "+N",
 * and the title keeps a readable column instead of the 20 px it had.
 */
export const MainChatAtTheDragFloor320: Story = {
	name: '(j) Divider fully left — main chat at 320 px',
	globals: desktop1280Globals,
	// Above any card width, so `clampPanelWidth` puts the MAIN chat on its
	// floor — the same end state End reached, without the interaction.
	beforeEach: seedPanelWidth(9999),
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 3,
		openThreads: 1
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const slot = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel-slot"]'
		)!;
		// The panel takes everything the drag floor leaves the main chat.
		await waitFor(() =>
			expect(Math.round(slot.getBoundingClientRect().width)).toBe(
				Number(
					canvasElement
						.querySelector('[data-cy="stage-panel-handle"]')!
						.getAttribute('aria-valuemax')
				)
			)
		);
		// The main chat lands on its floor (± the 8 px the stage's computed
		// card width differs from the rendered one — see `cardWidth` in
		// `ConsultantSessionStage`).
		const mainWidth = paneWidths(canvasElement).main;
		await expect(mainWidth).toBeGreaterThanOrEqual(
			STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH
		);
		await expect(mainWidth).toBeLessThanOrEqual(
			STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH + 16
		);
		const header = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .sessionInfo'
		)!;
		// D8's compact form, switched by the PANE and not by the viewport.
		//
		// Awaited, not read straight after the drag: the density comes from
		// `react-use-measure`, so the attribute flips one ResizeObserver tick
		// AFTER the pane has its new width. Reading it immediately caught the
		// old value about one run in four.
		await waitFor(() =>
			expect(header.getAttribute('data-density')).toBe('compact')
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="session-header-video-call-buttons"]'
				)
			).toBeNull()
		);
		const kebab = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .sessionMenu__icon--desktop'
		)!;
		await userEvent.click(kebab);
		await waitFor(() =>
			expect(
				document.querySelector(
					'[data-cy="session-menu-start-video-call"]'
				)
			).not.toBeNull()
		);
		await expect(
			document.querySelector('[data-cy="session-menu-start-call"]')
		).not.toBeNull();
		await userEvent.click(kebab);
		// With the approved 48px header avatars the title measures 74px
		// at the 320px drag floor. It still truncates without overlapping controls.
		const title = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .sessionInfo__username h3'
		)!.parentElement!;
		await expect(
			Math.round(title.getBoundingClientRect().width)
		).toBeGreaterThanOrEqual(72);
		await expectNarrowPaneSurvives(canvasElement, 'main');
	}
};

/**
 * (k) The comparison: the panel back on the old minimum. Everything below
 * 520 px was previously unreachable; this is the state where the header row
 * measures 487 px, so the two stories sit side by side in the sidebar.
 */
export const PanelAtTheOldMinimum520: Story = {
	name: '(k) Comparison — the old 520 px minimum (header row 487 px)',
	globals: desktop1280Globals,
	beforeEach: seedPanelWidth(STAGE_LAYOUT.MIN_PANE_WIDTH),
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 3,
		openThreads: 1
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		await expect(paneWidths(canvasElement).panel).toBe(520);
		// Where the 487 came from, measured rather than asserted from memory.
		const panelRow = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"] .panelHeader__row'
		)!;
		await expect(rowContentWidth(panelRow)).toBe(487);
		await expect(STAGE_LAYOUT.MIN_PANE_WIDTH - 1 - 2 * 16).toBe(487);
		await expectNarrowPaneSurvives(canvasElement, 'panel');
	}
};

/* ------------------------------------------------------------------ *
 * Same buttons as the main chat header (`call/CallHeaderIcons` in the app's
 * `Button` molecule), same trigger (`call/startRoomCall.ts`), same tenant
 * gate (`call/callFeatureGates.ts` with `chatType: 'supervision'`) — the one
 * thing that differs is the room: the call goes against the side room's own
 * Matrix id (`supervisionRoomId`), so its Element Call room admits exactly
 * that room's members. `PanelCallActions` decides row vs. kebab by the same
 * width rule as the main header (`roomHeaderDensity.ts`).
 * ------------------------------------------------------------------ */

/** Both call controls, wherever the header put them, with their names. */
const callControls = (canvasElement: HTMLElement) => {
	const actions = canvasElement.querySelector<HTMLElement>(
		'[data-cy="panel-call-actions"]'
	);
	return {
		actions,
		placement: actions?.getAttribute('data-placement'),
		// `Button` puts `testingAttribute` on the <button> itself; the kebab
		// rows are `ChatMenuDropdownItem`s with their own `data-cy`.
		video: canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="panel-call-video"], [data-cy="panel-call-menu-video"]'
		),
		audio: canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="panel-call-audio"], [data-cy="panel-call-menu-audio"]'
		),
		trigger: canvasElement.querySelector<HTMLButtonElement>(
			'[data-cy="panel-call-menu-trigger"]'
		)
	};
};

/** (l) Wide side room: video and audio sit in the panel header row. */
export const SideRoomCallsInThePanelHeader: Story = {
	name: '(l) Side room calls — buttons in the panel header',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 0,
		supervisionCalls: 'both'
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const controls = callControls(canvasElement);
		await expect(controls.placement).toBe('row');
		await expect(controls.trigger).toBeNull();
		await expect(controls.video).not.toBeNull();
		await expect(controls.audio).not.toBeNull();
		await expect(controls.video!.getAttribute('aria-label')).toBe(
			'Video-Call starten'
		);
		await expect(controls.audio!.getAttribute('aria-label')).toBe(
			'Audio-Call starten'
		);
		await expect(controls.video!.disabled).toBe(false);

		// The side room's calls are measured against the main chat's in the same frame,
		// rather than against a number typed in here. Both headers now read
		// the same `room-call-buttons` mixin, and this is what proves it.
		const mainCall = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] [data-cy="session-header-video-call-buttons"] .button__item'
		)!;
		const mainBox = mainCall.getBoundingClientRect();
		const panelBox = controls.video!.getBoundingClientRect();
		await expect(Math.round(panelBox.width)).toBe(
			Math.round(mainBox.width)
		);
		await expect(Math.round(panelBox.height)).toBe(
			Math.round(mainBox.height)
		);
		// And the glyph inside is the same size too — the button box was
		// never the problem, the 32 px SVG rule was what the panel lacked.
		const glyphBox = (button: HTMLElement) =>
			button.querySelector('svg')!.getBoundingClientRect();
		await expect(Math.round(glyphBox(controls.video!).width)).toBe(
			Math.round(glyphBox(mainCall).width)
		);
		await expect(
			Math.round(glyphBox(controls.video!).width)
		).toBeGreaterThanOrEqual(24);

		// They live in the panel header's action group, before the close
		// button — the main chat's own order (video, then audio).
		const actionsRow = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"] .panelHeader__actions'
		)!;
		await expect(actionsRow.contains(controls.actions!)).toBe(true);
		const close = canvasElement.querySelector<HTMLElement>(
			'[data-cy="panel-header-close"]'
		)!;
		await expect(
			controls.audio!.getBoundingClientRect().right
		).toBeLessThanOrEqual(close.getBoundingClientRect().left + 1);
		await expect(
			controls.video!.getBoundingClientRect().right
		).toBeLessThanOrEqual(controls.audio!.getBoundingClientRect().left + 1);
		// The whole header still fits — the two extra buttons cost the title
		// column, and it must not run out of room.
		await expectRowControlsFit(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="stage-panel"] .panelHeader__row'
			)!
		);
	}
};

/** (m) Narrow side room: the calls fold into the header's kebab. */
export const SideRoomCallsInTheKebabAt320: Story = {
	name: '(m) Side room calls — in the kebab at 320 px',
	globals: desktop1280Globals,
	beforeEach: seedPanelWidth(STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH),
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionUnread: 3,
		supervisionCalls: 'both'
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const controls = callControls(canvasElement);
		await expect(controls.placement).toBe('menu');
		// Closed: one 32 px trigger instead of two buttons.
		await expect(controls.video).toBeNull();
		await expect(controls.trigger).not.toBeNull();
		await expect(controls.trigger!.getAttribute('aria-expanded')).toBe(
			'false'
		);
		await userEvent.click(controls.trigger!);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="panel-call-menu"]')
			).not.toBeNull()
		);
		const open = callControls(canvasElement);
		await expect(open.video!.tagName).toBe('BUTTON');
		await expect(open.audio!.tagName).toBe('BUTTON');
		await expect(open.video!.textContent).toContain('Video-Call starten');
		await expect(open.audio!.textContent).toContain('Audio-Call starten');
		// The card stays inside the 320 px column.
		const card = canvasElement.querySelector<HTMLElement>(
			'[data-cy="panel-call-menu"]'
		)!;
		const slot = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel-slot"]'
		)!;
		await expect(card.getBoundingClientRect().right).toBeLessThanOrEqual(
			slot.getBoundingClientRect().right + 1
		);
		// Escape closes it and hands focus back to the trigger.
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="panel-call-menu"]')
			).toBeNull()
		);
		await expect(document.activeElement).toBe(
			callControls(canvasElement).trigger
		);
		// And the narrow panel still survives with the controls in it.
		await expectNarrowPaneSurvives(canvasElement, 'panel');
	}
};

/** (n) Phone: the side room fills the screen, the calls sit in the kebab. */
export const SideRoomCallsOnThePhone: Story = {
	name: '(n) Phone — side room calls in the kebab',
	globals: phone390Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		phone: 'secondary',
		supervisionCalls: 'both'
	},
	play: async ({ canvasElement }) => {
		const controls = callControls(canvasElement);
		await expect(controls.placement).toBe('menu');
		await userEvent.click(controls.trigger!);
		const open = callControls(canvasElement);
		await expect(open.video).not.toBeNull();
		await expect(open.audio).not.toBeNull();
		const card = canvasElement.querySelector<HTMLElement>(
			'[data-cy="panel-call-menu"]'
		)!;
		const panel = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-panel"]'
		)!;
		await expect(card.getBoundingClientRect().right).toBeLessThanOrEqual(
			panel.getBoundingClientRect().right + 1
		);
		await userEvent.keyboard('{Escape}');
	}
};

/**
 * (o) Nobody else in the side room: the controls stay and grey out — the
 * house rule is "disable, never hide" — and say why in their tooltip.
 */
export const SideRoomCallsDisabledWhileAlone: Story = {
	name: '(o) Side room calls — disabled while nobody else is in the room',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionCalls: 'both',
		supervisionAlone: true
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const controls = callControls(canvasElement);
		await expect(controls.placement).toBe('row');
		await expect(controls.actions!.getAttribute('data-disabled')).toBe(
			'true'
		);
		await expect(controls.video!.disabled).toBe(true);
		await expect(controls.audio!.disabled).toBe(true);
		// No invented copy: the reason is the room's own head count, from the
		// existing `chatStage.panel.participantCount` key (i18n drift budget 0).
		await expect(controls.video!.getAttribute('title')).toContain(
			'1 Person'
		);
		// Disabled must also LOOK disabled: the glyphs paint their own colour
		// surface, so without the dimming a disabled button looked live and a
		// click on it did nothing (Dev, 1 Dec 2026).
		for (const button of [controls.video!, controls.audio!]) {
			const glyph = button.querySelector('svg')!;
			await expect(getComputedStyle(glyph).opacity).toBe('0.38');
			await expect(getComputedStyle(button).cursor).toBe('not-allowed');
		}
	}
};

/** (p) The tenant may allow only one kind — then only that one renders. */
export const SideRoomCallsAudioOnly: Story = {
	name: '(p) Side room calls — tenant allows audio only',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		supervisionCalls: 'audio'
	},
	play: async ({ canvasElement }) => {
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 10
		});
		const controls = callControls(canvasElement);
		await expect(controls.audio).not.toBeNull();
		await expect(controls.video).toBeNull();
	}
};

const ARRIVALS = [
	'Ich habe den Brief jetzt doch aufgemacht.',
	'Da steht eine Frist drin, 14 Tage.',
	'Kann ich das noch aufhalten?'
];

const mainTimeline = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-main"] .session__content'
	)!;

const deliverNext = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>('[data-cy="stage-deliver-next"]')!;

const scrollArrow = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-main"] [data-cy="composer-scroll-to-newest"]'
	)!;

/**
 * (q) T41 — Frank, 14.09.: "wenn ich nichts angeklickt habe, [soll es] zur
 * neuesten einfach hinspringen." Nobody touches the composer; three client
 * messages arrive and the timeline carries the reader along.
 */
export const NewMessagesFollowWhileWatching: Story = {
	name: '(q) New messages — watching: the timeline follows',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		arrivals: ARRIVALS
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const timeline = mainTimeline(canvasElement);
		await waitFor(() => {
			expect(
				canvasElement
					.querySelector('[data-cy="stage-main"]')
					?.getAttribute('data-scroll-ready')
			).toBe('true');
			expect(
				timeline.scrollHeight -
					(timeline.scrollTop + timeline.clientHeight)
			).toBeLessThanOrEqual(BOTTOM_TOLERANCE_PX);
		});
		for (const body of ARRIVALS) {
			await userEvent.click(deliverNext(canvasElement));
			await canvas.findByText(body);
			// The stage lands a frame after each arrival; delivering sooner
			// measures the timeline mid-landing and reads "scrolled up".
			await waitFor(() =>
				expect(
					timeline.scrollHeight -
						(timeline.scrollTop + timeline.clientHeight)
				).toBeLessThanOrEqual(BOTTOM_TOLERANCE_PX)
			);
		}
		// Nothing waits below the fold, so the arrow stays the quiet one.
		await expect(scrollArrow(canvasElement).className).not.toContain(
			'composerToolbar__button--scrollToNewest--unread'
		);
	}
};

/** The main composer card and whether the app placed its cursor itself. */
const mainComposerCard = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>(
		'[data-cy="stage-main"] .textarea__wrapper-send-message'
	)!;

const waitForAutomaticCursor = async (canvasElement: HTMLElement) => {
	await expectStageParts(canvasElement, {
		composers: 1,
		bubblesAtLeast: 6
	});
	const card = mainComposerCard(canvasElement);
	await waitFor(() => {
		expect(card.hasAttribute('data-auto-focused')).toBe(true);
		expect(card.contains(document.activeElement)).toBe(true);
	});
	// The stage scrolls to the end once more after mount; landing after an
	// arrival, that scroll moves a view the story expects to stay put.
	await new Promise((resolve) => setTimeout(resolve, MOUNT_SETTLE_MS));
	const timeline = mainTimeline(canvasElement);
	await waitFor(() =>
		expect(
			timeline.scrollHeight - (timeline.scrollTop + timeline.clientHeight)
		).toBeLessThanOrEqual(BOTTOM_TOLERANCE_PX)
	);
	return { card, timeline };
};

/**
 * (q2) Frank, 16.09.: "Erst beim Klicken oder Tippen zählt es als
 * schreiben." On desktop the app puts the cursor into the composer by
 * itself when the chat opens. The reader has not touched it, so they are
 * still only reading: new messages carry the view along.
 */
export const NewMessagesFollowWithTheAppsOwnCursor: Story = {
	name: '(q2) New messages — cursor placed by the app: the timeline still follows',
	globals: desktop1280Globals,
	args: {
		panel: null,
		arrivals: ARRIVALS
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const { card, timeline } = await waitForAutomaticCursor(canvasElement);
		for (const body of ARRIVALS) {
			// `.click()`, not `userEvent.click`: a real click on the story's
			// delivery button would move the cursor out of the composer.
			// A message from the client arrives without touching the page.
			deliverNext(canvasElement).click();
			await canvas.findByText(body);
			// The stage lands on the end twice (next frame + 350 ms, while
			// the row animates in). A message that arrives in between finds
			// the view "not at the bottom" — wait for the second landing.
			await new Promise((resolve) => setTimeout(resolve, 400));
			await waitFor(() =>
				expect(
					timeline.scrollHeight -
						(timeline.scrollTop + timeline.clientHeight)
				).toBeLessThanOrEqual(BOTTOM_TOLERANCE_PX)
			);
		}
		// The cursor is still the app's, still in the composer.
		await expect(card.hasAttribute('data-auto-focused')).toBe(true);
		await expect(card.contains(document.activeElement)).toBe(true);
		await waitFor(() =>
			expect(
				timeline.scrollHeight -
					(timeline.scrollTop + timeline.clientHeight)
			).toBeLessThanOrEqual(BOTTOM_TOLERANCE_PX)
		);
		await expect(scrollArrow(canvasElement).className).not.toContain(
			'composerToolbar__button--scrollToNewest--unread'
		);
	}
};

/**
 * (q3) Frank, 16.09.: a click into the composer counts as writing, even
 * before the first letter. The view keeps its place and the arrow lights up.
 */
export const NewMessagesLightTheArrowAfterAClick: Story = {
	name: '(q3) New messages — clicked into the composer: the arrow lights up',
	globals: desktop1280Globals,
	args: {
		panel: null,
		arrivals: ARRIVALS
	},
	play: async ({ canvasElement }) => {
		const { card, timeline } = await waitForAutomaticCursor(canvasElement);
		await userEvent.click(card.querySelector<HTMLElement>('.tiptap')!);
		await expect(card.hasAttribute('data-auto-focused')).toBe(false);
		const restingTop = timeline.scrollTop;
		// Arrives without touching the page (see q2).
		deliverNext(canvasElement).click();
		await waitFor(() =>
			expect(scrollArrow(canvasElement).className).toContain(
				'composerToolbar__button--scrollToNewest--unread'
			)
		);
		await expect(timeline.scrollTop).toBe(restingTop);
		// Nothing was typed — the click alone made it writing.
		await expect(card.querySelector('.tiptap')!.textContent?.trim()).toBe(
			''
		);
	}
};

/**
 * (r) T41 — "und wenn ich was schreibe, dann [zeig] mir das halt in dem
 * Pfeil an." A draft stands in the composer: the view holds its place and
 * the arrow lights up in the primary red with the count.
 */
export const NewMessagesLightTheArrowWhileWriting: Story = {
	name: '(r) New messages — writing: the arrow lights up',
	globals: desktop1280Globals,
	args: {
		panel: 'supervision',
		panelVariant: 'inside',
		arrivals: ARRIVALS
	},
	play: async ({ canvasElement }) => {
		// Let the stage settle first: both composers mounted, the panel done
		// animating. Both composers schedule an initial focus once their
		// draft has loaded; the panel's must not pull focus out of the main
		// editor mid-word (`isTypingElsewhere`), which used to cut the draft
		// down to its first letters.
		await expectStageParts(canvasElement, {
			composers: 2,
			bubblesAtLeast: 6
		});
		// See waitForAutomaticCursor: the stage's second mount scroll must
		// not land after the arrival this story expects the view to ignore.
		await new Promise((resolve) => setTimeout(resolve, MOUNT_SETTLE_MS));
		const editor = canvasElement.querySelector<HTMLElement>(
			'[data-cy="stage-main"] .tiptap'
		)!;
		// `type` keeps the element focused for every character; `keyboard`
		// sends to whatever holds focus, which the stage can take back.
		await userEvent.type(editor, 'Das schauen wir uns gemeinsam an');
		// TipTap commits the keystrokes a tick later; the rule reads the
		// draft, so the draft has to be standing before the message lands.
		await waitFor(() =>
			expect(editor.textContent).toContain('Das schauen wir uns')
		);
		const timeline = mainTimeline(canvasElement);
		const restingTop = timeline.scrollTop;
		// The draft is standing; now the client answers.
		await userEvent.click(deliverNext(canvasElement));
		await waitFor(() =>
			expect(scrollArrow(canvasElement).className).toContain(
				'composerToolbar__button--scrollToNewest--unread'
			)
		);
		// The reader's place is kept — the view did not jump under their hands.
		await expect(timeline.scrollTop).toBe(restingTop);
		// The arrow takes them there when they are ready.
		await userEvent.click(scrollArrow(canvasElement));
		await waitFor(() =>
			expect(
				timeline.scrollHeight -
					(timeline.scrollTop + timeline.clientHeight)
			).toBeLessThanOrEqual(BOTTOM_TOLERANCE_PX)
		);
	}
};
