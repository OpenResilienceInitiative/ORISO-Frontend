// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useState } from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, expect, it } from 'vite-plus/test';
import { DeviceSwitcher } from './DeviceSwitcher';
import { CallDeviceKind, CallDevices } from './callEntryTypes';

/**
 * A keyboard user who opens another device kind must not lose focus to the
 * page: the pressed switch is replaced by the picker (#2842 review).
 */

afterEach(cleanup);

const Harness = ({ devices }: { devices: CallDevices }) => {
	const [active, setActive] = useState<CallDeviceKind>('camera');
	return (
		<DeviceSwitcher
			kinds={['camera', 'microphone', 'speaker']}
			kindLabels={{
				camera: 'Kamera',
				microphone: 'Mikrofon',
				speaker: 'Lautsprecher'
			}}
			devices={devices}
			selection={{}}
			onSelect={() => undefined}
			active={active}
			onActiveChange={setActive}
			label="Geräte"
		/>
	);
};

const openMicrophoneByKeyboard = () => {
	const trigger = screen.getByTestId('device-switch-microphone');
	act(() => trigger.focus());
	fireEvent.click(trigger);
};

it('moves focus to the picker that opened in place of the pressed switch', () => {
	render(
		<Harness
			devices={{
				camera: [{ id: 'c', label: 'Webcam' }],
				microphone: [
					{ id: 'm1', label: 'Headset' },
					{ id: 'm2', label: 'Laptop' }
				],
				speaker: []
			}}
		/>
	);
	openMicrophoneByKeyboard();
	expect(document.activeElement).toBe(
		screen.getByTestId('device-picker-microphone')
	);
	// The picker names itself; no group repeats its name around it.
	expect(screen.queryByRole('group', { name: /^Mikrofon/ })).toBeNull();
});

it('keeps focus in the row when the opened kind has only one device to show', () => {
	render(
		<Harness
			devices={{
				camera: [{ id: 'c', label: 'Webcam' }],
				microphone: [{ id: 'm1', label: 'Headset' }],
				speaker: []
			}}
		/>
	);
	openMicrophoneByKeyboard();
	const group = screen.getByRole('group', { name: 'Mikrofon: Headset' });
	expect(document.activeElement).toBe(group);
});
