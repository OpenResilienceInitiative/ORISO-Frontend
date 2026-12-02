import { useContext, useMemo, useState } from 'react';
import { UserDataContext } from '../../../globalState';
import { askerAvatarOf } from '../../../utils/askerName';
import { chosenAvatarOf } from '../../../utils/avatarChoice';
import { useLiveCallDevices } from './useLiveCallDevices';
import {
	type CallDevicePreferences,
	preferredSelection
} from '../../call/devicePreferences';
import type { CallDeviceCheckProps } from './CallDeviceCheck';
import type {
	CallDeviceKind,
	CallDeviceControls,
	CallEntryBlocker,
	CallModality
} from './callEntryTypes';

const PREFERRED_KINDS: readonly CallDeviceKind[] = [
	'microphone',
	'camera',
	'speaker'
];

export interface CallDeviceCheckState {
	/** Everything `CallDeviceCheck` shows, wired to the real devices. */
	check: CallDeviceCheckProps;
	controls: CallDeviceControls;
	cameraAvailable: boolean;
	/**
	 * The browser has answered (`useLiveCallDevices`). Before that,
	 * `cameraAvailable` is the optimistic default, not a finding.
	 */
	settled: boolean;
	blocker?: CallEntryBlocker;
	/** Ask the browser again ("Erneut prüfen"). */
	retry: () => void;
}

/**
 * A signed-in person's device check: their own name and animal on the
 * preview, the switches and pickers applied to the real stream
 * (`useLiveCallDevices`). Mount it only while the check is shown — the
 * camera is asked for on mount and released on unmount.
 *
 * Moved out of the knock dialog's gate (#1893) so the pre-join check
 * (#2016) holds the devices the same way.
 */
export const useCallDeviceCheck = (
	modality: CallModality,
	{
		initial,
		mediaDevices,
		preferred
	}: {
		initial?: CallDeviceControls;
		mediaDevices?: MediaDevices;
		/**
		 * The devices saved in the profile (#2558), by label: once the
		 * browser lists its devices, a kind nothing was picked for yet
		 * switches to the saved one, if it is there.
		 */
		preferred?: CallDevicePreferences;
	} = {}
): CallDeviceCheckState => {
	const { userData } = useContext(UserDataContext) ?? ({} as never);
	const [controls, setControls] = useState<CallDeviceControls>(
		() =>
			initial ?? {
				micOn: true,
				cameraOn: modality === 'video',
				selection: {}
			}
	);
	const live = useLiveCallDevices(modality, controls, mediaDevices);
	const name = userData?.userName ?? '';
	const avatar = useMemo(
		() =>
			askerAvatarOf({
				seed: userData?.userId || name || 'guest',
				username: name,
				choice: chosenAvatarOf(userData)
			}),
		[name, userData]
	);
	const cameraAvailable = !live.cameraMissing;

	// Once per check, as soon as the browser lists its devices: the saved
	// ones are picked; a later pick by the person is theirs. Adjusted while
	// rendering (not in an effect), so no frame shows the wrong device.
	const [preferredApplied, setPreferredApplied] = useState(!preferred);
	const { devices } = live;
	if (
		!preferredApplied &&
		preferred &&
		(devices.microphone.length > 0 || devices.camera.length > 0)
	) {
		setPreferredApplied(true);
		const wanted = preferredSelection(devices, preferred);
		setControls((now) => {
			const selection = { ...now.selection };
			let changed = false;
			PREFERRED_KINDS.forEach((kind) => {
				const id = wanted[kind];
				if (selection[kind] || !id) return;
				// The first device is the one in use already: picking it
				// would only restart the stream.
				if (kind !== 'speaker' && devices[kind][0]?.id === id) return;
				selection[kind] = id;
				changed = true;
			});
			return changed ? { ...now, selection } : now;
		});
	}

	return {
		check: {
			modality,
			name,
			avatar,
			devices: live.devices,
			selection: controls.selection,
			stream: live.stream,
			micLevel: live.micLevel,
			micOn: controls.micOn,
			cameraOn: controls.cameraOn,
			cameraAvailable,
			blocker: live.blocker,
			onToggleMic: () =>
				setControls((now) => ({ ...now, micOn: !now.micOn })),
			onToggleCamera: () =>
				setControls((now) => ({ ...now, cameraOn: !now.cameraOn })),
			// A blocked or busy camera: "Kamera erneut suchen" asks again
			// instead of leaving the switch disabled (Dev, 2026-11-21).
			onCameraRetry: live.retry,
			cameraBlocker: live.cameraBlocker,
			onSelectDevice: (kind, id) =>
				setControls((now) => ({
					...now,
					selection: { ...now.selection, [kind]: id }
				}))
		},
		controls,
		cameraAvailable,
		settled: live.settled,
		blocker: live.blocker,
		retry: live.retry
	};
};
