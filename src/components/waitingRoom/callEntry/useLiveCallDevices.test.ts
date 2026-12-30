// @vitest-environment oriso-jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { LiveCallControls, useLiveCallDevices } from './useLiveCallDevices';

/**
 * The live device check of the call entry (#1386, PR #1743 review): a
 * missing webcam must not block a working microphone, the switches and the
 * picker must reach the real tracks, "Erneut prüfen" must ask again, and an
 * unmount mid-way must leave nothing running.
 */

type FakeTrack = {
	kind: string;
	enabled: boolean;
	stop: () => void;
	addEventListener: (type: string, listener: () => void) => void;
	/** Fires what the browser fires when the device is unplugged. */
	end: () => void;
};

const track = (kind: string): FakeTrack => {
	const listeners: (() => void)[] = [];
	return {
		kind,
		enabled: true,
		stop: vi.fn(),
		addEventListener: (type, listener) => {
			if (type === 'ended') listeners.push(listener);
		},
		end: () => listeners.forEach((listener) => listener())
	};
};

const fakeStream = (kinds: string[]) => {
	const tracks = kinds.map(track);
	return {
		tracks,
		getTracks: () => tracks,
		getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
		getVideoTracks: () => tracks.filter((t) => t.kind === 'video')
	} as unknown as MediaStream & { tracks: FakeTrack[] };
};

const domError = (name: string) => Object.assign(new Error(name), { name });

const devicesFor = (
	getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>,
	enumerateDevices: () => Promise<MediaDeviceInfo[]> = () =>
		Promise.resolve([])
) =>
	({
		getUserMedia: vi.fn(getUserMedia),
		enumerateDevices: vi.fn(enumerateDevices)
	}) as unknown as MediaDevices & {
		getUserMedia: ReturnType<typeof vi.fn>;
		enumerateDevices: ReturnType<typeof vi.fn>;
	};

const on: LiveCallControls = { micOn: true, cameraOn: true, selection: {} };

const audioContexts: unknown[] = [];

