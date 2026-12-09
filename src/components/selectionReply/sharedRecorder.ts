import type { SelectionVoiceRecorder } from './SelectionReplyLayer';

/**
 * One microphone, several selection layers (client chat + side panel).
 * The recorder's `start` cancels whatever runs, so without a guard a take
 * started in the thread panel would silently kill a take running in the
 * client chat. Each layer gets its own handle; while one layer records,
 * another layer's start fails (its field shows the voice error) and its
 * cancel leaves the running take alone.
 */
export const shareRecorder = (recorder: SelectionVoiceRecorder) => {
	let owner: string | null = null;
	// Each start is one attempt; a late failure of an older attempt never
	// frees the microphone a newer take of the same layer holds.
	let attempt = 0;
	return (layer: string): SelectionVoiceRecorder => ({
		start: async () => {
			if (owner && owner !== layer) {
				throw new Error('Microphone in use by another reply');
			}
			const mine = ++attempt;
			owner = layer;
			try {
				return await recorder.start();
			} catch (error) {
				if (mine === attempt && owner === layer) {
					owner = null;
				}
				throw error;
			}
		},
		stop: async () => {
			if (owner && owner !== layer) {
				throw new Error('Not recording');
			}
			try {
				return await recorder.stop();
			} finally {
				if (owner === layer) {
					owner = null;
				}
			}
		},
		pause: () => {
			if (!owner || owner === layer) {
				recorder.pause?.();
			}
		},
		resume: () => {
			if (!owner || owner === layer) {
				recorder.resume?.();
			}
		},
		cancel: () => {
			if (owner && owner !== layer) {
				return;
			}
			owner = null;
			recorder.cancel();
		}
	});
};
