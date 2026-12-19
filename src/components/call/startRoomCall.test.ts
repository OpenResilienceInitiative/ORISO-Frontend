// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import i18n from 'i18next';
import de from '../../resources/i18n/de/common.json';
import { enterPracticeMode, exitPracticeMode } from '../../practice';
import { startRoomCall } from './startRoomCall';

const SIDE_ROOM = '!supervision-side:oriso.invalid';

/** jsdom's `location` is not writable; redefining the property is. */
const setProtocol = (protocol: string) => {
	Object.defineProperty(window, 'location', {
		configurable: true,
		writable: true,
		value: {
			protocol,
			href: `${protocol}//app.test.local/sessions`
		}
	});
};
const CLIENT_ROOM = '!client-session:oriso.invalid';

describe('startRoomCall', () => {
	const started: Array<[string, boolean, boolean | undefined]> = [];
	const notified: string[] = [];
	const getCallManager = () => ({
		startCall: async (
			roomId: string,
			isVideo: boolean,
			isGroup?: boolean
		) => {
			started.push([roomId, isVideo, isGroup]);
			return true;
		}
	});
	const notify = (message: string) => {
		notified.push(message);
	};

	beforeEach(() => {
		started.length = 0;
		notified.length = 0;
		// jsdom serves the suite from http://localhost; the trigger refuses to
		// run outside HTTPS (mobile Safari needs it for getUserMedia).
		setProtocol('https:');
		vi.stubGlobal('navigator', {
			mediaDevices: {
				getUserMedia: vi.fn(async () => ({ getTracks: () => [] }))
			}
		});
	});

	afterEach(() => {
		exitPracticeMode();
		vi.unstubAllGlobals();
	});

	// #2861: the room key is shared while the device permission is asked, not
	// after the call room exists.
	it('starts sharing the room key before it asks for the camera', async () => {
		const order: string[] = [];
		vi.stubGlobal('navigator', {
			mediaDevices: {
				getUserMedia: vi.fn(async () => {
					order.push('getUserMedia');
					return { getTracks: () => [] };
				})
			}
		});

		await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: true,
			isGroup: false,
			notify,
			getCallManager,
			prepareEncryption: (roomId) => order.push(`prepare:${roomId}`)
		});

		expect(order).toEqual([`prepare:${CLIENT_ROOM}`, 'getUserMedia']);
		expect(started).toEqual([[CLIENT_ROOM, true, false]]);
	});

	it('prepares nothing while practising', async () => {
		enterPracticeMode({ tourId: 'consultant-walkthrough' });
		const prepareEncryption = vi.fn();

		await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: true,
			notify,
			getCallManager,
			prepareEncryption
		});

		expect(prepareEncryption).not.toHaveBeenCalled();
	});

	it('starts nothing, asks for no device and says nothing while practising', async () => {
		enterPracticeMode({ tourId: 'consultant-walkthrough' });

		await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: true,
			isGroup: false,
			notify,
			getCallManager
		});

		expect(started).toEqual([]);
		expect(notified).toEqual([]);
		expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
	});

	/** The supervision call must target the side room's own Matrix room id. */
	it('places the call against the room it was handed, not the session room', async () => {
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: true,
			isGroup: false,
			notify,
			getCallManager
		});
		expect(started).toEqual([[SIDE_ROOM, true, false]]);
		expect(started[0][0]).not.toBe(CLIENT_ROOM);
	});

	/** #2170: the call is named at creation, by whoever starts it. */
	it('hands the name of the call to the CallManager', async () => {
		const startCall = vi.fn();
		await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: true,
			isGroup: false,
			roomName: 'Flyer Schule',
			notify,
			getCallManager: () => ({ startCall })
		});
		expect(startCall).toHaveBeenCalledWith(CLIENT_ROOM, true, false, {
			roomName: 'Flyer Schule',
			notify
		});
	});

	it('leaves the name to the CallManager when none is given', async () => {
		const startCall = vi.fn();
		await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: true,
			isGroup: false,
			notify,
			getCallManager: () => ({ startCall })
		});
		expect(startCall.mock.calls[0][3].roomName).toBeUndefined();
	});

	/** Dev, 4 Dec 2026: a knock was let in although no call started. */
	it('answers whether the call really started, not only that it was asked for', async () => {
		const options = { roomId: CLIENT_ROOM, isVideo: true, notify };
		await expect(
			startRoomCall({ ...options, getCallManager })
		).resolves.toBe(true);
		const startCall = vi.fn(async () => false);
		await expect(
			startRoomCall({ ...options, getCallManager: () => ({ startCall }) })
		).resolves.toBe(false);
		// The CallManager says why, through the same `notify`.
		expect(startCall.mock.calls[0][3]).toMatchObject({ notify });
	});

	it('carries the audio/video choice through', async () => {
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: false,
			isGroup: false,
			notify,
			getCallManager
		});
		expect(started).toEqual([[SIDE_ROOM, false, false]]);
	});

	it('forwards the group flag rather than letting the CallManager guess', async () => {
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: false,
			isGroup: true,
			notify,
			getCallManager
		});
		expect(started[0][2]).toBe(true);
	});

	it('asks for the media the call needs, and releases it again', async () => {
		const stopAudio = vi.fn();
		const stopVideo = vi.fn();
		vi.stubGlobal('navigator', {
			mediaDevices: {
				getUserMedia: vi.fn(async () => ({
					getTracks: () => [{ stop: stopAudio }, { stop: stopVideo }]
				}))
			}
		});
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: true,
			notify,
			getCallManager
		});
		expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
			video: true,
			audio: true
		});
		expect(stopAudio).toHaveBeenCalledOnce();
		expect(stopVideo).toHaveBeenCalledOnce();
	});

	it('leaves the camera alone when told to, and the call stays a video call', async () => {
		await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: true,
			requestCamera: false,
			notify,
			getCallManager
		});

		expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
			video: false,
			audio: true
		});
		expect(started).toEqual([[CLIENT_ROOM, true, undefined]]);
	});

	it('asks for the camera of a video call when no preview choice is passed', async () => {
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: true,
			notify,
			getCallManager
		});
		expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
			video: true,
			audio: true
		});
	});

	it('never asks for a camera in a phone call', async () => {
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: false,
			requestCamera: true,
			notify,
			getCallManager
		});
		expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
			video: false,
			audio: true
		});
	});

	it('says so and starts nothing when the room is unknown', async () => {
		await startRoomCall({
			roomId: null,
			isVideo: true,
			notify,
			getCallManager
		});
		expect(started).toEqual([]);
		expect(notified).toHaveLength(1);
	});

	it('uses the current language and starts nothing when the permission is refused', async () => {
		await i18n.init({
			lng: 'de',
			resources: {
				de: { translation: { calls: { error: de.calls.error } } }
			}
		});
		vi.stubGlobal('navigator', {
			mediaDevices: {
				getUserMedia: vi.fn(async () => {
					const error = new Error('denied');
					error.name = 'NotAllowedError';
					throw error;
				})
			}
		});
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: true,
			notify,
			getCallManager
		});
		expect(started).toEqual([]);
		expect(notified[0]).toContain(de.calls.error.grantPermissions);
	});

	it('offers the https redirect instead of failing silently on http', async () => {
		setProtocol('http:');
		const confirm = vi.fn(() => false);
		await startRoomCall({
			roomId: SIDE_ROOM,
			isVideo: true,
			notify,
			confirm,
			getCallManager
		});
		expect(confirm).toHaveBeenCalled();
		expect(started).toEqual([]);
	});
	// The room can stop taking calls while the permission prompt is open (a
	// live chat that ended meanwhile): the caller is asked again after it.
	it('starts nothing when the room no longer takes calls once the permission is granted', async () => {
		let allowed = true;
		vi.stubGlobal('navigator', {
			mediaDevices: {
				getUserMedia: vi.fn(async () => {
					allowed = false;
					return { getTracks: () => [] };
				})
			}
		});
		const result = await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: true,
			notify,
			getCallManager,
			prepareEncryption: () => undefined,
			isStillAllowed: () => allowed
		});
		expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled();
		expect(result).toBe(false);
		expect(started).toEqual([]);
		expect(notified).toEqual([]);
	});

	it('starts the call when the room still takes calls after the permission', async () => {
		const result = await startRoomCall({
			roomId: CLIENT_ROOM,
			isVideo: false,
			notify,
			getCallManager,
			prepareEncryption: () => undefined,
			isStillAllowed: () => true
		});
		expect(result).toBe(true);
		expect(started).toEqual([[CLIENT_ROOM, false, undefined]]);
	});
});
