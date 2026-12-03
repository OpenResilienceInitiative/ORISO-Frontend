import { GroupChatSeriesFieldsValue } from '../../groupChat/GroupChatSeriesFields';
import { GroupChatAuthorContentDraft } from '../../groupChat/groupChatAuthorContent';
import { isPracticeMode } from '../../../practice/practiceMode';
import {
	getValidDateFormatForSelectedDate,
	getValidTimeFormatForSelectedTime
} from '../../groupChat/createChatHelpers';

/**
 * Persistence for the Gesprächskreis settings (Figma flow 8482-30552):
 * "Save last entries of agency here until they are overwritten by newer
 * entries, also provide simple two general rules across all languages."
 *
 * The last submitted configuration is stored per agency and offered as the
 * default for the next circle. New drafts start with two general rules in
 * every active language.
 */

const STORAGE_PREFIX = 'oriso.circleDefaults.v1.';

export interface CircleDefaults {
	series: Omit<GroupChatSeriesFieldsValue, 'startDate' | 'startTime'>;
	authorContent: GroupChatAuthorContentDraft;
}

const GENERAL_RULES: Record<string, [string, string]> = {
	de: [
		'Sprich von dir selbst, nicht über andere.',
		'Was hier geteilt wird, bleibt hier.'
	],
	en: [
		'Speak about yourself, not about others.',
		'What is shared here stays here.'
	],
	fr: [
		'Parlez de vous, pas des autres.',
		'Ce qui est partagé ici reste ici.'
	],
	ru: [
		'Говорите о себе, а не о других.',
		'Всё, чем здесь делятся, остаётся здесь.'
	],
	tr: [
		'Başkaları hakkında değil, kendiniz hakkında konuşun.',
		'Burada paylaşılanlar burada kalır.'
	],
	ti: ['ብዛዕባ ርእስኻ ተዛረብ፡ ብዛዕባ ካልኦት ኣይትዛረብ።', 'እቲ ኣብዚ ዝካፈል ኣብዚ ይተርፍ።']
};

/**
 * A first welcome in every offered language, so a new circle never opens
 * with an empty greeting (Dev, 2026-12-03). The author edits it freely.
 * The Tigrinya text wants a native review (Weblate).
 */
const DEFAULT_GREETINGS = {
	de: 'Willkommen im Gesprächskreis! Schön, dass du da bist. Du kannst einfach zuhören oder erzählen, was dich beschäftigt.',
	en: 'Welcome to the circle! Good to have you here. You can just listen or share what is on your mind.',
	fr: 'Bienvenue dans le groupe de parole ! Vous pouvez simplement écouter ou partager ce qui vous préoccupe.',
	ru: 'Добро пожаловать в группу! Хорошо, что вы здесь. Можно просто слушать или рассказать о том, что вас волнует.',
	tr: 'Sohbet grubuna hoş geldiniz! Burada olmanıza sevindik. Sadece dinleyebilir ya da aklınızdakileri paylaşabilirsiniz.',
	ti: 'እንቋዕ ናብ ጉጅለ ዝርርብ ብደሓን መጻእኩም። ክትሰምዑ ወይ ዘሕስበኩም ከተካፍሉ ትኽእሉ ኢኹም።'
} satisfies Record<string, string>;
type GreetingLanguage = keyof typeof DEFAULT_GREETINGS;
const isGreetingLanguage = (language: string): language is GreetingLanguage =>
	Object.hasOwn(DEFAULT_GREETINGS, language);

/** "de@informal" reads the German texts. */
const baseLanguage = (language: string) => language.split('@')[0];

export const getGeneralRules = (language: string): string[] => {
	const rules = GENERAL_RULES[baseLanguage(language)] || GENERAL_RULES.en;
	return [...rules];
};

export const getDefaultGreeting = (language: string): string => {
	const base = baseLanguage(language);
	return isGreetingLanguage(base)
		? DEFAULT_GREETINGS[base]
		: DEFAULT_GREETINGS.en;
};

export const buildInitialAuthorContent = (
	activeLanguages: string[]
): GroupChatAuthorContentDraft => {
	const languages = activeLanguages.length ? activeLanguages : ['de'];
	return {
		sourceLanguage: languages[0],
		hintMessageTranslations: Object.fromEntries(
			languages.map((language) => [
				language,
				getDefaultGreeting(language)
			])
		),
		groupChatRulesTranslations: Object.fromEntries(
			languages.map((language) => [language, getGeneralRules(language)])
		)
	};
};

const storageKey = (agencyId: number) => `${STORAGE_PREFIX}${agencyId}`;

const getStorage = (): Storage | null => {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
};

export const loadCircleDefaults = (
	agencyId: number | null
): CircleDefaults | null => {
	if (agencyId === null) {
		return null;
	}
	const storage = getStorage();
	if (!storage) {
		return null;
	}
	try {
		const raw = storage.getItem(storageKey(agencyId));
		if (!raw) {
			return null;
		}
		const parsed = JSON.parse(raw) as CircleDefaults;
		if (!parsed?.series || !parsed?.authorContent?.sourceLanguage) {
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
};

export const saveCircleDefaults = (
	agencyId: number | null,
	defaults: CircleDefaults
): void => {
	// A practice circle (FE#2545) must not become the real next default:
	// practice state lives in memory only.
	if (agencyId === null || isPracticeMode()) {
		return;
	}
	const storage = getStorage();
	if (!storage) {
		return;
	}
	try {
		storage.setItem(storageKey(agencyId), JSON.stringify(defaults));
	} catch {
		// Quota or privacy mode: defaults are a convenience, never a blocker.
	}
};

/**
 * The first series fields of a circle form. Order per field: the prefill
 * (duplicate or edit keeps its own values), then for the format the
 * counsellor's favourite (#2558 E3, beats "as last time"), then this
 * agency's last entries, then the built-in default.
 */
export const buildSeriesDefaults = (
	prefill?: Partial<GroupChatSeriesFieldsValue>,
	stored?: CircleDefaults | null,
	favouriteFormat?: GroupChatSeriesFieldsValue['modality'] | null
): GroupChatSeriesFieldsValue => ({
	startDate:
		prefill?.startDate || getValidDateFormatForSelectedDate(new Date()),
	startTime:
		prefill?.startTime || getValidTimeFormatForSelectedTime(new Date()),
	duration: prefill?.duration ?? stored?.series.duration ?? 60,
	repeatCount: prefill?.repeatCount ?? stored?.series.repeatCount ?? 1,
	interval: prefill?.interval ?? stored?.series.interval ?? 'WEEKLY',
	modality:
		prefill?.modality ??
		favouriteFormat ??
		stored?.series.modality ??
		'TEXT'
});
