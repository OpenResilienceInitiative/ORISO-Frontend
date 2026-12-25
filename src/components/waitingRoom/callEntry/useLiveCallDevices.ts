import { useCallback, useEffect, useState } from 'react';
import {
	CallDevice,
	CallDeviceControls,
	CallDevices,
	CallEntryBlocker,
	CallModality
} from './callEntryTypes';

/** What the person has chosen in the room; the hook applies it to the stream. */
export type LiveCallControls = CallDeviceControls;

export interface LiveCallDevices {
	devices: CallDevices;
	stream: MediaStream | null;
	micLevel: number;
	blocker?: CallEntryBlocker;
	/**
	 * No usable webcam (none, denied or busy): the check runs with the
	 * microphone, the camera stays off.
	 */
	cameraMissing: boolean;
	/**
	 * Why the camera is missing: blocked for the site, held by another
	 * program, or not there. The check says so instead of quietly running
	 * with the microphone alone (Dev, Frank, 2026-11-21).
	 */
	cameraBlocker?: CallEntryBlocker;
	/**
	 * The browser has answered at least once (a stream or a blocker). Until
	 * then `cameraMissing` is only the optimistic default, not a finding.
	 */
	settled: boolean;
	/** Ask the browser again ("Erneut prüfen"). */
	retry: () => void;
}

type LiveState = Omit<LiveCallDevices, 'retry'>;

/**
 * A camera that was just released (the previous stream of this hook, the
 * profile's check, another tab) can still be held for a moment; asked again
 * right away, it answers "busy" (Dev, Frank 2026-12-05: dark until switched
 * off and on). One more try after this pause before the camera counts as
 * busy.
 */
export const CAMERA_BUSY_RETRY_MS = 600;

/** The meter's resolution; smaller changes do not re-render. */
const LEVEL_STEP = 0.02;

const EMPTY: CallDevices = { camera: [], microphone: [], speaker: [] };

const DEFAULT_CONTROLS: LiveCallControls = {
	micOn: true,
	cameraOn: true,
	selection: {}
};

const toDevices = (list: MediaDeviceInfo[]): CallDevices => {
	const pick = (kind: MediaDeviceKind): CallDevice[] =>
		list
			.filter((device) => device.kind === kind)
			.map((device, index) => ({
				id: device.deviceId,
				label: device.label || `${index + 1}`
			}));
	return {
		camera: pick('videoinput'),
		microphone: pick('audioinput'),
		speaker: pick('audiooutput')
	};
};

/** The device is not there (or the chosen one is gone). */
const isMissing = (error: unknown) => {
	const name = (error as DOMException)?.name;
	return name === 'NotFoundError' || name === 'OverconstrainedError';
};

/** Another program holds the device, or the hardware failed to start. */
const isBusy = (error: unknown) => {
	const name = (error as DOMException)?.name;
	return (
		name === 'NotReadableError' ||
		name === 'AbortError' ||
		name === 'TrackStartError'
	);
};

const blockerFor = (error: unknown): CallEntryBlocker =>
	isMissing(error)
		? 'noDevice'
		: isBusy(error)
			? 'deviceBusy'
			: 'permissionDenied';

const constraintFor = (deviceId?: string): MediaTrackConstraints | true =>
	deviceId ? { deviceId: { exact: deviceId } } : true;

/**
 * The real devices for the call entry prototype: one `getUserMedia`, the
 * device list it unlocks, and the microphone level from an analyser. The
 * switches and the picker reach the stream through `controls`. Only the live
 * Storybook stories use it so far (#1386).
 */
