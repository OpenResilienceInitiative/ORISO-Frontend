// @vitest-environment oriso-jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import {
	enterPracticeMode,
	exitPracticeMode
} from '../../../practice/practiceMode';
import {
	buildInitialAuthorContent,
	buildSeriesDefaults,
	getGeneralRules,
	loadCircleDefaults,
	saveCircleDefaults
} from './circleDefaults';

describe('getGeneralRules', () => {
	it('provides two general rules per language', () => {
		['de', 'en', 'fr', 'tr'].forEach((language) => {
			expect(getGeneralRules(language)).toHaveLength(2);
		});
	});

	it('falls back to English for unknown languages', () => {
		expect(getGeneralRules('xx')).toEqual(getGeneralRules('en'));
	});

	it('returns a fresh copy each time', () => {
		const first = getGeneralRules('de');
		first[0] = 'mutated';
		expect(getGeneralRules('de')[0]).not.toBe('mutated');
	});
});

describe('buildInitialAuthorContent', () => {
	it('seeds every active language with the two general rules', () => {
		const draft = buildInitialAuthorContent(['de', 'en']);
		expect(draft.sourceLanguage).toBe('de');
		expect(draft.groupChatRulesTranslations.de).toHaveLength(2);
		expect(draft.groupChatRulesTranslations.en).toHaveLength(2);
		expect(draft.hintMessageTranslations.de).toMatch(/^Willkommen/);
		expect(draft.hintMessageTranslations.en).toMatch(/^Welcome/);
	});

	it('greets and rules in German for the informal German too', () => {
		const draft = buildInitialAuthorContent(['de@informal']);
		expect(draft.hintMessageTranslations['de@informal']).toMatch(
			/^Willkommen/
		);
		expect(draft.groupChatRulesTranslations['de@informal'][0]).toMatch(
			/^Sprich/
		);
	});

	it('defaults to German when no languages are active', () => {
		expect(buildInitialAuthorContent([]).sourceLanguage).toBe('de');
	});
});

describe('circle defaults persistence', () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	const defaults = {
		series: {
			duration: 90,
			repeatCount: 12,
			interval: 'WEEKLY' as const,
			modality: 'VIDEO' as const
		},
		authorContent: buildInitialAuthorContent(['de'])
	};

	it('round-trips defaults per agency', () => {
		saveCircleDefaults(7, defaults);
		expect(loadCircleDefaults(7)).toEqual(defaults);
		expect(loadCircleDefaults(8)).toBeNull();
	});

	it('overwrites older entries with newer ones', () => {
		saveCircleDefaults(7, defaults);
		saveCircleDefaults(7, {
			...defaults,
			series: { ...defaults.series, duration: 30 }
		});
		expect(loadCircleDefaults(7)?.series.duration).toBe(30);
	});

	describe('while practising (FE#2545)', () => {
		afterEach(() => exitPracticeMode());

		it('keeps a practice circle out of the real defaults', () => {
			saveCircleDefaults(7, defaults);
			enterPracticeMode({ tourId: 'consultant-group-circle' });
			saveCircleDefaults(7, {
				...defaults,
				series: { ...defaults.series, duration: 30 }
			});
			saveCircleDefaults(8, defaults);
			exitPracticeMode();

			expect(loadCircleDefaults(7)?.series.duration).toBe(90);
			expect(loadCircleDefaults(8)).toBeNull();
		});
	});

	it('ignores missing agency and corrupt payloads', () => {
		expect(loadCircleDefaults(null)).toBeNull();
		window.localStorage.setItem('oriso.circleDefaults.v1.9', '{broken');
		expect(loadCircleDefaults(9)).toBeNull();
	});
});

describe('circle format precedence (#2558 E3)', () => {
	const agencyA = {
		series: {
			duration: 90,
			repeatCount: 12,
			interval: 'WEEKLY' as const,
			modality: 'VIDEO' as const
		},
		authorContent: buildInitialAuthorContent(['de'])
	};
	const agencyB = {
		...agencyA,
		series: { ...agencyA.series, duration: 45, modality: 'AUDIO' as const }
	};

	it('opens a new circle with the favourite format over the agency default', () => {
		const fields = buildSeriesDefaults(undefined, agencyA, 'TEXT');
		expect(fields.modality).toBe('TEXT');
		// The other fields still come from the agency's last entries.
		expect(fields.duration).toBe(90);
	});

	it('falls back to the agency default when the favourite is cleared', () => {
		expect(buildSeriesDefaults(undefined, agencyA, null).modality).toBe(
			'VIDEO'
		);
		expect(buildSeriesDefaults(undefined, null, null).modality).toBe(
			'TEXT'
		);
	});

	it("keeps the favourite after switching agency, with that agency's other fields", () => {
		const fields = buildSeriesDefaults(undefined, agencyB, 'VIDEO');
		expect(fields.modality).toBe('VIDEO');
		expect(fields.duration).toBe(45);
		expect(buildSeriesDefaults(undefined, agencyB, null).modality).toBe(
			'AUDIO'
		);
	});

	it('lets a duplicate or edit prefill keep its own format', () => {
		const fields = buildSeriesDefaults(
			{ modality: 'AUDIO', duration: 30 },
			agencyA,
			'TEXT'
		);
		expect(fields.modality).toBe('AUDIO');
		expect(fields.duration).toBe(30);
	});
});
