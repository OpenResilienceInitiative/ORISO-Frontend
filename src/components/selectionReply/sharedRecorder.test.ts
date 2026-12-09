import { describe, expect, it, vi } from 'vite-plus/test';

import { shareRecorder } from './sharedRecorder';

const fakeRecorder = () => ({
	start: vi.fn(async () => {}),
	stop: vi.fn(async () => ({ src: 'blob:take', durationSec: 3 })),
	pause: vi.fn(),
	resume: vi.fn(),
	cancel: vi.fn()
});

describe('shareRecorder', () => {
	it('a second layer cannot start over a running take, nor cancel it', async () => {
		const recorder = fakeRecorder();
		const forLayer = shareRecorder(recorder);
		const main = forLayer('main');
		const thread = forLayer('thread');

		await main.start();
		await expect(thread.start()).rejects.toThrow();
		thread.cancel();
		thread.pause?.();

		expect(recorder.start).toHaveBeenCalledTimes(1);
		expect(recorder.cancel).not.toHaveBeenCalled();
		expect(recorder.pause).not.toHaveBeenCalled();
		await expect(main.stop()).resolves.toEqual({
			src: 'blob:take',
			durationSec: 3
		});
	});

	it('once the take is stopped or cancelled, the other layer may record', async () => {
		const recorder = fakeRecorder();
		const forLayer = shareRecorder(recorder);
		const main = forLayer('main');
		const thread = forLayer('thread');

		await main.start();
		await main.stop();
		await thread.start();
		thread.cancel();
		await main.start();

		expect(recorder.start).toHaveBeenCalledTimes(3);
		expect(recorder.cancel).toHaveBeenCalledTimes(1);
	});

	it('a late failure of an older start keeps the newer take owned', async () => {
		const recorder = fakeRecorder();
		let failOld!: (error: Error) => void;
		recorder.start.mockImplementationOnce(
			() => new Promise<void>((_, reject) => (failOld = reject))
		);
		const forLayer = shareRecorder(recorder);
		const panel = forLayer('panel');

		const old = panel.start();
		await panel.start();
		failOld(new Error('closed'));
		await expect(old).rejects.toThrow('closed');

		await expect(forLayer('main').start()).rejects.toThrow();
		forLayer('main').cancel();
		expect(recorder.cancel).not.toHaveBeenCalled();
	});

	it('a failed start frees the microphone', async () => {
		const recorder = fakeRecorder();
		recorder.start.mockRejectedValueOnce(new Error('denied'));
		const forLayer = shareRecorder(recorder);

		await expect(forLayer('main').start()).rejects.toThrow('denied');
		await expect(forLayer('thread').start()).resolves.toBeUndefined();
	});
});
