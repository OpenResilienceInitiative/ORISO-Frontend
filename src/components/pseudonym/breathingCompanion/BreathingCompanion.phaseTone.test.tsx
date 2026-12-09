// @vitest-environment oriso-jsdom
/**
 * Tones only (Frank, 9 Dec 2026): the breathing phases are no longer spoken.
 * "Atemphasen mit Ton" plays one soft tone per phase change through the
 * player the host hands in (ORISO: the shared `orisoTones`); nothing goes
 * to the browser's speech synthesis.
 */
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

import BreathingCompanion, {
	type BreathingPhaseTones
} from './BreathingCompanion';

/** The host's tone player, recorded (ORISO hands in `orisoTones`). */
const player = () => {
	const heard: number[] = [];
	const calls: string[] = [];
	const tones: BreathingPhaseTones = {
		available: () => true,
		unlock: () => calls.push('unlock'),
		play: (phase) => {
			calls.push('play');
			heard.push(phase);
		},
		stop: () => calls.push('stop')
	};
	return { tones, heard, calls };
};

class FakeUtterance {
	lang = '';
	voice: SpeechSynthesisVoice | null = null;
	rate = 1;
	pitch = 1;
	volume = 1;
	onend: (() => void) | null = null;
	onerror: ((e: { error: string }) => void) | null = null;
	constructor(public text: string) {}
}

const speak = vi.fn();

beforeEach(() => {
	speak.mockReset();
	vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
	// The breathing animation is not under test: keep its frame loop idle.
	vi.stubGlobal('requestAnimationFrame', () => 1);
	vi.stubGlobal('cancelAnimationFrame', () => {});
	// jsdom lays nothing out; the scene draws its wave from its measured
	// size, so give it a real one.
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
		x: 0,
		y: 0,
		top: 0,
		left: 0,
		right: 480,
		bottom: 520,
		width: 480,
		height: 520,
		toJSON: () => ({})
	} as DOMRect);
	// The wind sound is not under test either: its audio context never
	// finishes resuming, so the sound stays "preparing" and is never rendered.
	vi.stubGlobal(
		'AudioContext',
		class {
			currentTime = 0;
			state = 'suspended';
			destination = {};
			createGain() {
				return {
					gain: { setTargetAtTime() {}, cancelScheduledValues() {} },
					connect() {},
					disconnect() {}
				};
			}
			resume() {
				return new Promise(() => {});
			}
			close() {
				return Promise.resolve();
			}
		}
	);
	vi.stubGlobal('speechSynthesis', {
		getVoices: () => [],
		speak,
		cancel: vi.fn(),
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	});
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const startWithPhaseTones = (tones?: BreathingPhaseTones) => {
	const view = render(
		<div lang="de-DE">
			<BreathingCompanion
				onClose={() => {}}
				reducedMotion
				phaseTones={tones}
			/>
		</div>
	);
	fireEvent.click(screen.getByRole('button', { name: 'Klang und Töne' }));
	const toggle = screen.getByRole('checkbox', { name: 'Atemphasen mit Ton' });
	if (!toggle.hasAttribute('disabled')) fireEvent.click(toggle);
	fireEvent.click(screen.getByRole('button', { name: /Beginnen/ }));
	return view;
};

describe('BreathingCompanion phase tones', () => {
	it('marks the first breath in with the "in" tone, unlocked by the click', () => {
		const { tones, heard, calls } = player();
		startWithPhaseTones(tones);
		expect(heard[0]).toBe(0);
		// Browsers only allow sound that a click unlocked first.
		expect(calls.indexOf('unlock')).toBeLessThan(calls.indexOf('play'));
	});

	it('plays the "in" tone once, not again when the phase starts', () => {
		const { tones, heard } = player();
		startWithPhaseTones(tones);
		expect(heard).toEqual([0]);
	});

	it('never speaks a phase aloud', () => {
		const { tones } = player();
		startWithPhaseTones(tones);
		expect(speak).not.toHaveBeenCalled();
	});

	it('ends a sounding tone when the companion closes', () => {
		const { tones, calls } = player();
		const view = startWithPhaseTones(tones);
		view.unmount();
		expect(calls).toContain('stop');
	});

	it('offers no phase tones when the host hands in no player', () => {
		startWithPhaseTones(undefined);
		expect(
			screen
				.getByRole('checkbox', { name: 'Atemphasen mit Ton' })
				.hasAttribute('disabled')
		).toBe(true);
	});

	it('plays no phase tone unless it was switched on', () => {
		const { tones, heard } = player();
		render(
			<div lang="de-DE">
				<BreathingCompanion
					onClose={() => {}}
					reducedMotion
					phaseTones={tones}
				/>
			</div>
		);
		fireEvent.click(screen.getByRole('button', { name: /Beginnen/ }));
		expect(heard).toEqual([]);
	});
});
