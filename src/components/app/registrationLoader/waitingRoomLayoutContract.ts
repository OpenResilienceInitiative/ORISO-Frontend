import {
	expectedCardWidthRange,
	expectedSmCardWidthPx,
	rootFontPx
} from './handoverCardSize';

/** The stage splits the page from this width on (MUI `lg`). */
const STAGE_SPLIT_PX = 1200;
/**
 * One card size in every room (#1735). Below the theme's `sm` (520 px)
 * 18.75rem; from `sm` up a share of the window (same look at any zoom), at
 * most one and a half across; the height fills the free room and crops the
 * motif, so no card is cut off behind the bar and the cards stay a carousel
 * with arrows and dots (Frank, 2026-11-20), see `handoverCardSize`.
 */
const CARD_SM_PX = 520;

export interface WaitingRoomLayoutOptions {
	/**
	 * The room stands in `WaitingRoomFrame` with the shared bar. `false` only
	 * for a part shown on its own (the group's info gallery); cards are still
	 * checked. `'card'` for the same room inside the app's chat card (the
	 * self-help group opened from the session list, #1219; approved by the
	 * product owner 2026-10-16): no stage, the bar is the card's last row.
	 */
	frame?: boolean | 'card';
	/**
	 * `false` for a step that shows no bar: the live chat looking for a live
	 * counsellor ("Wer ist gerade live?", and the same view after "Ich
	 * warte"). Only the bar and its gate are not checked; the stage, the
	 * legal links, the build label and `fitsViewport` still are (#2840:
	 * that step scrolled by 136 px).
	 */
	bar?: boolean;
	/** The room must show the card carousel (otherwise: if shown, right size). */
	cards?: boolean;
	/**
	 * The story renders a non-red primary colour: no stage effect pixel may be
	 * red-dominant (the dots used to be drawn in a fixed red, #1735).
	 */
	stageNotRed?: boolean;
	/**
	 * The room fits the window: the page does not scroll (Frank, 2026-12-04:
	 * "dass man nicht wirklich scrollen soll, wenn man es nicht braucht").
	 * Off for rooms whose content really needs the height (a guest's sign-up
	 * form under the call check).
	 */
	fitsViewport?: boolean;
	timeoutMs?: number;
}

/** True when the topmost element at the centre of `el` belongs to `el`. */
const reachable = (doc: Document, el: HTMLElement) => {
	const rect = el.getBoundingClientRect();
	const top = Math.max(rect.top, 0);
	const bottom = Math.min(rect.bottom, doc.defaultView!.innerHeight);
	const hit = doc.elementFromPoint(
		rect.left + rect.width / 2,
		(top + bottom) / 2
	);
	return !!hit && el.contains(hit);
};

const redDominantPixels = (canvas: HTMLCanvasElement) => {
	const context = canvas.getContext('2d');
	if (!context || !canvas.width || !canvas.height) return 0;
	const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
	let count = 0;
	for (let i = 0; i < data.length; i += 4) {
		const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
		if (a > 80 && r - b > 40 && r - g > 40) count += 1;
	}
	return count;
};

const drawnPixels = (canvas: HTMLCanvasElement) => {
	const context = canvas.getContext('2d');
	if (!context || !canvas.width || !canvas.height) return false;
	const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
	for (let i = 3; i < data.length; i += 4) if (data[i] > 40) return true;
	return false;
};

