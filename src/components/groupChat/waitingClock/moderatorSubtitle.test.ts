import { describe, expect, it } from 'vite-plus/test';
import de from '../../../resources/i18n/de/common.json';
import deInformal from '../../../resources/i18n/de@informal/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';
import {
	moderatorSubtitleFallback,
	moderatorSubtitleKey
} from './moderatorSubtitle';

type Catalogue = {
	groupChat?: {
		join?: { waitingArea?: { countdown?: Record<string, string> } };
	};
};
const countdownOf = (catalogue: unknown) =>
	(catalogue as Catalogue).groupChat?.join?.waitingArea?.countdown ?? {};

const catalogues = { de, 'de@informal': deInformal, en, fr, ru, ti, tr };

// The word each language uses for "chat" in the old line, as a word of its
// own ("начать", to start, holds "чат").
const chatWord = /(^|[^\p{L}])(chat|чат|sohbet|ቻት)/iu;

describe('moderator line in the waiting room', () => {
	it('names the call an audio or video circle starts, the chat otherwise', () => {
		expect(moderatorSubtitleKey('video')).toBe('moderatorSubtitleVideo');
		expect(moderatorSubtitleKey('audio')).toBe('moderatorSubtitleAudio');
		expect(moderatorSubtitleKey(undefined)).toBe('moderatorSubtitle');
	});

	it.each(Object.entries(catalogues))(
		'%s: every locale with the line has the call lines, without "chat"',
		(_locale, catalogue) => {
			const countdown = countdownOf(catalogue);
			expect(countdown.moderatorSubtitle).toBeTruthy();
			for (const key of [
				'moderatorSubtitleVideo',
				'moderatorSubtitleAudio'
			]) {
				expect(countdown[key]).toBeTruthy();
				expect(countdown[key]).not.toMatch(chatWord);
			}
			expect(countdown.moderatorSubtitleVideo).not.toBe(
				countdown.moderatorSubtitleAudio
			);
		}
	);

	it('says it in German like the button does', () => {
		const countdown = countdownOf(de);
		expect(countdown.moderatorSubtitleVideo).toBe(
			'Sie können den Video-Call starten, sobald Sie bereit sind.'
		);
		expect(countdown.moderatorSubtitleAudio).toBe(
			'Sie können den Audio-Call starten, sobald Sie bereit sind.'
		);
	});

	// A cached catalogue without the new keys must not show the raw key.
	it.each([['video'], ['audio'], [undefined]] as const)(
		'falls back to the German line for %s',
		(kind) => {
			expect(moderatorSubtitleFallback(kind)).toBe(
				countdownOf(de)[moderatorSubtitleKey(kind)]
			);
		}
	);
});
