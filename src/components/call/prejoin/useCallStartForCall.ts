import { useMemo } from 'react';
import { readCallDevicePreferences } from '../devicePreferences';
import { callStartFor, type JoinMedia } from './callPrejoin';

/**
 * ORISO-Frontend#2558: the start parameters of one call. The devices saved
 * in the profile are read once per call (`callKey`), so a change in the
 * settings counts from the next call and never shifts a running one. The
 * widget stays mounted between calls, so the key is what triggers the read.
 */
export const useCallStartForCall = (
	callIsVideo: boolean,
	media: JoinMedia | null,
	callKey: string | null
) =>
	useMemo(
		() =>
			callStartFor(
				callIsVideo,
				media,
				callKey ? readCallDevicePreferences() : {}
			),
		[callIsVideo, media, callKey]
	);