const checkCards = (
	canvasElement: HTMLElement,
	options: WaitingRoomLayoutOptions
): string | null => {
	const cards = [
		...canvasElement.querySelectorAll<HTMLElement>(
			'[data-cy^="handover-card-"]'
		)
	];
	if (!cards.length) {
		return options.cards ? 'the card carousel is missing' : null;
	}
	const doc = canvasElement.ownerDocument;
	const viewport = doc.defaultView!.innerWidth;
	const { min, max } = expectedCardWidthRange(doc, viewport, CARD_SM_PX);
	const widths = cards.map((card) => card.getBoundingClientRect().width);
	if (widths.some((w) => Math.abs(w - widths[0]) > 1)) {
		return `cards differ in width: ${widths.map(Math.round).join(', ')}px`;
	}
	const width = widths[0];
	if (width < min - 1 || width > max + 1) {
		return `card is ${Math.round(width)}px wide, expected ${Math.round(min)}–${Math.round(max)}px`;
	}
	if (viewport >= CARD_SM_PX) {
		// The fluid formula, recomputed: a share of the window, at most one
		// and a half across the carousel block.
		const block = cards[0].closest('[data-cy="handover-carousel"]')
			?.parentElement?.parentElement;
		if (block) {
			const expected = expectedSmCardWidthPx(
				block.clientWidth,
				doc.defaultView!.innerWidth,
				rootFontPx(doc),
				doc.defaultView!.innerHeight
			);
			if (Math.abs(width - expected) > 2) {
				return `card is ${Math.round(width)}px wide, the fluid size here is ${Math.round(expected)}px`;
			}
		}
	}
	return null;
};

const checkStageColour = (canvasElement: HTMLElement): string | null => {
	const canvases = [
		...canvasElement.ownerDocument.querySelectorAll<HTMLCanvasElement>(
			'.stageLayout__stage canvas'
		)
	];
	if (!canvases.length) return 'the stage draws no effect canvas';
	if (!canvases.some(drawnPixels))
		return 'the stage effect has not drawn yet';
	const red = canvases.reduce((sum, c) => sum + redDominantPixels(c), 0);
	return red ? `${red} stage pixels are red on a non-red brand` : null;
};

const checkGate = (doc: Document, footer: HTMLElement): string | null => {
	const bar = footer.getBoundingClientRect();
	const gate = footer.querySelector<HTMLElement>(
		'[data-cy-state], button[type="submit"]'
	);
	if (!gate) return 'no gate button inside the bar';
	// Paddings and at most one round exit (56px) beside it.
	const button = gate.getBoundingClientRect();
	/* A room may stand one quiet control beside the gate in the same row —
	   the self-help group's calendar pill (Frank, 2026-10-19). It marks
	   itself; the gate keeps everything else. */
	const side = footer.querySelector<HTMLElement>('[data-bar-side]');
	const sideRect = side?.getBoundingClientRect();
	const beside =
		sideRect && Math.abs(sideRect.top - button.top) < button.height
			? sideRect.width + 16
			: 0;
	if (button.width < bar.width - 140 - beside) {
		return `gate button is ${button.width}px in a ${bar.width}px bar`;
	}
	if (!gate.hasAttribute('disabled') && !reachable(doc, gate)) {
		return 'something covers the gate button';
	}
	return null;
};

/**
 * The room in the app's chat card: the shared bar is the card's last row —
 * as wide as the card, at its bottom edge, in the flow (not fixed to the
 * window, where it would cover the session list) — and no second stage
 * stands inside the app shell. Only the column above the bar may scroll.
 */
const checkCardFrame = (canvasElement: HTMLElement): string | null => {
	const doc = canvasElement.ownerDocument;
	const footer = canvasElement.querySelector<HTMLElement>(
		'[data-cy="registration-footer"]'
	);
	if (!footer) return 'the shared RegistrationFooter bar is missing';
	const card = footer.closest<HTMLElement>('.session');
	if (!card) return 'the bar does not stand in a chat card';
	if (getComputedStyle(footer).position === 'fixed') {
		return 'the bar is fixed to the window, not part of the card';
	}
	const bar = footer.getBoundingClientRect();
	const box = card.getBoundingClientRect();
	const border = card.offsetWidth - card.clientWidth;
	if (Math.abs(bar.width - card.clientWidth) > 2) {
		return `bar is ${bar.width}px wide in a ${card.clientWidth}px card`;
	}
	if (bar.left < box.left - 1 || bar.right > box.right + 1) {
		return 'bar reaches outside the card';
	}
	if (Math.abs(box.bottom - border / 2 - bar.bottom) > 3) {
		return `bar ends ${box.bottom - bar.bottom}px above the card's bottom`;
	}
	if (card.scrollHeight > card.clientHeight + 1) {
		return 'the card scrolls as a whole';
	}
	if (card.querySelector('.stageLayout, .stage')) {
		return 'a stage stands inside the chat card';
	}
	return checkGate(doc, footer);
};

