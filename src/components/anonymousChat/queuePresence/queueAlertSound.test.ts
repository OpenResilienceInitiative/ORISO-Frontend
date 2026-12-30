// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const tones = vi.hoisted(() => ({
	playOrisoTone: vi.fn(() => true),
	unlockOrisoTones: vi.fn(),
	stopOrisoTones: vi.fn(),
	resetOrisoTonesForTests: vi.fn()
}));
vi.mock('../../../utils/sound/orisoTones', () => tones);

const {
	isQueueSoundMuted,
	playQueueTone,
	resetQueueAudioForTests,
	setQueueSoundMuted
} = await import('./queueAlertSound');

afterEach(() => {
	resetQueueAudioForTests();
	vi.clearAllMocks();
});

describe('the waiting page tones', () => {
	it('play the shared ORISO tone for the event', () => {
		playQueueTone('question');

		expect(tones.playOrisoTone).toHaveBeenCalledWith('question', {
			muted: false
		});
	});

	it('stay quiet while the guest switched sound off', () => {
		setQueueSoundMuted(true);

		playQueueTone('urgent');

		expect(tones.playOrisoTone).toHaveBeenCalledWith('urgent', {
			muted: true
		});
	});

	it('still ring "ready" when muted: the one alert a guest must hear', () => {
		setQueueSoundMuted(true);

		playQueueTone('ready', { evenWhenMuted: true });

		expect(tones.playOrisoTone).toHaveBeenCalledWith('ready', {
			muted: false
		});
	});

	it('end a reminder still sounding before "ready", so the two never blend', () => {
		playQueueTone('urgent');
		expect(tones.stopOrisoTones).not.toHaveBeenCalled();

		playQueueTone('ready', { evenWhenMuted: true });

		expect(tones.stopOrisoTones).toHaveBeenCalledTimes(1);
		expect(tones.stopOrisoTones.mock.invocationCallOrder[0]).toBeLessThan(
			tones.playOrisoTone.mock.invocationCallOrder[1]
		);
	});

	// With the tone engine mocked this only shows every event is handed to
	// it; queueAlertSound.noSpeech.test.ts checks the real engine stays silent.
	it('hand every event to the tone engine, never to speech', () => {
		const speak = vi.fn();
		vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn() });
		try {
			for (const tone of [
				'question',
				'notice',
				'urgent',
				'ready'
			] as const)
				playQueueTone(tone);

			expect(tones.playOrisoTone).toHaveBeenCalledTimes(4);
			expect(speak).not.toHaveBeenCalled();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('remember the guest’s choice on this device', () => {
		setQueueSoundMuted(true);
		expect(isQueueSoundMuted()).toBe(true);
		setQueueSoundMuted(false);
		expect(isQueueSoundMuted()).toBe(false);
	});

	it('end a tone that is still sounding when the guest switches sound off', () => {
		setQueueSoundMuted(true);

		expect(tones.stopOrisoTones).toHaveBeenCalled();
	});
});
