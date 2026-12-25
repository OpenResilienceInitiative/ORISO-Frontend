import type { Platform, ShortcutBinding } from '../types';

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

export const CHAT_MENU_SHORTCUT_LABELS: Record<ChatMenuShortcutId, string> = {
	videoCall: 'videoCall.button.startVideoCall',
	audioCall: 'videoCall.button.startCall',
	supervision: 'supervision.panel.title',
	teamChat: 'enquiry.teamDiscussion.open',
	appointment: 'sessionList.timeline.appointment.create',
	askerProfile: 'chatFlyout.askerProfil',
	archive: 'chatFlyout.archive'
};

export const getChatMenuBinding = (
	id: ChatMenuShortcutId,
	platform: Platform
): ShortcutBinding => ({
	key: CHAT_MENU_SHORTCUT_LETTERS[id],
	...chatMenuModifiers(platform)
});
