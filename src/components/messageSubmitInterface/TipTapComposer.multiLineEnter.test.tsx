// @vitest-environment oriso-jsdom
import * as React from 'react';
import { createRef } from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	waitFor
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { TipTapComposer, TipTapComposerRef } from './TipTapComposer';
import { composerHtmlToTransportMarkup } from './composerTransportEncoding';
import { KeyboardShortcutsProvider } from '../../features/keyboard-shortcuts/context/KeyboardShortcutsProvider';
import { KEYBOARD_SHORTCUTS_STORAGE_KEY } from '../../features/keyboard-shortcuts/storage/preferenceStore';
import type {
	Platform,
	ShortcutBinding
} from '../../features/keyboard-shortcuts/types';

/* #2865: a counsellor typing several lines on desktop. Shift+Enter must
   always break the line, and the send key must send the whole draft, once.
   The real editor runs here: its own keymap (Shift+Enter → hard break)
   only gets the key when the composer's shortcut handler leaves it alone. */

afterEach(() => {
	cleanup();
	window.localStorage.clear();
});
beforeEach(() => window.localStorage.clear());

const storeSendBinding = (send: ShortcutBinding) => {
	window.localStorage.setItem(
		KEYBOARD_SHORTCUTS_STORAGE_KEY,
		JSON.stringify({
			version: 1,
			byUser: { __anonymous__: { 'chat.sendMessage': send } }
		})
	);
};

const renderComposer = (platform: Platform = 'windows') => {
	const ref = createRef<TipTapComposerRef>();
	const sent: string[] = [];
	const onSubmitShortcut = vi.fn(() => {
		sent.push(ref.current?.getHTML() ?? '');
	});
	const view = render(
		<KeyboardShortcutsProvider platformOverride={platform}>
			<TipTapComposer
				ref={ref}
				value=""
				placeholder="test"
				showToolbar={false}
				readOnly={false}
				onChange={() => {}}
				onSubmitShortcut={onSubmitShortcut}
			/>
		</KeyboardShortcutsProvider>
	);
	const editorElement = () =>
		view.container.querySelector('.ProseMirror') as HTMLElement;
	return { ref, sent, onSubmitShortcut, editorElement };
};

const press = (
	target: HTMLElement,
	init: {
		shiftKey?: boolean;
		altKey?: boolean;
		ctrlKey?: boolean;
		metaKey?: boolean;
	} = {}
) =>
	act(() => {
		fireEvent.keyDown(target, { key: 'Enter', code: 'Enter', ...init });
	});

const typeThreeLinesWithShiftEnter = async (platform?: Platform) => {
	const composer = renderComposer(platform);
	await waitFor(() => expect(composer.editorElement()).toBeTruthy());
	const lines = ['Zeile eins', 'Zeile zwei', 'Zeile drei'];
	lines.forEach((line, index) => {
		act(() => composer.ref.current!.insertText(line));
		if (index < lines.length - 1) {
			press(composer.editorElement(), { shiftKey: true });
		}
	});
	return composer;
};

const expectAllLines = (html: string) => {
	const transport = composerHtmlToTransportMarkup(html);
	for (const line of ['Zeile eins', 'Zeile zwei', 'Zeile drei']) {
		expect(transport).toContain(line);
	}
};

describe('TipTapComposer — multi-line draft (#2865)', () => {
	it.each([
		['default (Alt+Enter sends)', null],
		['Ctrl+Enter sends', { key: 'Enter', primaryModifier: true }],
		['Enter sends', { key: 'Enter' }]
	] as const)(
		'%s: Shift+Enter breaks the line and sends nothing',
		async (_label, send) => {
			if (send) storeSendBinding(send);
			const { ref, onSubmitShortcut } =
				await typeThreeLinesWithShiftEnter();

			expect(onSubmitShortcut).not.toHaveBeenCalled();
			const html = ref.current!.getHTML()!;
			expect(html.match(/<br\s*\/?>/g)).toHaveLength(2);
			expectAllLines(html);
		}
	);

	it('Enter sends: three Shift+Enter lines go out once, all three', async () => {
		storeSendBinding({ key: 'Enter' });
		const { editorElement, onSubmitShortcut, sent } =
			await typeThreeLinesWithShiftEnter();

		press(editorElement());

		expect(onSubmitShortcut).toHaveBeenCalledTimes(1);
		expectAllLines(sent[0]);
	});

	it('default: the send key sends three Shift+Enter lines once, all three', async () => {
		const { editorElement, onSubmitShortcut, sent } =
			await typeThreeLinesWithShiftEnter();

		press(editorElement(), { altKey: true });

		expect(onSubmitShortcut).toHaveBeenCalledTimes(1);
		expectAllLines(sent[0]);
	});
	it.each([
		['Ctrl+Enter on Windows', 'windows', { ctrlKey: true }],
		['Cmd+Enter on Mac', 'mac', { metaKey: true }]
	] as const)(
		'%s sends three Shift+Enter lines once, all three',
		async (_label, platform, modifier) => {
			storeSendBinding({ key: 'Enter', primaryModifier: true });
			const { editorElement, onSubmitShortcut, sent } =
				await typeThreeLinesWithShiftEnter(platform);

			press(editorElement(), modifier);

			expect(onSubmitShortcut).toHaveBeenCalledTimes(1);
			expectAllLines(sent[0]);
		}
	);
});
