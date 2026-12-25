/**
 * Resize grip checks for Storybook play functions (FE#1134, Frank
 * 2026-11-30: "eine Logik für jeden Griff").
 *
 * 1. A resting pill is neutral grey (`--oriso-drag-handle`), never an accent.
 * 2. While a grip is held, what it resizes wears a 2 px ring in
 *    `--m3-primary` — the card right of a list grip, the panel for the side
 *    panel's grip — and nothing moves. The list itself wears none.
 * 3. The pill sits in the middle of the visible gap (±1 px).
 * 4. A collapsed list keeps its items at most 12 px apart.
 *
 * The static side lives in `src/resources/styles/handleGrabbedContract.test.ts`
 * and the ring itself in `src/resources/styles/_handles.scss`.
 */
import { expect, waitFor } from 'storybook/test';
import { resolveColour } from './outlineAssertions';

const px = (value: string) => Number.parseFloat(value) || 0;

const pillOf = (handle: Element) =>
	handle.querySelector<HTMLElement>('.sessionsList__resizeHandlePill')!;

/**
 * Presses the grip and returns the release. It presses where the grip
 * meets the edge of what it resizes (inside the 24 px grip), so the drag
 * maths keeps the width as it is.
 */
export async function holdGrip(handle: HTMLElement) {
	const box = handle.getBoundingClientRect();
	const resized = handle.parentElement!.getBoundingClientRect();
	const edge = handle.classList.contains('sessionsList__resizeHandle--start')
		? resized.left
		: resized.right;
	const at = {
		clientX:
			edge >= box.left && edge <= box.right
				? edge
				: box.left + box.width / 2,
		clientY: box.top + box.height / 2
	};
	handle.dispatchEvent(
		new PointerEvent('pointerdown', {
			bubbles: true,
			button: 0,
			pointerId: 41,
			isPrimary: true,
			...at
		})
	);
	await waitFor(() => expect(handle.dataset.dragging).toBe('true'));
	// A few px straight down: past the hold tolerance (so holding still does
	// not collapse the list mid-check), same x (so the width stays).
	document.dispatchEvent(
		new PointerEvent('pointermove', {
			bubbles: true,
			pointerId: 41,
			clientX: at.clientX,
			clientY: at.clientY + 6
		})
	);
	return async () => {
		document.dispatchEvent(
			new PointerEvent('pointerup', {
				bubbles: true,
				pointerId: 41,
				...at
			})
		);
		await waitFor(() => expect(handle.dataset.dragging).toBe('false'));
	};
}

/** The resting pill is the neutral grip colour, not an accent. */
export async function expectRestingPillNeutral(handle: HTMLElement) {
	const pill = pillOf(handle);
	await waitFor(() =>
		expect(getComputedStyle(pill).backgroundColor).toBe(
			resolveColour('var(--oriso-drag-handle)', pill)
		)
	);
	await expect(getComputedStyle(pill).backgroundColor).not.toBe(
		resolveColour('var(--m3-primary)', pill)
	);
}

/**
 * `target` wears the 2 px ring in the active colour: its own border (same
 * width as at rest) turns primary and the overlay adds the rest, so the box
 * keeps its size.
 */
export async function expectResizeRing(
	target: HTMLElement,
	{ hostBorder = true }: { hostBorder?: boolean } = {}
) {
	const primary = resolveColour('var(--m3-primary)', target);
	const ring = getComputedStyle(target, '::after');
	await waitFor(() => {
		expect(getComputedStyle(target, '::after').content).not.toBe('none');
		if (hostBorder) {
			expect(getComputedStyle(target).borderTopColor).toBe(primary);
		}
	});
	const own = hostBorder ? px(getComputedStyle(target).borderTopWidth) : 0;
	const where = `ring on ${target.className}`;
	for (const side of ['Top', 'Right', 'Bottom'] as const) {
		await expect(
			own + px(ring[`border${side}Width`]),
			`${where}: ${side} is 2 px`
		).toBeCloseTo(2, 1);
		await expect(ring[`border${side}Color`], where).toBe(primary);
	}
	await expect(ring.position, where).toBe('absolute');
	await expect(ring.pointerEvents, where).toBe('none');
	// Above the docked composer (z 1000).
	await expect(Number(ring.zIndex), where).toBeGreaterThan(1000);
}

/** No ring, no outline, no shadow on `element` (the list column). */
export async function expectNoResizeRing(element: HTMLElement) {
	const primary = resolveColour('var(--m3-primary)', element);
	const style = getComputedStyle(element);
	const after = getComputedStyle(element, '::after');
	const where = `${element.className} must not wear a ring`;
	await expect(
		after.content === 'none' || after.borderTopColor !== primary,
		where
	).toBe(true);
	await expect(
		style.outlineStyle === 'none' || style.outlineWidth === '0px',
		where
	).toBe(true);
	await expect(style.boxShadow, where).toBe('none');
	await expect(
		style.borderRightColor === primary && px(style.borderRightWidth) > 0,
		where
	).toBe(false);
}

/** The pill's centre is the midpoint of the visible gap, ±1 px. */
export async function expectPillCentred(
	handle: HTMLElement,
	leftEdge: () => number,
	rightEdge: () => number
) {
	await waitFor(() => {
		const pill = pillOf(handle).getBoundingClientRect();
		const centre = pill.left + pill.width / 2;
		const left = leftEdge();
		const right = rightEdge();
		expect(
			Math.abs(centre - (left + right) / 2),
			`pill ${centre.toFixed(1)} between ${left.toFixed(1)} and ${right.toFixed(1)}`
		).toBeLessThanOrEqual(1);
	});
}

/** Right edge of the widest visible element among `selector` in `scope`. */
export const rightmost = (scope: ParentNode, selector: string) => () =>
	Math.max(
		...Array.from(scope.querySelectorAll(selector))
			.map((element) => element.getBoundingClientRect())
			.filter((box) => box.width > 0 && box.height > 0)
			.map((box) => box.right)
	);

/** Left edge of `selector` in `scope`. */
export const leftOf = (scope: ParentNode, selector: string) => () =>
	scope.querySelector(selector)!.getBoundingClientRect().left;

/** Collapsed list: consecutive items at most `max` px apart (and not touching). */
export async function expectRailSpacing(
	items: Element[],
	{ max = 12, min = 4 }: { max?: number; min?: number } = {}
) {
	await expect(items.length).toBeGreaterThanOrEqual(2);
	const boxes = items.map((item) => item.getBoundingClientRect());
	for (let i = 1; i < boxes.length; i += 1) {
		const gap = boxes[i].top - boxes[i - 1].bottom;
		await expect(gap, `rail gap ${i}`).toBeLessThanOrEqual(max);
		await expect(gap, `rail gap ${i}`).toBeGreaterThanOrEqual(min);
	}
}

/** Keyboard Home on the grip: collapse the list to its rail. */
export async function collapseWithGrip(handle: HTMLElement) {
	handle.focus();
	handle.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'Home', bubbles: true })
	);
}
