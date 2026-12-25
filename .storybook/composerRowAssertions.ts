import { expect, waitFor } from 'storybook/test';

/**
 * Story assertions for the composer's default action bar (product owner,
 * 02.12.2026). dev.oriso.org v2.0.19 showed the bar broken into two rows
 * (scroll arrow alone above the rest) with the placeholder peeking out
 * between the buttons as "ric", "ra", "er".
 */

const rectOf = (element: Element) => element.getBoundingClientRect();

const overlaps = (a: DOMRect, b: DOMRect) =>
	a.left < b.right &&
	b.left < a.right &&
	a.top < b.bottom &&
	b.top < a.bottom;

const barButtons = (shell: HTMLElement) => [
	...shell.querySelectorAll<HTMLElement>(
		'.composerToolbar--default .composerToolbar__button'
	)
];

/**
 * The bar is one line of round buttons, and no text but the unread badge
 * and screen-reader-only text shows in it or behind it: the placeholder
 * and the draft never sit under a button.
 */
export const expectToolbarOnOneLine = async (shell: HTMLElement) => {
	await waitFor(() => {
		const buttons = barButtons(shell);
		expect(buttons.length).toBeGreaterThanOrEqual(3);
		const bar = shell.querySelector<HTMLElement>(
			'.composerToolbar--default'
		)!;
		expect(getComputedStyle(bar).display).toBe('flex');
		const top = rectOf(buttons[0]).top;
		for (const button of buttons)
			expect(Math.abs(rectOf(button).top - top)).toBeLessThanOrEqual(1);
	});
	for (const node of shell.querySelectorAll<HTMLElement>(
		'.composerToolbar--default *'
	)) {
		const ownText = [...node.childNodes]
			.filter((child) => child.nodeType === Node.TEXT_NODE)
			.map((child) => child.textContent?.trim())
			.join('');
		if (!ownText) continue;
		expect(
			node.closest('.sr-only, .composerToolbar__badge'),
			`visible text "${ownText}" in the action bar`
		).not.toBeNull();
	}
	const editor = shell.querySelector<HTMLElement>('.ProseMirror')!;
	for (const button of barButtons(shell))
		expect(
			overlaps(rectOf(button), rectOf(editor)),
			'a bar button covers the text'
		).toBe(false);
};

/**
 * Every composer, one pane or two (product owner, 03.12.2026): the action
 * bar is one row of buttons — the scroll arrow included — and the text
 * starts below it, never between the buttons.
 */
export const expectToolbarAboveText = async (shell: HTMLElement) => {
	await expectToolbarOnOneLine(shell);
	await waitFor(() => {
		const editor = rectOf(shell.querySelector('.ProseMirror')!);
		for (const button of barButtons(shell).map(rectOf))
			expect(button.bottom).toBeLessThanOrEqual(editor.top + 1);
	});
};
