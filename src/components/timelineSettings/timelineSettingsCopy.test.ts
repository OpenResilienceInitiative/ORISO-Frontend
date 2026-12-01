import { describe, expect, it } from 'vitest';
import { TIMELINE_SETTING_OPTIONS } from '../../utils/timelineSettings/model';
import { OPTION_ICONS } from './timelineSettingsIcons';
import de from '../../resources/i18n/de/common.json';
import deInformal from '../../resources/i18n/de@informal/common.json';
import en from '../../resources/i18n/en/common.json';
import fr from '../../resources/i18n/fr/common.json';
import ru from '../../resources/i18n/ru/common.json';
import ti from '../../resources/i18n/ti/common.json';
import tr from '../../resources/i18n/tr/common.json';

const FULL = { de, en, fr, ru, ti, tr } as Record<string, any>;
const groups = Object.keys(TIMELINE_SETTING_OPTIONS) as Array<
	keyof typeof TIMELINE_SETTING_OPTIONS
>;

describe('timeline settings card copy (#2558 follow-up)', () => {
	it('gives every option an icon', () => {
		for (const group of groups) {
			for (const value of TIMELINE_SETTING_OPTIONS[group]) {
				expect(
					(OPTION_ICONS[group] as Record<string, unknown>)[value],
					`${group}.${value}`
				).toBeTruthy();
			}
		}
	});

	it.each(Object.keys(FULL))(
		'%s has a label and a one-line explanation for every option',
		(lang) => {
			const copy = FULL[lang].timelineSettings;
			expect(copy.title).toBeTruthy();
			expect(copy.description).toBeTruthy();
			for (const group of groups) {
				expect(copy[group].legend, `${group}.legend`).toBeTruthy();
				for (const value of TIMELINE_SETTING_OPTIONS[group]) {
					expect(
						copy[group][value],
						`${group}.${value}`
					).toBeTruthy();
					expect(
						copy[group][`${value}Hint`],
						`${group}.${value}Hint`
					).toBeTruthy();
				}
			}
		}
	);

	it('says what "two areas" means right on the option', () => {
		expect(de.timelineSettings.scrollModel.panes).toMatch(/oben.*unten/);
		expect(en.timelineSettings.scrollModel.panes).toMatch(/top.*below/);
	});

	it('addresses counsellors formally in de and informally in de@informal', () => {
		const formal = JSON.stringify(de.timelineSettings);
		expect(formal).not.toMatch(/\b(du|dein\w*|versuche)\b/i);
		const informal = JSON.stringify(
			(deInformal as Record<string, any>).timelineSettings
		);
		expect(informal).not.toMatch(/\b(Sie|Ihre?)\b/);
	});
});
