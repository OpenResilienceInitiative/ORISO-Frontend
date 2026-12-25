import { useCallback, useEffect, useState } from 'react';
import type {
	CallDevice,
	CallDeviceKind,
	CallDeviceSelection
} from '../waitingRoom/callEntry/callEntryTypes';

/**
 * The counsellor's camera, microphone, speaker and background blur for
 * calls (ORISO-Frontend#2558 D2). Kept in this browser only (product owner,
 * 2026-11-25: device settings per device), never on the server.
 *
 * Devices are kept by label, not by id: ids belong to the page that asked
 * for them, and the call runs in Element Call on another origin, which
 * matches the label (`audioInput`, `videoInput`, `audioOutput`,
 * ORISO-ElementCall#116 and #198).
 */
export interface CallDevicePreferences {
	microphoneLabel?: string;
	cameraLabel?: string;
	speakerLabel?: string;
	/** Absent: never set, Element Call keeps its own setting. */
	backgroundBlur?: boolean;
}

export const CALL_DEVICE_PREFERENCES_KEY = 'oriso.callDevices.v1';

/** Same-tab listeners; other tabs hear the `storage` event. */
const CHANGE_EVENT = 'oriso:callDevicesChanged';

type LabelField = 'microphoneLabel' | 'cameraLabel' | 'speakerLabel';

const LABEL_FIELDS: readonly LabelField[] = [
	'microphoneLabel',
	'cameraLabel',
	'speakerLabel'
];

const KINDS: readonly CallDeviceKind[] = ['microphone', 'camera', 'speaker'];

const defaultStorage = (): Storage | undefined => {
	try {
		return globalThis.localStorage;
	} catch {
		return undefined;
	}
};

/**
 * A label as stored: a non-empty string. `String(value) === value` rejects
 * anything else an older or hand-edited entry might hold (numbers, objects).
 */
const isLabel = (value: string | undefined | null): value is string =>
	value !== undefined &&
	value !== null &&
	String(value) === value &&
	value.trim() !== '';

/** Only the known fields, each of the right kind; the rest is dropped. */
const decode = (
	stored: CallDevicePreferences | null | undefined
): CallDevicePreferences => {
	const preferences: CallDevicePreferences = {};
	for (const field of LABEL_FIELDS) {
		const value = stored?.[field];
		if (isLabel(value)) preferences[field] = value;
	}
	const blur = stored?.backgroundBlur;
	if (blur === true || blur === false) preferences.backgroundBlur = blur;
	return preferences;
};

/** What is stored, with anything malformed left out. */
export const readCallDevicePreferences = (
	storage: Storage | undefined = defaultStorage()
): CallDevicePreferences => {
	try {
		const text = storage?.getItem(CALL_DEVICE_PREFERENCES_KEY);
		if (!text) return {};
		// The I/O boundary: `decode` checks every field before it is used.
		const stored: CallDevicePreferences | null = JSON.parse(text);
		return decode(stored);
	} catch {
		return {};
	}
};

/**
 * Merges `patch` into what is stored. A field given as `undefined` or an
 * empty label is removed ("Standard des Browsers"). Returns the new state.
 */
export const saveCallDevicePreferences = (
	patch: Partial<CallDevicePreferences>,
	storage: Storage | undefined = defaultStorage()
): CallDevicePreferences => {
	const next = readCallDevicePreferences(storage);
	for (const field of LABEL_FIELDS) {
		if (!(field in patch)) continue;
		const value = patch[field];
		if (isLabel(value)) next[field] = value;
		else delete next[field];
	}
	if ('backgroundBlur' in patch) {
		if (patch.backgroundBlur === undefined) delete next.backgroundBlur;
		else next.backgroundBlur = patch.backgroundBlur;
	}
	const clean = decode(next);
	try {
		if (Object.keys(clean).length === 0) {
			storage?.removeItem(CALL_DEVICE_PREFERENCES_KEY);
		} else {
			storage?.setItem(
				CALL_DEVICE_PREFERENCES_KEY,
				JSON.stringify(clean)
			);
		}
	} catch {
		// Private mode or a full store: the choice holds for this page only.
	}
	try {
		globalThis.dispatchEvent?.(new Event(CHANGE_EVENT));
	} catch {
		// No window (tests without a DOM).
	}
	return clean;
};

export const clearCallDevicePreferences = (
	storage: Storage | undefined = defaultStorage()
) =>
	saveCallDevicePreferences(
		{
			microphoneLabel: undefined,
			cameraLabel: undefined,
			speakerLabel: undefined,
			backgroundBlur: undefined
		},
		storage
	);

const LABEL_FOR: Record<CallDeviceKind, LabelField> = {
	microphone: 'microphoneLabel',
	camera: 'cameraLabel',
	speaker: 'speakerLabel'
};

/** The stored label for one kind of device. */
export const preferredLabel = (
	preferences: CallDevicePreferences,
	kind: CallDeviceKind
): string | undefined => preferences[LABEL_FOR[kind]];

/** The field a device kind is stored under. */
export const preferenceFieldFor = (kind: CallDeviceKind) => LABEL_FOR[kind];

/**
 * The devices to open a check on: for each kind with a stored label, the id
 * of the device with that label, if it is there. A kind whose label is
 * missing (unplugged, another browser) is left out, so the browser's
 * default stays.
 */
export const preferredSelection = (
	devices: Partial<Record<CallDeviceKind, readonly CallDevice[]>>,
	preferences: CallDevicePreferences
): CallDeviceSelection => {
	const selection: CallDeviceSelection = {};
	KINDS.forEach((kind) => {
		const label = preferredLabel(preferences, kind);
		const match = label
			? devices[kind]?.find((device) => device.label === label)
			: undefined;
		if (match) selection[kind] = match.id;
	});
	return selection;
};

/** The stored preferences, kept in step with other tabs and the pre-join. */
export const useCallDevicePreferences = (): [
	CallDevicePreferences,
	(patch: Partial<CallDevicePreferences>) => void
] => {
	const [preferences, setPreferences] = useState(() =>
		readCallDevicePreferences()
	);
	useEffect(() => {
		const reload = () => setPreferences(readCallDevicePreferences());
		const onStorage = (event: StorageEvent) => {
			if (event.key === null || event.key === CALL_DEVICE_PREFERENCES_KEY)
				reload();
		};
		window.addEventListener(CHANGE_EVENT, reload);
		window.addEventListener('storage', onStorage);
		return () => {
			window.removeEventListener(CHANGE_EVENT, reload);
			window.removeEventListener('storage', onStorage);
		};
	}, []);
	const update = useCallback(
		(patch: Partial<CallDevicePreferences>) =>
			setPreferences(saveCallDevicePreferences(patch)),
		[]
	);
	return [preferences, update];
};

/**
 * Keeps what the person picked in a check (the pre-join, #2558): only the
 * kinds they actually chose, by label. A kind left at the browser's default
 * keeps what the profile says.
 */
export const savePickedDeviceLabels = (
	selection: CallDeviceSelection,
	devices: Partial<Record<CallDeviceKind, readonly CallDevice[]>>,
	storage: Storage | undefined = defaultStorage()
): CallDevicePreferences | null => {
	const patch: Partial<CallDevicePreferences> = {};
	KINDS.forEach((kind) => {
		const id = selection[kind];
		const label = id
			? devices[kind]?.find((device) => device.id === id)?.label
			: undefined;
		if (label) patch[LABEL_FOR[kind]] = label;
	});
	return Object.keys(patch).length > 0
		? saveCallDevicePreferences(patch, storage)
		: null;
};