/** The shared bar: there, as wide as its column, fixed, with its gate. */
const checkBar = (doc: Document, viewport: number): string | null => {
	const footer = doc.querySelector<HTMLElement>(
		'[data-cy="registration-footer"]'
	);
	if (!footer) return 'the shared RegistrationFooter bar is missing';
	const bar = footer.getBoundingClientRect();
	const expectedWidth =
		viewport >= STAGE_SPLIT_PX ? viewport * 0.6 : viewport;
	if (Math.abs(bar.width - expectedWidth) > 2) {
		return `bar is ${bar.width}px wide, expected ${expectedWidth}px`;
	}
	if (Math.abs(bar.right - viewport) > 2) {
		return `bar ends at ${bar.right}px, not at the right edge ${viewport}px`;
	}
	if (getComputedStyle(footer).position !== 'fixed') {
		return 'bar is not fixed to the bottom edge';
	}
	return checkGate(doc, footer);
};

const checkFrame = (
	canvasElement: HTMLElement,
	options: WaitingRoomLayoutOptions
): string | null => {
	const doc = canvasElement.ownerDocument;
	const viewport = doc.defaultView!.innerWidth;
	const handover = doc.querySelector<HTMLElement>(
		'[data-cy="registration-handover"]'
	);
	if (handover && getComputedStyle(handover).position === 'fixed') {
		// The old overlay painted over the stage and the legal links.
		return 'the handover is a fixed overlay';
	}
	// A step without a bar skips the bar and its gate, nothing else.
	const barProblem = options.bar === false ? null : checkBar(doc, viewport);
	if (barProblem) return barProblem;
	const columnLegalRows = [
		...doc.querySelectorAll<HTMLElement>('.stageLayout__legalLinks')
	].filter((row) => row.getClientRects().length > 0);
	if (columnLegalRows.length > 0) {
		// It stood behind the fixed bar between 900 and 1199 px (#1895).
		return 'legal links are printed under the column, behind the bar';
	}
	if (viewport < STAGE_SPLIT_PX) {
		const menu = doc.querySelector<HTMLElement>(
			'[data-cy="group-entry-legal-menu"]'
		);
		if (!menu || !reachable(doc, menu)) {
			return 'no reachable "Rechtliches" menu in the header';
		}
	}
	if (viewport >= STAGE_SPLIT_PX) {
		const stage = doc.querySelector<HTMLElement>('.stage');
		if (!stage) return 'the red stage is missing beside the column';
		const panel = stage.getBoundingClientRect();
		if (panel.width < viewport * 0.3 || panel.left > 1) {
			return `stage stands at ${panel.left}px, ${panel.width}px wide`;
		}
		if (!reachable(doc, stage)) return 'something covers the red stage';
		const shownLegalRows = [
			...doc.querySelectorAll<HTMLElement>(
				'.stage__legalLinks, .stageLayout__legalLinks'
			)
		].filter((row) => row.getClientRects().length > 0);
		if (shownLegalRows.length !== 1) {
			return `legal links are shown ${shownLegalRows.length} times, expected once`;
		}
	}
	return null;
};

/**
 * Always: the build label never takes a row of its own (it stood under the
 * column with the bar's clearance below it: a 136 px empty scroll area), and
 * the live chat's breathing-companion entry is never behind the bar.
 * With `fitsViewport`: the page itself does not scroll.
 */
