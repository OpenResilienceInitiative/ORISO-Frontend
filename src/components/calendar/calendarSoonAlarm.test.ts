import { describe, expect, it, vi } from 'vite-plus/test';
import {
	alarmCues,
	countdownMinutes,
	createSoonAlarm,
	type AlarmOutput
} from './calendarSoonAlarm';

const START = new Date(2026, 11, 3, 10, 0);
const before = (seconds: number) => new Date(START.getTime() - seconds * 1000);

describe('countdownMinutes (#2744)', () => {
	it('counts only the last five minutes, rounded up', () => {
		expect(countdownMinutes(START, before(6 * 60))).toBeUndefined();
		expect(countdownMinutes(START, before(5 * 60))).toBe(5);
		expect(countdownMinutes(START, before(4 * 60 + 1))).toBe(5);
		expect(countdownMinutes(START, before(61))).toBe(2);
		expect(countdownMinutes(START, before(1))).toBe(1);
		expect(countdownMinutes(START, START)).toBeUndefined();
	});
});

/*
 * Tones only (Frank, 9 Dec 2026): no spoken countdown; soft ORISO tones
 * instead of the square-wave beeps.
 */
describe('alarmCues (#2744)', () => {
	it('plays the notice at each minute mark from five to two', () => {
		expect(alarmCues(181, 179)).toEqual([{ kind: 'tone', tone: 'notice' }]);
		expect(alarmCues(179, 178)).toEqual([]);
	});

	it('marks the last minute as urgent, once', () => {
		expect(alarmCues(61, 59)).toEqual([{ kind: 'tone', tone: 'urgent' }]);
	});

	it('ticks every five seconds in the last minute', () => {
		expect(alarmCues(46, 44)).toEqual([{ kind: 'tone', tone: 'tick' }]);
		expect(alarmCues(44, 43)).toEqual([]);
	});

	it('marks the start once', () => {
		expect(alarmCues(1, -0.5)).toEqual([{ kind: 'tone', tone: 'start' }]);
	});

	it('stays quiet before the five minutes', () => {
		expect(alarmCues(400, 359)).toEqual([]);
	});
});

describe('createSoonAlarm (#2744)', () => {
	const setup = (now: { value: Date }) => {
		const out: AlarmOutput = {
			tone: vi.fn(),
			now: () => now.value
		};
		let tick: () => void = () => undefined;
		const timers = {
			setInterval: vi.fn((fn: () => void) => {
				tick = fn;
				return 1;
			}),
			clearInterval: vi.fn()
		} as unknown as Pick<Window, 'setInterval' | 'clearInterval'>;
		const alarm = createSoonAlarm(() => out, timers);
		return { out, alarm, tick: () => tick() };
	};

	it('confirms when armed, rings at the marks and disarms at the start', () => {
		const now = { value: before(150) };
		const { out, alarm, tick } = setup(now);
		alarm.arm('a', START);
		expect(alarm.isArmed('a')).toBe(true);
		expect(alarm.isArmed('b')).toBe(false);
		expect(out.tone).toHaveBeenLastCalledWith('tick');
		now.value = before(119);
		tick();
		expect(out.tone).toHaveBeenLastCalledWith('notice');
		now.value = before(0);
		tick();
		expect(out.tone).toHaveBeenLastCalledWith('start');
		expect(alarm.isArmed('a')).toBe(false);
	});

	it('can be switched off', () => {
		const now = { value: before(200) };
		const { alarm } = setup(now);
		const listener = vi.fn();
		alarm.subscribe(listener);
		alarm.arm('a', START);
		alarm.disarm();
		expect(alarm.isArmed('a')).toBe(false);
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it('does not arm a started appointment', () => {
		const now = { value: START };
		const { alarm } = setup(now);
		alarm.arm('a', START);
		expect(alarm.isArmed('a')).toBe(false);
	});
});
