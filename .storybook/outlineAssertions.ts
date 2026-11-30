/**
 * Outline and selection-ring checks for Storybook play functions (FE#1134).
 *
 * Frank's rules, made checkable so nobody has to point them out again:
 *
 * 1. Outline continuity: a control that sits in a bordered box's corner (the
 *    send button in the composer field) stays INSIDE the box's line, and its
 *    corner is no rounder than the line's inner corner, so the outline runs
 *    unbroken and no stray pixel shows at the joint.
 * 2. Selection ring: a selected item at rest shows the quiet 1 px ring
 *    (`$list-item-active-rest-border-color`); selected AND focused shows the
 *    2 px ring in the active colour (`--m3-primary`). The box never changes
 *    size between the two (1 px border + 1 px inset shadow).
 *
 * The static side lives in `src/resources/styles/outlineSelectionContract.test.ts`.
 */
import { expect } from 'storybook/test';

const TOLERANCE = 0.5;

const px = (value: string) => Number.parseFloat(value) || 0;

/** Resolves a CSS colour expression (e.g. `var(--m3-primary)`) to rgb(). */
export const resolveColour = (expression: string, scope: Element): string => {
	const probe = document.createElement('span');
	probe.style.color = expression;
	(scope.parentElement ?? document.body).appendChild(probe);
	const colour = getComputedStyle(probe).color;
	probe.remove();
	return colour;
};

type Corner = 'TopLeft' | 'TopRight' | 'BottomLeft' | 'BottomRight';

/**
 * `child` stays inside `box`'s border line; every corner of `child` that
 * touches the line's inner edge is at most as round as that inner corner.
 */
export async function expectInsideOutline(box: Element, child: Element) {
	const b = box.getBoundingClientRect();
	const c = child.getBoundingClientRect();
	const bs = getComputedStyle(box);
	const cs = getComputedStyle(child);
	const inner = {
		top: b.top + px(bs.borderTopWidth),
		right: b.right - px(bs.borderRightWidth),
		bottom: b.bottom - px(bs.borderBottomWidth),
		left: b.left + px(bs.borderLeftWidth)
	};
	const where = `${child.className} in ${box.className}`;
	await expect(
		c.top,
		`${where}: top crosses the line`
	).toBeGreaterThanOrEqual(inner.top - TOLERANCE);
	await expect(
		c.right,
		`${where}: right crosses the line`
	).toBeLessThanOrEqual(inner.right + TOLERANCE);
	await expect(
		c.bottom,
		`${where}: bottom crosses the line`
	).toBeLessThanOrEqual(inner.bottom + TOLERANCE);
	await expect(
		c.left,
		`${where}: left crosses the line`
	).toBeGreaterThanOrEqual(inner.left - TOLERANCE);

	const touches: Record<Corner, boolean> = {
		TopLeft:
			Math.abs(c.top - inner.top) <= 1 &&
			Math.abs(c.left - inner.left) <= 1,
		TopRight:
			Math.abs(c.top - inner.top) <= 1 &&
			Math.abs(c.right - inner.right) <= 1,
		BottomLeft:
			Math.abs(c.bottom - inner.bottom) <= 1 &&
			Math.abs(c.left - inner.left) <= 1,
		BottomRight:
			Math.abs(c.bottom - inner.bottom) <= 1 &&
			Math.abs(c.right - inner.right) <= 1
	};
	for (const corner of Object.keys(touches) as Corner[]) {
		if (!touches[corner]) continue;
		const [v, h] = corner.startsWith('Top')
			? ['Top', corner.slice(3)]
			: ['Bottom', corner.slice(6)];
		const line = Math.max(
			px(bs[`border${v}Width` as 'borderTopWidth']),
			px(bs[`border${h}Width` as 'borderLeftWidth'])
		);
		const innerRadius = Math.max(
			0,
			px(bs[`border${corner}Radius` as 'borderTopLeftRadius']) - line
		);
		await expect(
			px(cs[`border${corner}Radius` as 'borderTopLeftRadius']),
			`${where}: ${corner} corner is rounder than the line's inner corner`
		).toBeLessThanOrEqual(innerRadius + TOLERANCE);
	}
}

/** Visible ring = border width + inset box-shadow spread, and its colour. */
const ring = (element: Element) => {
	const style = getComputedStyle(element);
	const inset = /inset/.test(style.boxShadow)
		? px(
				style.boxShadow
					.replace(/rgba?\([^)]*\)/g, '')
					.trim()
					.split(/\s+/)
					.filter((part) => part !== 'inset')[3] ?? '0'
			)
		: 0;
	return {
		width: px(style.borderTopWidth) + inset,
		colour: style.borderTopColor
	};
};

/**
 * Selected at rest → 1 px quiet ring; selected + focused → 2 px active ring.
 * `restColour` / `activeColour` are CSS expressions, resolved in the story.
 */
export async function expectSelectionRing(
	element: Element,
	state: 'rest' | 'focused',
	colours: { rest: string; active: string } = {
		rest: 'var(--oriso-outline-rest, var(--m3-primary-fixed-dim))',
		active: 'var(--m3-primary)'
	}
) {
	const { width, colour } = ring(element);
	const expected = resolveColour(
		state === 'rest' ? colours.rest : colours.active,
		element
	);
	await expect(width, `${state} ring width`).toBeCloseTo(
		state === 'rest' ? 1 : 2,
		0
	);
	await expect(colour, `${state} ring colour`).toBe(expected);
}
