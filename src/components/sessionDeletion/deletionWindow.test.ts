import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import {
	deletionWindowPhrase,
	dueAtFrom,
	formatDeletionDay,
	formatDeletionMoment,
	formatDeletionDueAt,
	formatDeletionLongDay,
	parseIsoDuration
} from './deletionWindow';

const translate = (key: string, options?: Record<string, unknown>) =>
	`${key}${options ? ' ' + JSON.stringify(options) : ''}`;

describe('parseIsoDuration', () => {
	it.each([
		['P14D', 14 * 24 * 60 * 60 * 1000],
		['PT48H', 48 * 60 * 60 * 1000],
		['PT1M', 60 * 1000],
		['P1DT12H', 36 * 60 * 60 * 1000],
		['PT90S', 90 * 1000],
		['PT0S', 0],
		['PT0.5S', 0]
	])('reads %s', (value, ms) => {
		expect(parseIsoDuration(value)).toBe(ms);
	});

	it.each([undefined, null, '', 'P', 'PT', 'OFF', '14 days', 'P1W'])(
		'has no window for %s',
		(value) => {
			expect(parseIsoDuration(value as string)).toBeNull();
		}
	);
});

describe('deletionWindowPhrase', () => {
	it('names a window under an hour in minutes', () => {
		expect(deletionWindowPhrase(60 * 1000, translate)).toBe(
			'sessionDeletion.window.minutes {"count":1}'
		);
		expect(deletionWindowPhrase(5 * 60 * 1000, translate)).toBe(
			'sessionDeletion.window.minutes {"count":5}'
		);
	});

	it('names half a minute in seconds', () => {
		expect(deletionWindowPhrase(30 * 1000, translate)).toBe(
			'sessionDeletion.window.seconds {"count":30}'
		);
	});

	it('names 48 hours in hours and 14 days in days', () => {
		expect(deletionWindowPhrase(48 * 60 * 60 * 1000, translate)).toBe(
			'sessionDeletion.window.hours {"count":48}'
		);
		expect(deletionWindowPhrase(14 * 24 * 60 * 60 * 1000, translate)).toBe(
			'sessionDeletion.window.days {"count":14}'
		);
	});

	it('names a window with part of an hour in minutes, never longer than it is', () => {
		expect(deletionWindowPhrase(90 * 60 * 1000, translate)).toBe(
			'sessionDeletion.window.minutes {"count":90}'
		);
	});

	it.each([
		['PT90S', 1],
		['PT2M59S', 2],
		['PT1H30S', 60]
	])('never rounds %s up to a longer window', (stored, count) => {
		expect(
			deletionWindowPhrase(parseIsoDuration(stored) as number, translate)
		).toBe(`sessionDeletion.window.minutes {"count":${count}}`);
	});

	it('names a window that is not whole days in hours', () => {
		expect(deletionWindowPhrase(100 * 60 * 60 * 1000, translate)).toBe(
			'sessionDeletion.window.hours {"count":100}'
		);
	});
});

describe('date formats', () => {
	const iso = '2026-12-25T09:00:00Z';
	// The formatters use the reader's zone; the expected day must not depend
	// on the zone of the runner.
	const runnerZone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = 'Europe/Berlin';
	});
	afterAll(() => {
		if (runnerZone === undefined) delete process.env.TZ;
		else process.env.TZ = runnerZone;
	});

	it('formats the end of the window with date and time', () => {
		const text = formatDeletionDueAt(iso, 'de@informal', translate);
		expect(text).toMatch(/^sessionDeletion\.dueAt /);
		expect(text).toContain('"date":"25.12.2026"');
	});

	it('gives nothing for a missing or broken date', () => {
		expect(formatDeletionDueAt(null, 'de', translate)).toBeNull();
		expect(formatDeletionDueAt('soon', 'de', translate)).toBeNull();
		expect(formatDeletionDay(undefined, 'de')).toBeNull();
	});

	it('formats the short and the long day', () => {
		expect(formatDeletionDay(iso, 'de')).toBe('25.12.');
		expect(formatDeletionLongDay(iso, 'de')).toBe('25. Dezember 2026');
	});

	it('adds the window to now', () => {
		expect(dueAtFrom(Date.parse('2026-12-11T10:00:00Z'), 60 * 1000)).toBe(
			'2026-12-11T10:01:00.000Z'
		);
	});

	it('names the day far ahead and day and time under three days (#3120)', () => {
		const translate = (key: string, options?: Record<string, unknown>) =>
			`${key}:${Object.values(options ?? {}).join('|')}`;
		const iso = '2026-12-25T09:00:00Z';
		const threeDays = 3 * 24 * 60 * 60 * 1000;
		const end = Date.parse(iso);
		expect(
			formatDeletionMoment(iso, 'de', translate, end - threeDays)
		).toBe('25.12.');
		expect(
			formatDeletionMoment(iso, 'de', translate, end - threeDays + 1)
		).toBe('sessionDeletion.dueAt:25.12.|10:00');
		expect(formatDeletionMoment(null, 'de', translate, end)).toBeNull();
	});
});