const checkFit = (
	canvasElement: HTMLElement,
	options: WaitingRoomLayoutOptions
): string | null => {
	const doc = canvasElement.ownerDocument;
	const view = doc.defaultView!;
	const identity = doc.querySelector<HTMLElement>(
		'.stageLayout--waitingRoom .stageLayout__footer--withIdentity'
	);
	if (identity && identity.getClientRects().length > 0) {
		if (getComputedStyle(identity).position !== 'fixed') {
			return 'the build label takes a row of its own under the column';
		}
		if (identity.getBoundingClientRect().height > 16) {
			return `the build label is ${identity.getBoundingClientRect().height}px high`;
		}
	}
	const footer = doc.querySelector<HTMLElement>(
		'[data-cy="registration-footer"]'
	);
	const barTop = footer?.getBoundingClientRect().top ?? view.innerHeight;
	const companion = doc.querySelector<HTMLElement>(
		'[data-cy="live-chat-companion-entry"]'
	);
	if (companion) {
		const rect = companion.getBoundingClientRect();
		if (rect.bottom > barTop + 1 || !reachable(doc, companion)) {
			return 'the breathing-companion entry is behind the bar';
		}
	}
	if (options.fitsViewport) {
		const scroll = doc.scrollingElement!;
		const over = scroll.scrollHeight - view.innerHeight;
		if (over > 1) return `the page scrolls by ${over}px`;
		// The layout is its own scroll container in the app: below 1200 px
		// the column stood a header lower and still took the window's
		// height, so the room scrolled by 60 px while the page did not
		// (#2840).
		const layout = doc.querySelector<HTMLElement>(
			'.stageLayout--waitingRoom'
		);
		const inside = layout ? layout.scrollHeight - layout.clientHeight : 0;
		if (inside > 1) return `the room scrolls by ${inside}px`;
	}
	return null;
};

const check = (
	canvasElement: HTMLElement,
	options: WaitingRoomLayoutOptions
): string | null =>
	(options.frame === false
		? null
		: options.frame === 'card'
			? checkCardFrame(canvasElement)
			: checkFrame(canvasElement, options)) ??
	checkCards(canvasElement, options) ??
	(options.frame === false ? null : checkFit(canvasElement, options)) ??
	(options.stageNotRed ? checkStageColour(canvasElement) : null);

/**
 * The layout every waiting room promises, checked in the browser. Each
 * waiting-room story runs it, so a merge that moves the bar, drops the stage
 * or shrinks the button fails a story instead of reaching Dev (#1219, #1735;
 * Frank, 2026-10-15: "nicht ein anderer Frontend-Merge wieder was
 * überschreibt"). One contract for all rooms; there is no second one.
 *
 * - The red stage stands beside the column on a desktop, uncovered.
 * - The bar is fixed to the bottom edge: the full width on a phone, the
 *   white column (60vw) on a desktop, ending at the right edge.
 * - The gate button spans the bar's row and nothing covers it.
 * - On a desktop the legal links stand once, on the stage; below 1200 px in
 * the header's "Rechtliches" menu, never behind the bar (#1895).
 * - Cards, wherever shown, have the live chat's size.
 * - The build label is a quiet line in the bar's edge, never a row; the
 *   breathing-companion entry is never behind the bar; with `fitsViewport`
 *   the page does not scroll (Frank, 2026-12-04).
 *
 * Plain DOM and plain errors, like `waitingClockStoryChecks.ts`, so this file
 * type-checks with the app and needs no `storybook/test`.
 */
export const expectWaitingRoomLayout = async (
	canvasElement: HTMLElement,
	options: WaitingRoomLayoutOptions = {}
) => {
	const until = Date.now() + (options.timeoutMs ?? 3000);
	let problem = check(canvasElement, options);
	while (problem && Date.now() < until) {
		await new Promise((resolve) => setTimeout(resolve, 50));
		problem = check(canvasElement, options);
	}
	if (problem) {
		throw new Error(`Waiting-room layout contract: ${problem}`);
	}
};
