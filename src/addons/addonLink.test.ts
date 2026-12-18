import { describe, expect, it } from 'vitest';
import {
	addonLinkPath,
	badgeText,
	localizedText,
	parseAddonParams,
	sanitizeAddonParams,
	withoutAddonParams
} from './addonLink';

const tools = { addon: 'digisucht-tools', appId: 'goals' };

describe('add-on link targets', () => {
	it('opens navigation apps on their own page', () => {
		expect(addonLinkPath({ ...tools, slot: 'asker.navigation' })).toBe(
			'/addons/digisucht-tools/goals'
		);
		expect(
			addonLinkPath({
				...tools,
				slot: 'consultant.navigation',
				sessionId: 7
			})
		).toBe('/addons/digisucht-tools/goals');
	});

	it('opens a session app as the side panel of the case view', () => {
		expect(
			addonLinkPath(
				{ ...tools, slot: 'consultant.session', sessionId: 42 },
				'/sessions/consultant/sessionView'
			)
		).toBe(
			'/sessions/consultant/sessionView/session/42?addon=digisucht-tools%2Fgoals%2Fconsultant.session'
		);
	});

	it('opens the client profile for an asker-profile app', () => {
		expect(
			addonLinkPath(
				{ ...tools, slot: 'consultant.asker-profile', sessionId: '42' },
				'/sessions/consultant/sessionView'
			)
		).toBe('/sessions/consultant/sessionView/session/42/userProfile');
	});

	it('has no target without add-on, app, session or a known slot', () => {
		expect(
			addonLinkPath({ appId: 'goals', slot: 'asker.navigation' })
		).toBe(null);
		expect(addonLinkPath({ ...tools, slot: 'consultant.session' })).toBe(
			null
		);
		expect(
			addonLinkPath({ ...tools, slot: 'admin.page', sessionId: 1 })
		).toBe(null);
		expect(addonLinkPath({ ...tools })).toBe(null);
	});
});

describe('add-on params', () => {
	const params = { reminder: 'r-1', answer: 'yes' };

	it('passes params to the app page and the side panel', () => {
		expect(
			addonLinkPath(
				{ ...tools, slot: 'consultant.navigation' },
				undefined,
				params
			)
		).toBe(
			'/addons/digisucht-tools/goals?addonParams=reminder%3Dr-1%26answer%3Dyes'
		);
		expect(
			addonLinkPath(
				{ ...tools, slot: 'consultant.session', sessionId: 42 },
				'/sessions/consultant/sessionView',
				params
			)
		).toBe(
			'/sessions/consultant/sessionView/session/42?addon=digisucht-tools%2Fgoals%2Fconsultant.session&addonParams=reminder%3Dr-1%26answer%3Dyes'
		);
	});

	it('adds nothing without params and none to the client profile', () => {
		expect(
			addonLinkPath({ ...tools, slot: 'asker.navigation' }, undefined, {})
		).toBe('/addons/digisucht-tools/goals');
		expect(
			addonLinkPath(
				{ ...tools, slot: 'consultant.asker-profile', sessionId: 42 },
				'/sessions/consultant/sessionView',
				params
			)
		).toBe('/sessions/consultant/sessionView/session/42/userProfile');
	});

	it('keeps at most five id-like params', () => {
		expect(
			sanitizeAddonParams({
				a: '1',
				Upper: '2',
				name: 'Erika Muster',
				empty: '',
				b: '2',
				c: 'x:y.z-_',
				d: '4',
				e: '5',
				f: '6'
			})
		).toEqual({ a: '1', b: '2', c: 'x:y.z-_', d: '4', e: '5' });
		expect(sanitizeAddonParams(undefined)).toEqual({});
	});

	it('reads the params of a URL and removes them', () => {
		const search =
			'?addon=documentation%2Fdocumentation&addonParams=reminder%3Dr-1%26answer%3Dno';
		expect(parseAddonParams(search)).toEqual({
			reminder: 'r-1',
			answer: 'no'
		});
		expect(parseAddonParams('?addon=documentation')).toBeNull();
		expect(withoutAddonParams(search)).toBe(
			'?addon=documentation%2Fdocumentation'
		);
		expect(withoutAddonParams('?addonParams=a%3D1')).toBe('');
	});
});

describe('localizedText', () => {
	const texts = { de: 'Ziele', en: 'Goals' };

	it('picks the user language, then German, then any text', () => {
		expect(localizedText(texts, 'en')).toBe('Goals');
		expect(localizedText(texts, 'de@informal')).toBe('Ziele');
		expect(localizedText(texts, 'fr')).toBe('Ziele');
		expect(localizedText({ en: 'Goals' }, 'fr')).toBe('Goals');
		expect(localizedText(undefined, 'de')).toBeUndefined();
	});
});

describe('badgeText', () => {
	it('shows positive counts and caps them at 99+', () => {
		expect(badgeText(undefined)).toBeNull();
		expect(badgeText(0)).toBeNull();
		expect(badgeText(-2)).toBeNull();
		expect(badgeText(7)).toBe('7');
		expect(badgeText(99)).toBe('99');
		expect(badgeText(100)).toBe('99+');
	});
});
