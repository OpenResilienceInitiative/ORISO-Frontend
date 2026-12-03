/**
 * The guest's audible queue warning (Staging demo, Dec 2026): a short
 * two-tone chime and a spoken sentence in the guest's language. Browsers only
 * play sound after the page was touched, so `unlockQueueAudio` runs when
 * waiting starts (right after the guest's click) and on every touch; the
 * chime itself also creates the context, which browsers with sticky user
 * activation allow. Without sound support this stays silent.
 */
let context: AudioContext | null = null;
let pendingSpeech: number | null = null;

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
	if (muted) stopQueueAlert();
};

declare global {
	interface Window {
		/** Older Safari only has the prefixed constructor. */
		webkitAudioContext?: typeof AudioContext;
	}
}

const audioContextClass = (): typeof AudioContext | null =>
	globalThis.AudioContext ?? window.webkitAudioContext ?? null;

const audioContext = (): AudioContext | null => {
	const Context = audioContextClass();
	if (!Context) return null;
	try {
		context ??= new Context();
		void context.resume();
	} catch {
		context = null;
	}
	return context;
};

export const unlockQueueAudio = (): void => {
	audioContext();
};

export const resetQueueAudioForTests = (): void => {
	context = null;
	setQueueSoundMuted(false);
	if (pendingSpeech !== null) window.clearTimeout(pendingSpeech);
	pendingSpeech = null;
};

const tone = (
	audio: AudioContext,
	frequency: number,
	start: number,
	duration: number
) => {
	const oscillator = audio.createOscillator();
	const gain = audio.createGain();
	oscillator.type = 'sine';
	oscillator.frequency.value = frequency;
	gain.gain.setValueAtTime(0.0001, start);
	gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
	gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	oscillator.connect(gain).connect(audio.destination);
	oscillator.start(start);
	oscillator.stop(start + duration + 0.02);
};

/** The accept is the one alert a guest must hear, muted reminders or not. */
export interface QueueAlertOptions {
	evenWhenMuted?: boolean;
}

export const playQueueAlert = ({
	evenWhenMuted = false
}: QueueAlertOptions = {}): void => {
	if (isQueueSoundMuted() && !evenWhenMuted) return;
	const audio = audioContext();
	if (!audio) return;
	try {
		const now = audio.currentTime;
		tone(audio, 660, now, 0.22);
		tone(audio, 880, now + 0.26, 0.32);
	} catch {
		// No sound: the tab title still says it.
	}
};

/** i18n language ("de@informal", "en") → a speech language tag. */
const SPEECH_TAGS = new Map([
	['de', 'de-DE'],
	['en', 'en-GB'],
	['fr', 'fr-FR'],
	['ru', 'ru-RU'],
	['tr', 'tr-TR'],
	['ti', 'ti-ER']
]);

/** i18n language ("de@informal", "en") → a speech language tag. */
export const speechLanguageOf = (language: string | undefined): string => {
	const base = (language ?? 'de').split('@')[0].split('-')[0];
	return SPEECH_TAGS.get(base) ?? base;
};

const ENGLISH = 'en-GB';

const voiceFor = (
	voices: SpeechSynthesisVoice[],
	lang: string
): SpeechSynthesisVoice | undefined => {
	const prefix = lang.split('-')[0];
	return voices.find((candidate) => candidate.lang?.startsWith(prefix));
};

/**
 * Speak `text` in `lang`. Where the browser has no voice for the language
 * (often Tigrinya), `englishText` is spoken with an English voice instead
 * (product owner, 3 Dec 2026): a foreign voice would garble the original.
 */
export const speakQueueAlert = (
	text: string,
	lang: string,
	englishText?: string,
	{ evenWhenMuted = false }: QueueAlertOptions = {}
): void => {
	if (isQueueSoundMuted() && !evenWhenMuted) return;
	const synth = window.speechSynthesis;
	if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
	try {
		stopQueueAlert();
		const voices = synth.getVoices();
		let sentence = text;
		let sentenceLang = lang;
		let voice = voiceFor(voices, lang);
		if (voices.length > 0 && !voice && englishText) {
			sentence = englishText;
			sentenceLang = ENGLISH;
			voice = voiceFor(voices, ENGLISH);
		}
		// No fitting voice at all: the chime and the tab title speak alone.
		// While the browser still loads its voices, it picks one by `lang`.
		if (voices.length > 0 && !voice) return;
		const utterance = new SpeechSynthesisUtterance(sentence);
		utterance.lang = sentenceLang;
		utterance.rate = 0.95;
		if (voice) utterance.voice = voice;
		// After the chime, not over it.
		pendingSpeech = window.setTimeout(() => {
			pendingSpeech = null;
			synth.speak(utterance);
		}, 700);
	} catch {
		// No speech: the chime and the tab title remain.
	}
};

export const stopQueueAlert = (): void => {
	if (pendingSpeech !== null) window.clearTimeout(pendingSpeech);
	pendingSpeech = null;
	try {
		window.speechSynthesis?.cancel();
	} catch {
		// Nothing to stop.
	}
};
