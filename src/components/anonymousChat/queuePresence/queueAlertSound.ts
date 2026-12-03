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

export const playQueueAlert = (): void => {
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

export const speakQueueAlert = (text: string, lang: string): void => {
	const synth = window.speechSynthesis;
	if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
	try {
		stopQueueAlert();
		const utterance = new SpeechSynthesisUtterance(text);
		utterance.lang = lang;
		utterance.rate = 0.95;
		const prefix = lang.split('-')[0];
		const voices = synth.getVoices();
		const voice = voices.find((candidate) =>
			candidate.lang?.startsWith(prefix)
		);
		// No voice for this language (often Tigrinya): a foreign voice would
		// garble the text, so the chime and the tab title speak alone. While
		// the browser still loads its voices, it picks one by `lang`.
		if (voices.length > 0 && !voice) return;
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
