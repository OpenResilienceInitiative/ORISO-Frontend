import type {
	CallDeviceState,
	CallMediaState
} from './widget/useElementCallWidget';

/**
 * #2793: whether the running call shows a picture — someone's camera or a
 * shared screen. Only then does the phone's floating call need the large
 * panel; a call of voices alone is the compact strip at the top.
 *
 * The call's own report (`org.oriso.call.media_state`) decides when there is
 * one. Until then (or from a call that does not send it) the host knows only
 * how the call started and this person's own camera: a video call counts as
 * a picture, an audio call as none until this person turns a camera on.
 */
export const callShowsPicture = ({
	isVideo,
	devices,
	media
}: {
	isVideo: boolean;
	devices: CallDeviceState | null;
	media: CallMediaState | null;
}): boolean =>
	devices?.video_enabled === true || (media ? media.video : isVideo);
