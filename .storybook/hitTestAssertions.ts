import { expect } from 'storybook/test';

/**
 * What a finger landing on the centre of `element` would hit.
 *
 * `userEvent` from `storybook/test` dispatches straight to its target and
 * skips hit-testing, so a control painted over by another layer still
 * "works" in a story. Assert this before clicking whenever a story is about
 * a control being reachable (#1134, #1324).
 */
export const expectReachableAtCentre = (element: Element, label?: string) => {
	const box = element.getBoundingClientRect();
	const hit = document.elementFromPoint(
		box.left + box.width / 2,
		box.top + box.height / 2
	);
	const describe = (node: Element | null) =>
		node instanceof HTMLElement
			? `${node.tagName.toLowerCase()}.${node.className}`
			: String(node);
	expect(
		element.contains(hit),
		`${label ?? describe(element)} is covered by ${describe(hit)}`
	).toBe(true);
};
