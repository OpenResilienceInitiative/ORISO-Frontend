// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

/* An editor whose document is plain HTML we control, and whose options (with
   onUpdate) the test can reach — the real editor's timing is what varies. */
const mocks = vi.hoisted(() => {
	const editor: any = {
		isDestroyed: false,
		html: '',
		setEditable: vi.fn(),
		getHTML: () => editor.html,
		state: {
			doc: {
				get textContent() {
					return editor.html.replace(/<[^>]+>/g, '');
				}
			},
			tr: { setMeta: () => ({}) }
		},
		view: { dispatch: vi.fn() },
		commands: {
			setTextAlign: vi.fn(),
			clearContent: vi.fn(),
			focus: vi.fn(),
			setContent: vi.fn((next: string) => {
				editor.html = next;
			})
		}
	};
	return { editor, options: null as any };
});

vi.mock('./inputField/ComposerFormatMenus', () => ({
	ComposerSelectionFormatMenu: () => null,
	SlashFormatList: () => null
}));

vi.mock('@tiptap/react', () => ({
	EditorContent: () => null,
	useEditor: (options: any) => {
		mocks.options = options;
		return mocks.editor;
	}
}));

// The component import must follow the hoisted module mock.
// eslint-disable-next-line import/first
import { TipTapComposer } from './TipTapComposer';

const props = {
	placeholder: 'test',
	showToolbar: false,
	readOnly: false,
	onSubmitShortcut: () => {}
};

/** A keystroke: the editor moves on and reports its new HTML. */
const type = (html: string) => {
	mocks.editor.html = html;
	mocks.options.onUpdate({ editor: mocks.editor });
};

beforeEach(() => {
	mocks.editor.html = '';
	vi.clearAllMocks();
});
afterEach(() => cleanup());

describe('TipTapComposer — a value that lags behind the editor', () => {
	/* CI, under load (Enquiry team panel spec): the editor was at "Wir besp"
	   while the parent re-rendered with the value from the keystroke before,
	   "Wir bes". The value sync wrote that back and the "p" was gone —
	   "Wir besrechen". An echo of the editor's own earlier state is not news. */
	it('does not write its own earlier state back over newer typing', () => {
		const onChange = vi.fn();
		const view = render(
			<TipTapComposer {...props} value="" onChange={onChange} />
		);

		type('<p>Wir bes</p>');
		type('<p>Wir besp</p>');
		view.rerender(
			<TipTapComposer
				{...props}
				value="<p>Wir bes</p>"
				onChange={onChange}
			/>
		);

		expect(mocks.editor.commands.setContent).not.toHaveBeenCalledWith(
			'<p>Wir bes</p>'
		);
		expect(mocks.editor.html).toBe('<p>Wir besp</p>');
	});

	/* #1613, CI trace (Enquiry team panel spec): the parent had caught up
	   with "Wir", the space was typed, and the parent re-rendered with a new
	   onChange but still "Wir". The sync re-ran on the new callback and wrote
	   "Wir" back: "Wirbesprechendiese Anfrage im Team." */
	it('keeps every space when the parent re-renders one keystroke behind', () => {
		const sentence = 'Wir besprechen diese Anfrage im Team.';
		const view = render(
			<TipTapComposer {...props} value="" onChange={vi.fn()} />
		);
		let typed = '';
		for (const character of sentence) {
			// The parent catches up with every keystroke so far …
			view.rerender(
				<TipTapComposer
					{...props}
					value={typed ? `<p>${typed}</p>` : ''}
					onChange={vi.fn()}
				/>
			);
			typed += character;
			type(`<p>${typed}</p>`);
			// … then renders once more, still a keystroke behind, with a
			// fresh callback (a draft load or typing status changed it).
			view.rerender(
				<TipTapComposer
					{...props}
					value={`<p>${typed.slice(0, -1)}</p>`}
					onChange={vi.fn()}
				/>
			);
		}

		expect(mocks.editor.html).toBe(`<p>${sentence}</p>`);
	});

	it('keeps the first keystroke when the parent echoes an equivalent empty paragraph', () => {
		const onChange = vi.fn();
		const view = render(
			<TipTapComposer {...props} value="" onChange={onChange} />
		);
		type('<p>W</p>');

		view.rerender(
			<TipTapComposer
				{...props}
				value='<p style="text-align: left"></p>'
				onChange={onChange}
			/>
		);

		expect(mocks.editor.html).toBe('<p>W</p>');
	});

	it.each(['', '<p style="text-align: left"></p>'])(
		'clears unacknowledged typing on a new scope with blank value %j',
		(value) => {
			const onChange = vi.fn();
			const view = render(
				<TipTapComposer
					{...props}
					value=""
					valueScope="case-a"
					onChange={onChange}
				/>
			);
			type('<p>W</p>');

			view.rerender(
				<TipTapComposer
					{...props}
					value={value}
					valueScope="case-b"
					onChange={onChange}
				/>
			);

			expect(mocks.editor.html).toBe(value);
		}
	);

	it('still replaces a loaded draft when the parent requests an empty document', () => {
		const onChange = vi.fn();
		const view = render(
			<TipTapComposer
				{...props}
				value="<p>Entwurf</p>"
				onChange={onChange}
			/>
		);
		type('<p>Entwurf mit Eingabe</p>');

		view.rerender(
			<TipTapComposer
				{...props}
				value='<p style="text-align: left"></p>'
				onChange={onChange}
			/>
		);

		expect(mocks.editor.html).toBe('<p style="text-align: left"></p>');
	});

	it('still applies a value the editor never produced (a draft, a reset)', () => {
		const onChange = vi.fn();
		const view = render(
			<TipTapComposer {...props} value="" onChange={onChange} />
		);

		type('<p>Wir bes</p>');
		view.rerender(
			<TipTapComposer
				{...props}
				value="<p>Gespeicherter Entwurf</p>"
				onChange={onChange}
			/>
		);

		expect(mocks.editor.html).toBe('<p>Gespeicherter Entwurf</p>');
	});

	/* A conversation switch keeps the composer mounted: a draft loaded later
	   can equal something typed here minutes ago. Once the parent has caught
	   up with the editor, that earlier state is no longer an echo. */
	it('applies an earlier state again once the parent has caught up', () => {
		const onChange = vi.fn();
		const view = render(
			<TipTapComposer {...props} value="" onChange={onChange} />
		);
		const renderWith = (value: string) =>
			view.rerender(
				<TipTapComposer {...props} value={value} onChange={onChange} />
			);

		type('<p>Hallo</p>');
		renderWith('<p>Hallo</p>');
		type('<p>Hallo, wie geht es?</p>');
		renderWith('<p>Hallo, wie geht es?</p>');
		renderWith('<p>Hallo</p>');

		expect(mocks.editor.html).toBe('<p>Hallo</p>');
	});
});

describe('TipTapComposer — typing past maxLength', () => {
	/* TipTap's setContent emits an update by default, so the truncation
	   already reports the shortened text through a nested onUpdate. */
	it('reports the shortened text once, not twice', () => {
		const onChange = vi.fn();
		mocks.editor.commands.setContent.mockImplementationOnce(
			(next: string) => {
				mocks.editor.html = next;
				mocks.options.onUpdate({ editor: mocks.editor });
			}
		);
		render(
			<TipTapComposer
				{...props}
				value=""
				maxLength={5}
				onChange={onChange}
			/>
		);

		type('<p>Hallo Welt</p>');

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith('Hallo');
	});
});
