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

describe('alarmCues (#2744)', () => {
	it('beeps twice at a minute mark', () => {
		expect(alarmCues('beep', 181, 179)).toEqual([
			{ kind: 'beep', count: 2 }
		]);
		expect(alarmCues('beep', 179, 178)).toEqual([]);
	});

	it('speaks the minutes in voice mode', () => {
		expect(alarmCues('voice', 121, 119)).toEqual([
			{ kind: 'speak', minutes: 2 }
		]);
	});

	it('gets insistent in the last minute: three beeps every five seconds', () => {
		expect(alarmCues('beep', 46, 44)).toEqual([{ kind: 'beep', count: 3 }]);
		expect(alarmCues('beep', 44, 43)).toEqual([]);
	});

	it('marks the start once', () => {
		expect(alarmCues('beep', 1, -0.5)).toEqual([{ kind: 'start' }]);
	});

	it('stays quiet before the five minutes', () => {
		expect(alarmCues('beep', 400, 359)).toEqual([]);
	});
});

describe('createSoonAlarm (#2744)', () => {
	const setup = (now: { value: Date }) => {
		const out: AlarmOutput = {
			beep: vi.fn(),
			speak: vi.fn(),
			words: { minutes: (n) => `Noch ${n}`, start: 'Jetzt' },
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
		alarm.arm('a', START, 'beep');
		expect(alarm.modeFor('a')).toBe('beep');
		expect(alarm.modeFor('b')).toBeUndefined();
		expect(out.beep).toHaveBeenLastCalledWith(1);
		now.value = before(119);
		tick();
		expect(out.beep).toHaveBeenLastCalledWith(2);
		now.value = before(0);
		tick();
		expect(out.beep).toHaveBeenLastCalledWith(4);
		expect(alarm.modeFor('a')).toBeUndefined();
	});

	it('speaks in voice mode and can be switched off', () => {
		const now = { value: before(200) };
		const { out, alarm } = setup(now);
		const listener = vi.fn();
		alarm.subscribe(listener);
		alarm.arm('a', START, 'voice');
		expect(out.speak).toHaveBeenCalledWith('Noch 4');
		alarm.disarm();
		expect(alarm.modeFor('a')).toBeUndefined();
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it('does not arm a started appointment', () => {
		const now = { value: START };
		const { alarm } = setup(now);
		alarm.arm('a', START, 'beep');
		expect(alarm.modeFor('a')).toBeUndefined();
	});
});
