// @vitest-environment oriso-jsdom

import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
	CALL_DEVICE_PREFERENCES_KEY,
	clearCallDevicePreferences,
	preferredSelection,
	readCallDevicePreferences,
	saveCallDevicePreferences,
	savePickedDeviceLabels,
	useCallDevicePreferences
} from './devicePreferences';

const devices = {
	microphone: [
		{ id: 'mic-1', label: 'MacBook Pro-Mikrofon' },
		{ id: 'mic-2', label: 'Jabra Evolve2 Headset' }
	],
	camera: [{ id: 'cam-1', label: 'FaceTime HD-Kamera' }],
	speaker: [{ id: 'spk-1', label: 'Jabra Evolve2 Headset' }]
};

describe('call device preferences (#2558 D2)', () => {
	afterEach(() => localStorage.clear());

	it('is empty before anything is saved', () => {
		expect(readCallDevicePreferences()).toEqual({});
	});

	it('keeps labels and blur under one key in this browser', () => {
		saveCallDevicePreferences({
			microphoneLabel: 'Jabra Evolve2 Headset',
			backgroundBlur: true
		});
		saveCallDevicePreferences({ speakerLabel: 'Jabra Evolve2 Headset' });
		expect(
			JSON.parse(localStorage.getItem(CALL_DEVICE_PREFERENCES_KEY)!)
		).toEqual({
			microphoneLabel: 'Jabra Evolve2 Headset',
			speakerLabel: 'Jabra Evolve2 Headset',
			backgroundBlur: true
		});
	});

	it('keeps blur switched off as a choice of its own', () => {
		saveCallDevicePreferences({ backgroundBlur: false });
		expect(readCallDevicePreferences()).toEqual({ backgroundBlur: false });
	});

	it('removes a field set to nothing, and the key once all are gone', () => {
		saveCallDevicePreferences({ cameraLabel: 'Logitech C920' });
		saveCallDevicePreferences({ cameraLabel: '' });
		expect(localStorage.getItem(CALL_DEVICE_PREFERENCES_KEY)).toBe(null);
		saveCallDevicePreferences({ cameraLabel: 'Logitech C920' });
		clearCallDevicePreferences();
		expect(readCallDevicePreferences()).toEqual({});
	});

	it.each([
		['not JSON', '{oops'],
		['an array', '["a"]'],
		['a number', '42'],
		['null', 'null']
	])('tolerates a stored value that is %s', (_name, raw) => {
		localStorage.setItem(CALL_DEVICE_PREFERENCES_KEY, raw);
		expect(readCallDevicePreferences()).toEqual({});
	});

	it('drops fields of the wrong type', () => {
		localStorage.setItem(
			CALL_DEVICE_PREFERENCES_KEY,
			JSON.stringify({
				microphoneLabel: 7,
				cameraLabel: '  ',
				speakerLabel: 'Lautsprecher',
				backgroundBlur: 'yes',
				other: 'x'
			})
		);
		expect(readCallDevicePreferences()).toEqual({
			speakerLabel: 'Lautsprecher'
		});
	});

	it('survives a storage that throws', () => {
		const broken = {
			getItem: () => {
				throw new Error('denied');
			},
			setItem: () => {
				throw new Error('denied');
			},
			removeItem: () => undefined
		} as unknown as Storage;
		expect(readCallDevicePreferences(broken)).toEqual({});
		expect(saveCallDevicePreferences({ cameraLabel: 'X' }, broken)).toEqual(
			{ cameraLabel: 'X' }
		);
	});

	it('finds the saved devices by label, and leaves out the missing ones', () => {
		expect(
			preferredSelection(devices, {
				microphoneLabel: 'Jabra Evolve2 Headset',
				cameraLabel: 'Logitech C920',
				speakerLabel: 'Jabra Evolve2 Headset'
			})
		).toEqual({ microphone: 'mic-2', speaker: 'spk-1' });
	});

	it('saves only what was picked in a check, by label', () => {
		savePickedDeviceLabels({ microphone: 'mic-2' }, devices);
		expect(readCallDevicePreferences()).toEqual({
			microphoneLabel: 'Jabra Evolve2 Headset'
		});
		expect(savePickedDeviceLabels({}, devices)).toBe(null);
		expect(readCallDevicePreferences()).toEqual({
			microphoneLabel: 'Jabra Evolve2 Headset'
		});
	});

	it('the hook follows a save made elsewhere on the page', () => {
		const { result } = renderHook(() => useCallDevicePreferences());
		expect(result.current[0]).toEqual({});
		act(() => {
			saveCallDevicePreferences({ backgroundBlur: true });
		});
		expect(result.current[0]).toEqual({ backgroundBlur: true });
		act(() => result.current[1]({ cameraLabel: 'FaceTime HD-Kamera' }));
		expect(result.current[0]).toEqual({
			backgroundBlur: true,
			cameraLabel: 'FaceTime HD-Kamera'
		});
	});
});