export const useLiveCallDevices = (
	modality: CallModality,
	controls: LiveCallControls = DEFAULT_CONTROLS,
	mediaDevices: MediaDevices | undefined = navigator.mediaDevices,
	permissions: Permissions | undefined = navigator.permissions
): LiveCallDevices => {
	const [state, setState] = useState<LiveState>({
		devices: EMPTY,
		stream: null,
		micLevel: 0,
		cameraMissing: false,
		settled: false
	});
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => setAttempt((count) => count + 1), []);
	const { micOn, cameraOn, selection } = controls;
	const microphoneId = selection.microphone;
	const cameraId = selection.camera;

	useEffect(() => {
		let stream: MediaStream | null = null;
		let context: AudioContext | null = null;
		let frame = 0;
		let cancelled = false;
		// The old tracks stop now; until the new ones arrive there is no
		// stream, so nothing (the gate included) leans on a stopped one.
		setState((s) => (s.stream ? { ...s, stream: null, micLevel: 0 } : s));
		const release = () => {
			stream?.getTracks().forEach((track) => track.stop());
		};

		const acquire = async (
			micId?: string,
			camId?: string,
			busyRetried = false
		): Promise<{
			stream: MediaStream;
			cameraMissing: boolean;
			cameraError?: unknown;
		}> => {
			const audio = constraintFor(micId);
			if (modality === 'audio') {
				return {
					stream: await mediaDevices!.getUserMedia({
						audio,
						video: false
					}),
					cameraMissing: false
				};
			}
			try {
				return {
					stream: await mediaDevices!.getUserMedia({
						audio,
						video: constraintFor(camId)
					}),
					cameraMissing: false
				};
			} catch (error) {
				// The chosen camera may be unplugged: any camera first.
				if (camId && isMissing(error)) {
					return acquire(micId, undefined, busyRetried);
				}
				// Still held from a moment ago: once more after a pause.
				if (isBusy(error) && !busyRetried && !cancelled) {
					await new Promise((resolve) =>
						setTimeout(resolve, CAMERA_BUSY_RETRY_MS)
					);
					// Closed during the pause: ask for nothing more, not even
					// the microphone alone (#2842 review). start() ignores
					// errors once cancelled.
					if (cancelled) throw error;
					return acquire(micId, camId, true);
				}
				// The camera is optional: no webcam, a denied or busy camera
				// must not stop a person who can be heard. The microphone's
				// own answer decides the blocker.
				return {
					stream: await mediaDevices!.getUserMedia({
						audio,
						video: false
					}),
					cameraMissing: true,
					cameraError: error
				};
			}
		};

		// The chosen microphone may be unplugged: any microphone rather than a
		// "no device" blocker that a retry would only repeat.
		const acquireAny = async () => {
			try {
				return await acquire(microphoneId, cameraId);
			} catch (error) {
				if (microphoneId && isMissing(error)) {
					return acquire(undefined, cameraId);
				}
				throw error;
			}
		};

		const start = async () => {
			if (!mediaDevices?.getUserMedia) {
				setState((s) => ({ ...s, blocker: 'noDevice', settled: true }));
				return;
			}
			let cameraMissing: boolean;
			let cameraError: unknown;
			try {
				({ stream, cameraMissing, cameraError } = await acquireAny());
			} catch (error) {
				if (cancelled) return;
				setState((s) => ({
					...s,
					blocker: blockerFor(error),
					settled: true
				}));
				return;
			}
			if (cancelled) {
				release();
				return;
			}
			// The list only fills the pickers; the check runs without it.
			const devices = await mediaDevices
				.enumerateDevices()
				.then(toDevices, () => EMPTY);
			if (cancelled) {
				release();
				return;
			}
			context = new AudioContext();
			const analyser = context.createAnalyser();
			analyser.fftSize = 512;
			context.createMediaStreamSource(stream).connect(analyser);
			const samples = new Uint8Array(analyser.fftSize);
			const live = stream;
			// An unplugged microphone ends its track and the meter falls
			// silent. Ask again: another microphone or the blocker, never a
			// gate that stays open on a dead one.
			live.getAudioTracks().forEach((track) =>
				track.addEventListener('ended', () => {
					if (cancelled) return;
					cancelAnimationFrame(frame);
					setState((s) => ({ ...s, stream: null, micLevel: 0 }));
					setAttempt((count) => count + 1);
				})
			);
			// An unplugged or revoked webcam: the room shows the animal and
			// the camera as unavailable; the microphone keeps running, so the
			// person need not speak again. Choosing a camera asks anew.
			let cameraBlocker: CallEntryBlocker | undefined = cameraMissing
				? blockerFor(cameraError)
				: undefined;
			live.getVideoTracks().forEach((track) =>
				track.addEventListener('ended', () => {
					if (cancelled) return;
					cameraMissing = true;
					cameraBlocker = 'noDevice';
					setState((s) => ({
						...s,
						cameraMissing: true,
						cameraBlocker
					}));
				})
			);
			const tick = () => {
				analyser.getByteTimeDomainData(samples);
				let peak = 0;
				for (const sample of samples) {
					peak = Math.max(peak, Math.abs(sample - 128) / 128);
				}
				// Speech peaks sit around 0.1–0.4; stretch so a voice fills the meter.
				const micLevel = Math.min(1, peak * 2.5);
				// A render per frame starves slow machines; only a visible
				// change of the meter is worth one.
				setState((s) =>
					s.stream === live &&
					s.devices === devices &&
					Math.abs(s.micLevel - micLevel) < LEVEL_STEP
						? s
						: {
								devices,
								stream: live,
								micLevel,
								cameraMissing,
								cameraBlocker,
								settled: true
							}
				);
				frame = requestAnimationFrame(tick);
			};
			tick();
		};
		void start();

		return () => {
			cancelled = true;
			cancelAnimationFrame(frame);
			release();
			void context?.close();
		};
	}, [modality, microphoneId, cameraId, attempt, mediaDevices]);

	// No camera (never had one, or it was unplugged): a webcam plugged in
	// later is taken up, instead of a room stuck without video until reload.
	const { cameraMissing } = state;
	useEffect(() => {
		if (modality !== 'video' || !cameraMissing) return;
		if (!mediaDevices?.addEventListener) return;
		const onDeviceChange = () => {
			void mediaDevices.enumerateDevices().then(
				(list) => {
					if (list.some((device) => device.kind === 'videoinput')) {
						retry();
					}
				},
				() => undefined
			);
		};
		mediaDevices.addEventListener('devicechange', onDeviceChange);
		return () =>
			mediaDevices.removeEventListener('devicechange', onDeviceChange);
	}, [modality, cameraMissing, mediaDevices, retry]);

	// A camera blocked for the site, then allowed in the browser's site
	// settings: no device is plugged in, so `devicechange` stays silent, and
	// the check would run without video until a reload (Dev, Frank,
	// 2026-11-21). The permission's own change event asks again. Browsers
	// that cannot report the camera permission keep the switch's retry.
	useEffect(() => {
		if (modality !== 'video' || !cameraMissing || !permissions?.query) {
			return;
		}
		let status: PermissionStatus | null = null;
		let stopped = false;
		const onChange = () => {
			if (status?.state === 'granted') retry();
		};
		permissions
			.query({ name: 'camera' as PermissionName })
			.then((answer) => {
				if (stopped) return;
				status = answer;
				status.addEventListener('change', onChange);
			})
			.catch(() => undefined);
		return () => {
			stopped = true;
			status?.removeEventListener('change', onChange);
		};
	}, [modality, cameraMissing, permissions, retry]);

	// The switches mute the real tracks, not only the icon.
	useEffect(() => {
		state.stream?.getAudioTracks().forEach((track) => {
			track.enabled = micOn;
		});
		state.stream?.getVideoTracks().forEach((track) => {
			track.enabled = cameraOn;
		});
	}, [state.stream, micOn, cameraOn]);

	return { ...state, retry };
};
