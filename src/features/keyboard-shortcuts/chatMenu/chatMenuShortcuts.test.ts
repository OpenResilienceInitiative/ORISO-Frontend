import { describe, expect, it } from 'vite-plus/test';
import type { Platform } from '../types';
import { isReservedBinding } from '../constants/reserved';
import { getShortcutHelpRows } from '../constants/registry';
import { validateShortcutPreferences } from '../utils/conflicts';
import {
	CHAT_MENU_SHORTCUT_IDS,
	CHAT_MENU_SHORTCUT_LETTERS,
	chatMenuModifiers
} from '../constants/chatMenuBindings';
import {
	type ChatMenuShortcutEvent,
	ariaChatMenuShortcut,
	formatChatMenuShortcut,
	matchChatMenuShortcut
} from './chatMenuShortcuts';

const PLATFORMS: Platform[] = ['mac', 'windows', 'linux', 'unknown'];

const press = (
	over: Partial<ChatMenuShortcutEvent>
): ChatMenuShortcutEvent => ({
	key: '',
	code: '',
	ctrlKey: false,
	altKey: false,
	shiftKey: false,
	metaKey: false,
	isComposing: false,
	defaultPrevented: false,
	repeat: false,
	...over
});

/** The platform's chat-menu modifiers as a key press. */
const withModifiers = (platform: Platform) => {
	const m = chatMenuModifiers(platform);
	return {
		ctrlKey: m.ctrl,
		altKey: m.alt,
		shiftKey: m.shift,
		metaKey: m.meta
	};
};

const entries = Object.entries(CHAT_MENU_SHORTCUT_LETTERS);

describe('chat-menu shortcuts: guard', () => {
	it('lists every action once', () => {
		expect([...CHAT_MENU_SHORTCUT_IDS].sort()).toEqual(
			Object.keys(CHAT_MENU_SHORTCUT_LETTERS).sort()
		);
	});

	it('gives every action its own letter', () => {
		const letters = entries.map(([, letter]) => letter);
		expect(new Set(letters).size).toBe(letters.length);
	});

	it.each(PLATFORMS)(
		'uses no browser or OS combination on %s',
		(platform) => {
			const m = chatMenuModifiers(platform);
			for (const [, letter] of entries) {
				expect(
					isReservedBinding(
						{
							key: letter,
							ctrl: m.ctrl,
							alt: m.alt,
							shift: m.shift,
							meta: m.meta
						},
						platform
					)
				).toBe(false);
			}
		}
	);

	it('never uses Ctrl+Alt outside macOS (AltGr) nor Ctrl/Cmd+Shift', () => {
		for (const platform of PLATFORMS) {
			const m = chatMenuModifiers(platform);
			if (platform !== 'mac') expect(m.ctrl && m.alt).toBe(false);
			expect((m.ctrl || m.meta) && m.shift).toBe(false);
			// Option alone types characters on a Mac.
			if (platform === 'mac') expect(m.ctrl).toBe(true);
		}
	});

	it('uses only letters on the same key in QWERTY, QWERTZ and AZERTY, and no I', () => {
		const moving = ['A', 'Q', 'W', 'Z', 'Y', 'M', 'I'];
		for (const [, letter] of entries) {
			expect(letter).toMatch(/^[A-Z]$/);
			expect(moving).not.toContain(letter);
		}
	});
});

