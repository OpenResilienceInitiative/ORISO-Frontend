// @vitest-environment oriso-jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { CALL_DEVICE_PREFERENCES_KEY } from '../devicePreferences';
import { useCallStartForCall } from './useCallStartForCall';

const saveSpeaker = (speakerLabel: string) =>
	localStorage.setItem(
		CALL_DEVICE_PREFERENCES_KEY,
		JSON.stringify({ speakerLabel })
	);

describe('useCallStartForCall (#2558)', () => {
	afterEach(() => localStorage.clear());

	it('reads the saved devices again for the next call', () => {
		saveSpeaker('Headset');
		const { result, rerender } = renderHook(
			({ callKey }) => useCallStartForCall(false, null, callKey),
			{ initialProps: { callKey: 'call-1|room' as string | null } }
		);
		expect(result.current?.audioOutput).toBe('Headset');

		saveSpeaker('Desk speaker');
		rerender({ callKey: 'call-1|room' });
		// A running call keeps what it started with.
		expect(result.current?.audioOutput).toBe('Headset');

		rerender({ callKey: 'call-2|room' });
		expect(result.current?.audioOutput).toBe('Desk speaker');
	});

	it('reads nothing while no call is prepared', () => {
		saveSpeaker('Headset');
		const { result } = renderHook(() =>
			useCallStartForCall(false, null, null)
		);
		expect(result.current).toBeNull();
	});
});
