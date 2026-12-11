import { describe, expect, it } from 'vite-plus/test';
import { formatShortLocalDate } from './dateHelpers';

// 11 Dec 2026, midday UTC: the same calendar day in every test time zone.
const TS = Date.UTC(2026, 11, 11, 12);

describe('formatShortLocalDate (FE#2926 forwarded label)', () => {
	it.each([
		['de', '11.12.2026'],
		['de@informal', '11.12.2026'],
		['en', '12/11/2026']
	])('formats for %s without throwing', (locale, expected) => {
		expect(formatShortLocalDate(TS, locale)).toBe(expected);
	});
});