beforeEach(() => {
	audioContexts.length = 0;
	vi.stubGlobal(
		'AudioContext',
		class {
			constructor() {
				audioContexts.push(this);
			}
			createAnalyser() {
				return {
					fftSize: 0,
					getByteTimeDomainData: () => undefined
				};
			}
			createMediaStreamSource() {
				return { connect: () => undefined };
			}
			close() {
				return Promise.resolve();
			}
		}
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('useLiveCallDevices', () => {
	it('continues with the camera off when there is no webcam but a microphone', async () => {
		const audioOnly = fakeStream(['audio']);
		const media = devicesFor((constraints) =>
			constraints.video
				? Promise.reject(domError('NotFoundError'))
				: Promise.resolve(audioOnly)
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() => expect(result.current.stream).toBe(audioOnly));
		expect(result.current.blocker).toBeUndefined();
		expect(result.current.cameraMissing).toBe(true);
		expect(media.getUserMedia).toHaveBeenLastCalledWith({
			audio: true,
			video: false
		});
	});

	it('says whether a camera is there only once the browser has answered', async () => {
		let answer: (stream: MediaStream) => void = () => undefined;
		const audioOnly = fakeStream(['audio']);
		const media = devicesFor((constraints) =>
			constraints.video
				? Promise.reject(domError('NotFoundError'))
				: new Promise<MediaStream>((resolve) => {
						answer = resolve;
					})
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		// Asked for the camera, then for the microphone alone: no answer yet.
		await waitFor(() =>
			expect(media.getUserMedia).toHaveBeenCalledTimes(2)
		);
		expect(result.current.settled).toBe(false);
		act(() => answer(audioOnly));
		await waitFor(() => expect(result.current.settled).toBe(true));
		expect(result.current.cameraMissing).toBe(true);
	});

	it('is settled when the check cannot run at all', async () => {
		const media = devicesFor(() =>
			Promise.reject(domError('NotAllowedError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() => expect(result.current.blocker).toBeDefined());
		expect(result.current.settled).toBe(true);
	});

	it('goes on with the microphone when only the camera is denied', async () => {
		const audioOnly = fakeStream(['audio']);
		const media = devicesFor((constraints) =>
			constraints.video
				? Promise.reject(domError('NotAllowedError'))
				: Promise.resolve(audioOnly)
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() => expect(result.current.stream).toBe(audioOnly));
		expect(result.current.blocker).toBeUndefined();
		expect(result.current.cameraMissing).toBe(true);
		// Not a silent mic-only check: the dialog can say the camera is blocked.
		expect(result.current.cameraBlocker).toBe('permissionDenied');
	});

	it('says the camera is busy or missing, and nothing once it works', async () => {
		const audioOnly = fakeStream(['audio']);
		const withCamera = fakeStream(['audio', 'video']);
		let cameraError: string | null = 'NotReadableError';
		const media = devicesFor((constraints) =>
			constraints.video && cameraError
				? Promise.reject(domError(cameraError))
				: Promise.resolve(constraints.video ? withCamera : audioOnly)
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() =>
			expect(result.current.cameraBlocker).toBe('deviceBusy')
		);
		cameraError = 'NotFoundError';
		act(() => result.current.retry());
		await waitFor(() =>
			expect(result.current.cameraBlocker).toBe('noDevice')
		);
		cameraError = null;
		act(() => result.current.retry());
		await waitFor(() => expect(result.current.stream).toBe(withCamera));
		expect(result.current.cameraBlocker).toBeUndefined();
		expect(result.current.cameraMissing).toBe(false);
	});

	it('asks once more when the camera was still held a moment ago', async () => {
		// Dev, Frank 2026-12-05: the preview stayed dark until the camera was
		// switched off and on. A camera just released answers "busy" first.
		const full = fakeStream(['audio', 'video']);
		let cameraAsks = 0;
		const media = devicesFor((constraints) => {
			if (!constraints.video)
				return Promise.resolve(fakeStream(['audio']));
			cameraAsks += 1;
			return cameraAsks === 1
				? Promise.reject(domError('NotReadableError'))
				: Promise.resolve(full);
		});
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() => expect(result.current.stream).toBe(full), {
			timeout: 2000
		});
		expect(cameraAsks).toBe(2);
		expect(result.current.cameraMissing).toBe(false);
		expect(result.current.cameraBlocker).toBeUndefined();
	});

	it('asks for nothing more when the page closes during the busy-camera pause (#2842 review)', async () => {
		vi.useFakeTimers();
		try {
			const media = devicesFor((constraints) =>
				constraints.video
					? Promise.reject(domError('NotReadableError'))
					: Promise.resolve(fakeStream(['audio']))
			);
			const { unmount } = renderHook(() =>
				useLiveCallDevices('video', on, media)
			);
			await act(async () => {
				await Promise.resolve();
			});
			expect(media.getUserMedia).toHaveBeenCalledTimes(1);
			unmount();
			await act(async () => {
				await vi.advanceTimersByTimeAsync(2000);
			});
			// Neither the camera retry nor the microphone-only fallback.
			expect(media.getUserMedia).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('blocks as denied when the microphone is denied too', async () => {
		const media = devicesFor(() =>
			Promise.reject(domError('NotAllowedError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() =>
			expect(result.current.blocker).toBe('permissionDenied')
		);
		expect(media.getUserMedia).toHaveBeenCalledTimes(2);
	});

	it('blocks with "no device" only when there is no microphone either', async () => {
		const media = devicesFor(() =>
			Promise.reject(domError('NotFoundError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() => expect(result.current.blocker).toBe('noDevice'));
	});

	it('reports a denied permission as such', async () => {
		const media = devicesFor(() =>
			Promise.reject(domError('NotAllowedError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('audio', on, media)
		);
		await waitFor(() =>
			expect(result.current.blocker).toBe('permissionDenied')
		);
		expect(media.getUserMedia).toHaveBeenCalledTimes(1);
	});

	it('says the microphone is busy when another program holds it', async () => {
		const media = devicesFor(() =>
			Promise.reject(domError('NotReadableError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('audio', on, media)
		);
		await waitFor(() => expect(result.current.blocker).toBe('deviceBusy'));
	});

	it('asks again when the microphone in use is unplugged', async () => {
		const first = fakeStream(['audio']);
		const second = fakeStream(['audio']);
		const streams = [first, second];
		const media = devicesFor(() => Promise.resolve(streams.shift()!));
		const { result } = renderHook(() =>
			useLiveCallDevices('audio', on, media)
		);
		await waitFor(() => expect(result.current.stream).toBe(first));
		act(() => first.tracks[0].end());
		await waitFor(() => expect(result.current.stream).toBe(second));
		expect(media.getUserMedia).toHaveBeenCalledTimes(2);
	});

	it('shows the camera as unavailable when the webcam is unplugged', async () => {
		const stream = fakeStream(['audio', 'video']);
		const media = devicesFor(() => Promise.resolve(stream));
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() => expect(result.current.stream).toBe(stream));
		expect(result.current.cameraMissing).toBe(false);
		act(() => stream.tracks[1].end());
		expect(result.current.cameraMissing).toBe(true);
		// The microphone keeps running: no new request, same stream.
		expect(result.current.stream).toBe(stream);
		expect(media.getUserMedia).toHaveBeenCalledTimes(1);
	});

	it('takes the camera once the person allows it in the browser, without a reload', async () => {
		/*
		 * Dev, 21 Nov (Frank): the camera was blocked for the site, so the
		 * check ran with the microphone only: the preview stayed on the
		 * animal while the meter moved. Allowing the camera in Chrome did
		 * nothing: no event a webcam replug would send, and no switch left to
		 * press. The permission's own change event has to ask again.
		 */
		const audioOnly = fakeStream(['audio']);
		const withCamera = fakeStream(['audio', 'video']);
		let cameraAllowed = false;
		const media = devicesFor((constraints) =>
			constraints.video && !cameraAllowed
				? Promise.reject(domError('NotAllowedError'))
				: Promise.resolve(constraints.video ? withCamera : audioOnly)
		);
		const changeListeners: (() => void)[] = [];
		const cameraPermission = {
			state: 'denied' as PermissionState,
			addEventListener: (_: string, listener: () => void) =>
				changeListeners.push(listener),
			removeEventListener: vi.fn()
		};
		const permissions = {
			query: vi.fn(() => Promise.resolve(cameraPermission))
		} as unknown as Permissions;
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media, permissions)
		);
		await waitFor(() => expect(result.current.cameraMissing).toBe(true));
		expect(result.current.stream).toBe(audioOnly);
		await waitFor(() =>
			expect(permissions.query).toHaveBeenCalledWith({ name: 'camera' })
		);

		cameraAllowed = true;
		cameraPermission.state = 'granted';
		await act(async () =>
			changeListeners.forEach((listener) => listener())
		);

		await waitFor(() => expect(result.current.stream).toBe(withCamera));
		expect(result.current.cameraMissing).toBe(false);
	});

	it('keeps working where the browser cannot report the camera permission', async () => {
		const audioOnly = fakeStream(['audio']);
		const media = devicesFor((constraints) =>
			constraints.video
				? Promise.reject(domError('NotAllowedError'))
				: Promise.resolve(audioOnly)
		);
		const permissions = {
			query: vi.fn(() => Promise.reject(new TypeError('camera')))
		} as unknown as Permissions;
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media, permissions)
		);
		await waitFor(() => expect(result.current.cameraMissing).toBe(true));
		expect(result.current.stream).toBe(audioOnly);
		expect(result.current.blocker).toBeUndefined();
	});

	it('takes the camera back when a webcam is plugged in again', async () => {
		const audioOnly = fakeStream(['audio']);
		const withCamera = fakeStream(['audio', 'video']);
		let cameraThere = false;
		const listeners: (() => void)[] = [];
		const media = Object.assign(
			devicesFor(
				(constraints) =>
					constraints.video && !cameraThere
						? Promise.reject(domError('NotFoundError'))
						: Promise.resolve(
								constraints.video ? withCamera : audioOnly
							),
				() =>
					Promise.resolve(
						(cameraThere
							? [
									{
										kind: 'videoinput',
										deviceId: 'cam',
										label: ''
									}
								]
							: []) as MediaDeviceInfo[]
					)
			),
			{
				addEventListener: (_: string, listener: () => void) =>
					listeners.push(listener),
				removeEventListener: vi.fn()
			}
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('video', on, media)
		);
		await waitFor(() => expect(result.current.cameraMissing).toBe(true));
		cameraThere = true;
		await act(async () => listeners.forEach((listener) => listener()));
		await waitFor(() => expect(result.current.stream).toBe(withCamera));
		expect(result.current.cameraMissing).toBe(false);
	});

	it('asks again on retry and clears the blocker once it works', async () => {
		const stream = fakeStream(['audio']);
		let allow = false;
		const media = devicesFor(() =>
			allow
				? Promise.resolve(stream)
				: Promise.reject(domError('NotAllowedError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('audio', on, media)
		);
		await waitFor(() =>
			expect(result.current.blocker).toBe('permissionDenied')
		);
		allow = true;
		act(() => result.current.retry());
		await waitFor(() => expect(result.current.stream).toBe(stream));
		expect(result.current.blocker).toBeUndefined();
		expect(media.getUserMedia).toHaveBeenCalledTimes(2);
	});

	it('switches the live tracks with the mic and camera toggles', async () => {
		const stream = fakeStream(['audio', 'video']);
		const media = devicesFor(() => Promise.resolve(stream));
		const { result, rerender } = renderHook(
			(controls: LiveCallControls) =>
				useLiveCallDevices('video', controls, media),
			{ initialProps: on }
		);
		await waitFor(() => expect(result.current.stream).toBe(stream));
		rerender({ ...on, micOn: false, cameraOn: false });
		expect(stream.tracks.map((t) => t.enabled)).toEqual([false, false]);
		rerender(on);
		expect(stream.tracks.map((t) => t.enabled)).toEqual([true, true]);
	});

	it('re-acquires the chosen device and stops the old tracks', async () => {
		const first = fakeStream(['audio']);
		const second = fakeStream(['audio']);
		const media = devicesFor((constraints) =>
			Promise.resolve(constraints.audio === true ? first : second)
		);
		const { result, rerender } = renderHook(
			(controls: LiveCallControls) =>
				useLiveCallDevices('audio', controls, media),
			{ initialProps: on }
		);
		await waitFor(() => expect(result.current.stream).toBe(first));
		rerender({ ...on, selection: { microphone: 'mic-2' } });
		await waitFor(() => expect(result.current.stream).toBe(second));
		expect(media.getUserMedia).toHaveBeenLastCalledWith({
			audio: { deviceId: { exact: 'mic-2' } },
			video: false
		});
		expect(first.tracks[0].stop).toHaveBeenCalled();
		expect(second.tracks[0].stop).not.toHaveBeenCalled();
	});

	it('falls back to any microphone when the chosen one is unplugged', async () => {
		const stream = fakeStream(['audio']);
		const media = devicesFor((constraints) =>
			constraints.audio === true
				? Promise.resolve(stream)
				: Promise.reject(domError('NotFoundError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices(
				'audio',
				{ ...on, selection: { microphone: 'gone' } },
				media
			)
		);
		await waitFor(() => expect(result.current.stream).toBe(stream));
		expect(result.current.blocker).toBeUndefined();
	});

	it('falls back to any camera when the chosen one is unplugged', async () => {
		const stream = fakeStream(['audio', 'video']);
		const media = devicesFor((constraints) =>
			constraints.video === true
				? Promise.resolve(stream)
				: Promise.reject(domError('NotFoundError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices(
				'video',
				{ ...on, selection: { camera: 'gone' } },
				media
			)
		);
		await waitFor(() => expect(result.current.stream).toBe(stream));
		expect(result.current.cameraMissing).toBe(false);
	});

	it('runs the check with empty pickers when the device list fails', async () => {
		const stream = fakeStream(['audio']);
		const media = devicesFor(
			() => Promise.resolve(stream),
			() => Promise.reject(domError('InvalidStateError'))
		);
		const { result } = renderHook(() =>
			useLiveCallDevices('audio', on, media)
		);
		await waitFor(() => expect(result.current.stream).toBe(stream));
		expect(result.current.devices.microphone).toEqual([]);
		expect(result.current.blocker).toBeUndefined();
	});

	it('drops the stream at once while another camera is acquired', async () => {
		const first = fakeStream(['audio', 'video']);
		const second = fakeStream(['audio', 'video']);
		let deliver: (stream: MediaStream) => void = () => undefined;
		const media = devicesFor((constraints) =>
			constraints.video === true
				? Promise.resolve(first)
				: new Promise((resolve) => (deliver = resolve))
		);
		const { result, rerender } = renderHook(
			(controls: LiveCallControls) =>
				useLiveCallDevices('video', controls, media),
			{ initialProps: on }
		);
		await waitFor(() => expect(result.current.stream).toBe(first));
		rerender({ ...on, selection: { camera: 'cam-2' } });
		// The old tracks are stopped: no stream until the new one is there.
		expect(result.current.stream).toBeNull();
		expect(first.tracks[0].stop).toHaveBeenCalled();
		await act(async () => deliver(second));
		await waitFor(() => expect(result.current.stream).toBe(second));
	});

	it('leaves nothing running when unmounted while the devices are listed', async () => {
		const stream = fakeStream(['audio']);
		let list: (devices: MediaDeviceInfo[]) => void = () => undefined;
		const media = devicesFor(
			() => Promise.resolve(stream),
			() => new Promise((resolve) => (list = resolve))
		);
		const { unmount } = renderHook(() =>
			useLiveCallDevices('audio', on, media)
		);
		await waitFor(() => expect(media.enumerateDevices).toHaveBeenCalled());
		unmount();
		await act(async () => list([]));
		expect(stream.tracks[0].stop).toHaveBeenCalled();
		expect(audioContexts).toHaveLength(0);
	});
});
