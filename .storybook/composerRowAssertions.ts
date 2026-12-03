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
 * Desktop default: the bar and the text share ONE row — leading tools,
 * the text, trailing tools, send — and the field rests one line tall.
 */
export const expectComposerOnOneRow = async (shell: HTMLElement) => {
	await waitFor(() =>
		expect(shell.getAttribute('data-one-row')).toBe('true')
	);
	await expectToolbarOnOneLine(shell);
	await waitFor(() => {
		const editor = rectOf(shell.querySelector('.ProseMirror')!);
		const buttons = barButtons(shell).map(rectOf);
		const rowMiddle = (buttons[0].top + buttons[0].bottom) / 2;
		expect(
			Math.abs((editor.top + editor.bottom) / 2 - rowMiddle)
		).toBeLessThanOrEqual(4);
		// Tools on both sides of the text.
		expect(buttons.some((button) => button.right <= editor.left)).toBe(
			true
		);
		expect(buttons.some((button) => button.left >= editor.right)).toBe(
			true
		);
		const field = rectOf(shell.querySelector('.textarea__input')!);
		expect(field.height).toBeLessThanOrEqual(60);
	});
};
