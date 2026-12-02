import type { Platform } from '../types';
import { isImeComposing } from '../utils/match';

/**
 * Keyboard shortcuts of the chat room's ⋮ menu (desktop only).
 *
 * One combination for every action, typed without opening the menu:
 *
 * - Windows / Linux: Alt + Shift + letter. Not Ctrl + Alt — Windows reports
 *   AltGr as Ctrl + Alt, and AltGr types @, €, [ ] on German, French,
 *   Turkish and many other layouts. Not Ctrl + Shift — browsers and
 *   developer tools own nearly every Ctrl + Shift letter.
 * - macOS: Control + Option + letter (⌃⌥). Option alone types characters
 *   (⌥L is @ on a German Mac), Cmd + Shift letters belong to the browser.
 *
 * Letters are matched by `event.key` while it is a Latin letter (QWERTZ,
 * AZERTY, Turkish Q/F follow the printed key), and by `event.code` otherwise
 * — Russian, Tigrinya and other non-Latin layouts, and a Mac where ⌃⌥ turns
 * the letter into a symbol. Every letter below sits on the same physical key
 * in QWERTY, QWERTZ and AZERTY, so both ways agree. No I (Turkish İ/ı).
 *
 * `chatMenuShortcuts.test.ts` guards that every letter is unique and not a
 * browser or operating-system combination.
 */
export type ChatMenuShortcutId =
	| 'videoCall'
	| 'audioCall'
	| 'supervision'
	| 'teamChat'
	| 'appointment'
	| 'askerProfile'
	| 'archive';

export const CHAT_MENU_SHORTCUT_LETTERS: Record<ChatMenuShortcutId, string> = {
	videoCall: 'V',
	audioCall: 'C',
	supervision: 'S',
	teamChat: 'G',
	appointment: 'D',
	askerProfile: 'P',
	archive: 'R'
};

/** Every action, in menu order (the guard test checks it covers them all). */
export const CHAT_MENU_SHORTCUT_IDS: readonly ChatMenuShortcutId[] = [
	'supervision',
	'teamChat',
	'videoCall',
	'audioCall',
	'appointment',
	'askerProfile',
	'archive'
];

export type ChatMenuModifiers = {
	ctrl: boolean;
	alt: boolean;
	shift: boolean;
	meta: boolean;
};

/** The modifiers every chat-menu shortcut uses on this platform. */
export const chatMenuModifiers = (platform: Platform): ChatMenuModifiers =>
	platform === 'mac'
		? { ctrl: true, alt: true, shift: false, meta: false }
		: { ctrl: false, alt: true, shift: true, meta: false };

/**
 * Browser and operating-system combinations with the same modifiers, by
 * platform group. A chat-menu letter must never be one of these.
 */
export const RESERVED_CHAT_MENU_LETTERS: Record<'mac' | 'other', string[]> = {
	other: [
		// Chrome / Edge: Alt+Shift+A focus dialog, B bookmarks bar,
		// I feedback, T toolbar.
		'A',
		'B',
		'I',
		'T',
		// Alt+F / Alt+E open the browser menu; kept free with Shift too.
		'E',
		'F'
	],
	// ⌃⌥ letters have no browser default on macOS. VoiceOver uses them
	// while it runs; screen-reader users reach every action through the menu.
	mac: []
};

const LATIN_LETTER = /^[a-z]$/i;

/** The Latin letter a key press stands for, or null. */
export const shortcutLetterOf = (
	event: Pick<KeyboardEvent, 'key' | 'code'>
): string | null => {
	if (event.key && LATIN_LETTER.test(event.key)) {
		return event.key.toUpperCase();
	}
	const match = /^Key([A-Z])$/.exec(event.code ?? '');
	return match ? match[1] : null;
};

export type ChatMenuShortcutEvent = Pick<
	KeyboardEvent,
	| 'key'
	| 'code'
	| 'ctrlKey'
	| 'altKey'
	| 'shiftKey'
	| 'metaKey'
	| 'isComposing'
	| 'defaultPrevented'
	| 'repeat'
> & { keyCode?: number };

/** The chat-menu action a key press asks for, or null. */
export const matchChatMenuShortcut = (
	event: ChatMenuShortcutEvent,
	platform: Platform
): ChatMenuShortcutId | null => {
	if (event.defaultPrevented || event.repeat || isImeComposing(event)) {
		return null;
	}
	const want = chatMenuModifiers(platform);
	if (
		event.ctrlKey !== want.ctrl ||
		event.altKey !== want.alt ||
		event.shiftKey !== want.shift ||
		event.metaKey !== want.meta
	) {
		return null;
	}
	const letter = shortcutLetterOf(event);
	if (!letter) return null;
	return (
		CHAT_MENU_SHORTCUT_IDS.find(
			(id) => CHAT_MENU_SHORTCUT_LETTERS[id] === letter
		) ?? null
	);
};

export type ChatMenuShortcutLabels = { alt: string; shift: string };

/**
 * What the menu row shows: `⌃⌥V` on a Mac, `Alt+Shift+V` (translated
 * modifier names) elsewhere.
 */
export const formatChatMenuShortcut = (
	id: ChatMenuShortcutId,
	platform: Platform,
	labels: ChatMenuShortcutLabels
): string => {
	const letter = CHAT_MENU_SHORTCUT_LETTERS[id];
	return platform === 'mac'
		? `⌃⌥${letter}`
		: `${labels.alt}+${labels.shift}+${letter}`;
};

/** The `aria-keyshortcuts` value (ARIA key names, never translated). */
export const ariaChatMenuShortcut = (
	id: ChatMenuShortcutId,
	platform: Platform
): string => {
	const letter = CHAT_MENU_SHORTCUT_LETTERS[id];
	return platform === 'mac' ? `Control+Alt+${letter}` : `Alt+Shift+${letter}`;
};
