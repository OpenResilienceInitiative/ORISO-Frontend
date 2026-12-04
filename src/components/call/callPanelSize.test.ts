import { describe, expect, it } from 'vite-plus/test';
import { callShowsPicture } from './callPanelSize';

const audioOn = { audio_enabled: true, video_enabled: false };
const cameraOn = { audio_enabled: true, video_enabled: true };

describe('callShowsPicture (#2793)', () => {
	it('an audio call shows no picture', () => {
		expect(
			callShowsPicture({ isVideo: false, devices: null, media: null })
		).toBe(false);
		expect(
			callShowsPicture({ isVideo: false, devices: audioOn, media: null })
		).toBe(false);
	});

	it('an audio call shows one once this person turns a camera on', () => {
		expect(
			callShowsPicture({ isVideo: false, devices: cameraOn, media: null })
		).toBe(true);
	});

	it('a video call counts as a picture until the call says otherwise', () => {
		expect(
			callShowsPicture({ isVideo: true, devices: null, media: null })
		).toBe(true);
		expect(
			callShowsPicture({
				isVideo: true,
				devices: audioOn,
				media: { video: false }
			})
		).toBe(false);
	});

	it("the call's report of someone else's camera or screen counts", () => {
		expect(
			callShowsPicture({
				isVideo: false,
				devices: audioOn,
				media: { video: true }
			})
		).toBe(true);
	});
});
