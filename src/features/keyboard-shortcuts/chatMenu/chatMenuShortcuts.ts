import type { Platform } from '../types';
import {
	CHAT_MENU_SHORTCUT_IDS,
	CHAT_MENU_SHORTCUT_LETTERS,
	chatMenuModifiers,
	getChatMenuBinding,
	type ChatMenuShortcutId
} from '../constants/chatMenuBindings';
import { formatShortcut } from '../utils/format';
import { isImeComposing } from '../utils/match';

export type { ChatMenuShortcutId } from '../constants/chatMenuBindings';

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
	return formatShortcut(getChatMenuBinding(id, platform), platform, {
		symbolic: platform === 'mac',
		labels
	});
};

/** The `aria-keyshortcuts` value (ARIA key names, never translated). */
export const ariaChatMenuShortcut = (
	id: ChatMenuShortcutId,
	platform: Platform
): string => {
	const letter = CHAT_MENU_SHORTCUT_LETTERS[id];
	return platform === 'mac' ? `Control+Alt+${letter}` : `Alt+Shift+${letter}`;
};
