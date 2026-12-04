// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { placeholderContentHeight } from './placeholderContentHeight';

const editorWith = (paragraph: string) => {
	const editor = document.createElement('div');
	editor.innerHTML = paragraph;
	document.body.append(editor);
	const first = editor.firstElementChild as HTMLElement;
	vi.spyOn(first, 'getBoundingClientRect').mockReturnValue({
		top: 100,
		height: 20
	} as DOMRect);
	return editor;
};

const hintStyle = (content: string, height: string) => {
	const real = window.getComputedStyle;
	vi.spyOn(window, 'getComputedStyle').mockImplementation(
		(element, pseudo) =>
			pseudo === '::before'
				? ({ content, height } as CSSStyleDeclaration)
				: real(element)
	);
};

describe('placeholderContentHeight', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		document.body.innerHTML = '';
	});

	const empty =
		'<p class="is-empty is-editor-empty" data-placeholder="Nachricht an ratsuchende Person"><br></p>';

	it('grows to a hint that wraps onto a second line', () => {
		const editor = editorWith(empty);
		hintStyle('"Nachricht an ratsuchende Person"', '78px');
		expect(placeholderContentHeight(editor, { top: 100, height: 39 })).toBe(
			78
		);
	});

	it('keeps the content height for a one-line hint', () => {
		const editor = editorWith(empty);
		hintStyle('"Nachricht"', '20px');
		expect(placeholderContentHeight(editor, { top: 100, height: 20 })).toBe(
			20
		);
	});

	it('ignores a hint that is switched off', () => {
		const editor = editorWith(empty);
		hintStyle('none', 'auto');
		expect(placeholderContentHeight(editor, { top: 100, height: 20 })).toBe(
			20
		);
	});

	it('does not measure a field that is not laid out', () => {
		const editor = editorWith(empty);
		vi.spyOn(
			editor.firstElementChild as HTMLElement,
			'getBoundingClientRect'
		).mockReturnValue({ top: 0, height: 0 } as DOMRect);
		const styles = vi.spyOn(window, 'getComputedStyle');
		expect(placeholderContentHeight(editor, { top: 0, height: 0 })).toBe(0);
		expect(styles).not.toHaveBeenCalled();
	});

	it('ignores a field with text', () => {
		const editor = editorWith('<p>Hallo</p>');
		hintStyle('"Nachricht"', '78px');
		expect(placeholderContentHeight(editor, { top: 100, height: 20 })).toBe(
			20
		);
	});
});