describe('chat-menu shortcuts: matching', () => {
	it.each(PLATFORMS)('matches every action by key on %s', (platform) => {
		for (const [id, letter] of entries) {
			expect(
				matchChatMenuShortcut(
					press({
						key: letter.toLowerCase(),
						code: `Key${letter}`,
						...withModifiers(platform)
					}),
					platform
				)
			).toBe(id);
		}
	});

	it('falls back to the physical key on Russian and Tigrinya layouts', () => {
		expect(
			matchChatMenuShortcut(
				press({ key: 'М', code: 'KeyV', ...withModifiers('windows') }),
				'windows'
			)
		).toBe('videoCall');
		expect(
			matchChatMenuShortcut(
				press({ key: 'ሰ', code: 'KeyS', ...withModifiers('linux') }),
				'linux'
			)
		).toBe('supervision');
	});

	it('falls back to the physical key when ⌃⌥ types a symbol on a Mac', () => {
		expect(
			matchChatMenuShortcut(
				press({ key: '√', code: 'KeyV', ...withModifiers('mac') }),
				'mac'
			)
		).toBe('videoCall');
	});

	it('follows the printed letter on QWERTZ (key wins over code)', () => {
		// German Z sits on the physical Y key: never a chat-menu letter.
		expect(
			matchChatMenuShortcut(
				press({ key: 'z', code: 'KeyY', ...withModifiers('windows') }),
				'windows'
			)
		).toBeNull();
	});

	it('ignores AltGr, other modifiers, repeats and IME composition', () => {
		const base = { key: 'v', code: 'KeyV' };
		// AltGr on Windows = Ctrl+Alt.
		expect(
			matchChatMenuShortcut(
				press({ ...base, ctrlKey: true, altKey: true }),
				'windows'
			)
		).toBeNull();
		expect(
			matchChatMenuShortcut(
				press({ ...base, ctrlKey: true, shiftKey: true }),
				'windows'
			)
		).toBeNull();
		expect(
			matchChatMenuShortcut(
				press({ ...base, metaKey: true, shiftKey: true }),
				'mac'
			)
		).toBeNull();
		expect(matchChatMenuShortcut(press(base), 'windows')).toBeNull();
		expect(
			matchChatMenuShortcut(
				press({ ...base, ...withModifiers('windows'), repeat: true }),
				'windows'
			)
		).toBeNull();
		expect(
			matchChatMenuShortcut(
				press({
					...base,
					...withModifiers('windows'),
					isComposing: true
				}),
				'windows'
			)
		).toBeNull();
	});
});

describe('chat-menu shortcuts: labels', () => {
	it('shows ⌃⌥ on a Mac and the translated modifiers elsewhere', () => {
		expect(
			formatChatMenuShortcut('videoCall', 'mac', {
				alt: 'Alt',
				shift: 'Umschalt'
			})
		).toBe('⌃⌥V');
		expect(
			formatChatMenuShortcut('videoCall', 'windows', {
				alt: 'Alt',
				shift: 'Maj'
			})
		).toBe('Alt+Maj+V');
	});

	it('names the keys for assistive technology in ARIA terms', () => {
		expect(ariaChatMenuShortcut('archive', 'mac')).toBe('Control+Alt+R');
		expect(ariaChatMenuShortcut('archive', 'linux')).toBe('Alt+Shift+R');
	});
});

describe('chat-menu shortcuts: shared registry', () => {
	it('lists the fixed chat actions in shortcut help on desktop only', () => {
		const desktopRows = getShortcutHelpRows(true);
		expect(desktopRows.map(({ id }) => id)).toEqual(
			expect.arrayContaining([
				'chat.menu.supervision',
				'chat.menu.teamChat',
				'chat.menu.videoCall',
				'chat.menu.audioCall',
				'chat.menu.appointment',
				'chat.menu.askerProfile',
				'chat.menu.archive'
			])
		);
		expect(getShortcutHelpRows(false).map(({ id }) => id)).not.toContain(
			'chat.menu.videoCall'
		);
	});

	it.each([
		['windows', { key: 'V', alt: true, shift: true }],
		['mac', { key: 'V', ctrl: true, alt: true }]
	] as const)(
		'protects the video shortcut from reassignment on %s',
		(platform, binding) => {
			const preferences = { version: 1 as const, bindings: {} };
			expect(validateShortcutPreferences(preferences, platform)).toEqual(
				[]
			);
			expect(
				validateShortcutPreferences(
					{
						...preferences,
						bindings: { 'app.showShortcutHelp': binding }
					},
					platform
				)
			).toContainEqual(
				expect.objectContaining({
					type: 'reserved',
					actionId: 'app.showShortcutHelp'
				})
			);
		}
	);
});
