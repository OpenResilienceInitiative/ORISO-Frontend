/**
 * The one place an outgoing call is started from a chat surface.
 *
 * This is `SessionMenu.handleStartVideoCall` lifted out of that component,
 * unchanged, with the room it calls into as an argument instead of a closure
 * over `activeSession`. A supervision side room is a Matrix room of its own,
 * so its call must target that room rather than the client's room.
 *
 * `CallManager.startCall(roomId, …)` is fully room-parameterised: it creates
 * the dedicated Element Call room from `roomId` (with a `restricted` join
 * rule that admits exactly that room's members) and sends the invite back
 * into `roomId`. `FloatingCallWidget` then reads the room off the
 * CallManager, never off the active session. Nothing here is specific to the
 * conversation on screen.
 *
 * The order of the steps matters and is the reason this is shared rather
 * than re-typed: `getUserMedia` has to run inside the click handler so mobile
 * Safari keeps the user gesture alive, and the stream is released again right
 * away because Element Call acquires its own.
 */
import { callMediaErrorMessage } from '../../utils/callMediaErrorMessage';
import { stopMediaStreamTracks } from '../../utils/callMediaStreamCleanup';
import { isPracticeMode } from '../../practice';
import { prewarmRoomEncryption } from '../../services/prewarmRoomEncryption';

export interface StartRoomCallOptions {
	/** Matrix room the call belongs to (client room, group room or side room). */
	roomId: string | null | undefined;
	/** The call's modality: what the CallManager is asked to start. */
	isVideo: boolean;
	/**
	 * Whether the permission request before the call includes the camera.
	 * Defaults to `isVideo`. A device check that left the camera off (or
	 * found none) passes `false`, so a video call opens no camera the person
	 * switched off and does not fail for want of one (#2016).
	 */
	requestCamera?: boolean;
	/**
	 * `true` forces the MatrixRTC group path, `false` forces 1:1,
	 * `undefined` lets the CallManager count the room's members.
	 */
	isGroup?: boolean;
	/**
	 * #2170: what the call room is called, which is the call's title. Leave it
	 * out and the CallManager calls it "Anruf". Resolve it with
	 * `callRoomName(session)`.
	 */
	roomName?: string;
	/** Injected so tests and stories never touch `window.alert`. */
	notify?: (message: string) => void;
	confirm?: (message: string) => boolean;
	/**
	 * The seam that makes "which room does this call go to" testable without
	 * loading matrix-js-sdk's webrtc stack. Production keeps the original
	 * lazy `require`.
	 */
	getCallManager?: () => {
		startCall: (
			roomId: string,
			isVideo: boolean,
			isGroup?: boolean,
			options?: {
				roomName?: string;
				notify?: (message: string) => void;
			}
		) => Promise<boolean>;
	};
	/** Starts the room-key share early (#2861); injected so tests need no client. */
	prepareEncryption?: (roomId: string) => void;
	/**
	 * Asked once the device permission is granted: whether the room still
	 * takes the call. The prompt can stay open for a while, and a live chat
	 * can end meanwhile (Frank, 12 Dec 2026). Leave it out and it does.
	 */
	isStillAllowed?: () => boolean;
}

// Loaded on demand, as in the original handler: the CallManager pulls in
// matrix-js-sdk's webrtc stack, which nothing else on a chat screen needs
// until somebody actually places a call.
const lazyCallManager = () =>
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	require('../../services/CallManager').callManager;

export const startRoomCall = async ({
	roomId,
	isVideo,
	requestCamera = isVideo,
	isGroup,
	roomName,
	notify = (message: string) => window.alert(message),
	confirm = (message: string) => window.confirm(message),
	getCallManager = lazyCallManager,
	prepareEncryption = prewarmRoomEncryption,
	isStillAllowed = () => true
}: StartRoomCallOptions): Promise<boolean> => {
	// Practice has no calls; the buttons are hidden, this is the backstop.
	if (isPracticeMode()) {
		return false;
	}
	try {
		if (!roomId) {
			notify('Cannot start call: No Matrix room found for this session');
			return false;
		}

		// 🍎 Safari iOS needs HTTPS for getUserMedia.
		if (window.location.protocol !== 'https:') {
			const httpsUrl = window.location.href.replace(
				'http://',
				'https://'
			);
			if (
				confirm(
					'Camera/microphone access requires HTTPS. Redirect to secure connection?'
				)
			) {
				window.location.href = httpsUrl;
			}
			return false;
		}

		// #2861: the call's first encrypted event waits for the room key to
		// reach every device in the room. Start that now, while the device
		// permission is asked and the call room is created.
		prepareEncryption(roomId);

		// Request the permissions synchronously with the click so mobile
		// browsers keep the user gesture, then release the device again:
		// the outgoing call runs through Element Call, which opens its own.
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				video: isVideo && requestCamera,
				audio: true
			});
			stopMediaStreamTracks(stream);
		} catch (mediaError) {
			notify(
				callMediaErrorMessage(
					mediaError instanceof Error ? mediaError : {}
				)
			);
			return false;
		}

		// The room stopped taking calls while the permission was asked.
		if (!isStillAllowed()) {
			return false;
		}

		// `true` only once the call is really started: a knock is let in on
		// that answer. The CallManager says why it did not start through
		// `notify`; only it knows whether a newer start replaced this one.
		const started = await getCallManager().startCall(
			roomId,
			isVideo,
			isGroup,
			{
				roomName,
				notify
			}
		);
		return started;
	} catch (error) {
		notify(
			`Call failed: ${error instanceof Error ? error.message : 'Unknown error'}`
		);
		return false;
	}
};
