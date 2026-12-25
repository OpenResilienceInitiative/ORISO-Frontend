// @vitest-environment oriso-jsdom

import { afterEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
	callStartFor,
	forgetAllJoinMedia,
	peekJoinMedia,
	rememberJoinMedia
} from './callPrejoin';
import { useJoinMediaForCall } from './useJoinMediaForCall';
import { saveCallDevicePreferences } from '../devicePreferences';

const ROOM = '!conversation:example';
const chosen = {
	audio_enabled: true,
	video_enabled: false,
	microphoneLabel: 'Jabra Evolve2 Headset'
};

describe('useJoinMediaForCall (ElementCall#116)', () => {
	afterEach(() => {
		forgetAllJoinMedia();
		localStorage.clear();
	});

	it('holds the choice for the whole call, from the first render on', () => {
		rememberJoinMedia(ROOM, chosen);
		const { result, rerender } = renderHook(
			({ call }) => useJoinMediaForCall(ROOM, call),
			{ initialProps: { call: 'call-1' as string | null } }
		);
		// The widget URL is built from this, so it must be there at once and
		// stay the same through every later render of the same call.
		expect(result.current).toEqual(chosen);
		rerender({ call: 'call-1' });
		rerender({ call: 'call-1' });
		expect(result.current).toEqual(chosen);
	});

	it('takes the choice, so the next call in the room starts afresh', () => {
		rememberJoinMedia(ROOM, chosen);
		const { result, rerender } = renderHook(
			({ call }) => useJoinMediaForCall(ROOM, call),
			{ initialProps: { call: 'call-1' as string | null } }
		);
		expect(peekJoinMedia(ROOM)).toBe(null);

		rerender({ call: 'call-2' });
		expect(result.current).toBe(null);
	});

	it('holds nothing while there is no call', () => {
		rememberJoinMedia(ROOM, chosen);
		const { result } = renderHook(() => useJoinMediaForCall(ROOM, null));
		expect(result.current).toBe(null);
		// Still waiting for the call it was chosen for.
		expect(peekJoinMedia(ROOM)).toEqual(chosen);
	});

	it('takes a new choice when the same call is joined again after leaving (CodeRabbit 4457279045)', () => {
		rememberJoinMedia(ROOM, chosen);
		const { result, rerender } = renderHook(
			({ call }) => useJoinMediaForCall(ROOM, call),
			{ initialProps: { call: 'call-1' as string | null } }
		);
		expect(result.current).toEqual(chosen);

		// Left the call; the group call keeps running with the same id.
		rerender({ call: null });
		const cameraOn = { audio_enabled: false, video_enabled: true };
		rememberJoinMedia(ROOM, cameraOn);
		rerender({ call: 'call-1' });
		expect(result.current).toEqual(cameraOn);
		rerender({ call: 'call-1' });
		expect(result.current).toEqual(cameraOn);
		expect(peekJoinMedia(ROOM)).toBe(null);
	});

	it('starts the call with the saved speaker and blur next to the check (#2558)', () => {
		saveCallDevicePreferences({
			speakerLabel: 'Jabra Evolve2 Headset',
			backgroundBlur: true
		});
		rememberJoinMedia(ROOM, chosen);
		const { result } = renderHook(() =>
			callStartFor(true, useJoinMediaForCall(ROOM, 'call-1'))
		);
		expect(result.current).toEqual({
			audioEnabled: true,
			videoEnabled: false,
			audioInput: 'Jabra Evolve2 Headset',
			audioOutput: 'Jabra Evolve2 Headset',
			backgroundBlur: true
		});
	});

	it('starts a call nobody checked on the saved devices (#2558)', () => {
		saveCallDevicePreferences({ microphoneLabel: 'MacBook Pro-Mikrofon' });
		const { result } = renderHook(() =>
			callStartFor(false, useJoinMediaForCall(ROOM, 'call-1'))
		);
		expect(result.current).toEqual({ audioInput: 'MacBook Pro-Mikrofon' });
	});
});
