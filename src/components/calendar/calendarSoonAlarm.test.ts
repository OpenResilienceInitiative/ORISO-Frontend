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
 * Tones only (Frank, 9 Dec 2026), and quiet by default (Frank, 10 Dec 2026):
 * one tone a minute before, one 15 seconds before. Nothing else: "die
 * Leute sind ja nicht völlig blöd".
 */
describe('alarmCues (#2744)', () => {
	it('plays the notice once, one minute before', () => {
		expect(alarmCues(61, 59)).toEqual([{ kind: 'tone', tone: 'notice' }]);
	});

	it('plays the start tone once, 15 seconds before', () => {
		expect(alarmCues(16, 14)).toEqual([{ kind: 'tone', tone: 'start' }]);
	});

	it('stays quiet at the other minute marks', () => {
		expect(alarmCues(181, 179)).toEqual([]);
		expect(alarmCues(121, 119)).toEqual([]);
	});

	it('does not tick in the last minute', () => {
		expect(alarmCues(46, 44)).toEqual([]);
		expect(alarmCues(31, 29)).toEqual([]);
	});

	it('plays nothing more when it begins', () => {
		expect(alarmCues(1, -0.5)).toEqual([]);
	});

	it('stays quiet before the five minutes', () => {
		expect(alarmCues(400, 359)).toEqual([]);
	});

	it('plays only the later tone when one tick jumps over both marks', () => {
		// A throttled background tab can tick once a minute: no chord.
		expect(alarmCues(70, 10)).toEqual([{ kind: 'tone', tone: 'start' }]);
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

	it('confirms when armed, rings twice and disarms at the start', () => {
		const now = { value: before(150) };
		const { out, alarm, tick } = setup(now);
		alarm.arm('a', START);
		expect(alarm.isArmed('a')).toBe(true);
		expect(alarm.isArmed('b')).toBe(false);
		expect(out.tone).toHaveBeenLastCalledWith('tick');
		now.value = before(59);
		tick();
		expect(out.tone).toHaveBeenLastCalledWith('notice');
		now.value = before(14);
		tick();
		expect(out.tone).toHaveBeenLastCalledWith('start');
		now.value = before(0);
		tick();
		// Arm, one minute, 15 seconds: three tones in all.
		expect(out.tone).toHaveBeenCalledTimes(3);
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

	it('rings 15 seconds before when armed in the last minute', () => {
		const now = { value: before(30) };
		const { out, alarm, tick } = setup(now);
		alarm.arm('a', START);
		now.value = before(14);
		tick();
		now.value = before(0);
		tick();
		expect(vi.mocked(out.tone).mock.calls).toEqual([['tick'], ['start']]);
	});

	it('still rings once, at the start, when armed after the last mark', () => {
		const now = { value: before(10) };
		const { out, alarm, tick } = setup(now);
		alarm.arm('a', START);
		now.value = before(5);
		tick();
		expect(vi.mocked(out.tone).mock.calls).toEqual([['tick']]);
		now.value = before(0);
		tick();
		expect(vi.mocked(out.tone).mock.calls).toEqual([['tick'], ['start']]);
		expect(alarm.isArmed('a')).toBe(false);
	});

	it('does not arm a started appointment', () => {
		const now = { value: START };
		const { alarm } = setup(now);
		alarm.arm('a', START);
		expect(alarm.isArmed('a')).toBe(false);
	});
});
