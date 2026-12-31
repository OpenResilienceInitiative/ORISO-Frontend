import {
	OrisoTone,
	playOrisoTone,
	resetOrisoTonesForTests,
	stopOrisoTones,
	unlockOrisoTones
} from '../../../utils/sound/orisoTones';

/**
 * The guest's audible queue reminders (Staging demo, Dec 2026). Tones only
 * since 9 Dec 2026 (Frank): a short melody per event from the shared ORISO
 * tone set, no speech. The words stay on the page: the notice, the tab
 * title. Browsers only play sound after the page was touched, so
 * `unlockQueueAudio` runs when waiting starts (right after the guest's click)
 * and on every touch. Without sound support this stays silent.
 */

/** The guest switched the waiting page's sounds off (Staging demo, Dec 2026). */
const MUTED_KEY = 'oriso.liveChat.queueSoundMuted';

export const isQueueSoundMuted = (): boolean => {
	try {
		return window.localStorage.getItem(MUTED_KEY) === '1';
	} catch {
		return false;
	}
};

export const setQueueSoundMuted = (muted: boolean): void => {
	try {
		if (muted) window.localStorage.setItem(MUTED_KEY, '1');
		else window.localStorage.removeItem(MUTED_KEY);
	} catch {
		// No storage: the choice lasts as long as nothing asks again.
	}
	if (muted) stopOrisoTones();
};

export const unlockQueueAudio = (): void => {
	unlockOrisoTones();
};

export const resetQueueAudioForTests = (): void => {
	resetOrisoTonesForTests();
	setQueueSoundMuted(false);
};

/** The accept is the one alert a guest must hear, muted reminders or not. */
export interface QueueAlertOptions {
	evenWhenMuted?: boolean;
}

/** The waiting page's tones: question, notice, urgent and ready. */
export type QueueTone = Extract<
	OrisoTone,
	'question' | 'notice' | 'urgent' | 'ready'
>;

export const playQueueTone = (
	tone: QueueTone,
	{ evenWhenMuted = false }: QueueAlertOptions = {}
): void => {
	// "ready" must be heard alone, not blended with a reminder still sounding.
	if (tone === 'ready') stopOrisoTones();
	playOrisoTone(tone, { muted: isQueueSoundMuted() && !evenWhenMuted });
};
