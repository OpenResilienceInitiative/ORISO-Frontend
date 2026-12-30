/**
 * Embeds Element Call as a Matrix *widget* rather than a standalone app.
 *
 * The hook returns the iframe URL to render and, once the iframe element is
 * handed to `attachIframe`, sets up the `postMessage` channel that lets the
 * widget drive our Matrix client. See `OrisoWidgetDriver` for why this replaced
 * the previous token-in-the-URL embedding.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
	ClientWidgetApi,
	type IWidgetApiRequest,
	type IWidgetApiRequestData,
	MatrixWidgetType,
	Widget
} from 'matrix-widget-api';
import {
	ClientEvent,
	EventTimeline,
	EventType,
	MatrixClient,
	MatrixEvent,
	RoomEvent,
	RoomStateEvent
} from 'matrix-js-sdk';

import { OrisoWidgetDriver } from './OrisoWidgetDriver';
import { callBrandParams } from './callBrand';
import { reportCallError } from './callErrorReport';
import { callLockName, holdCallLock } from './callTabLock';
import {
	ALLOWED_RECEIVE_ROOM_EVENT_TYPES,
	ALLOWED_RECEIVE_STATE_EVENT_TYPES,
	ALLOWED_TO_DEVICE_EVENT_TYPES
} from './orisoWidgetCapabilities';
import { useTenant } from '../../../globalState/provider/TenantProvider';
import { endpoints } from '../../../resources/scripts/endpoints';
import { getElementCallBaseUrl } from '../../../resources/scripts/runtimeConfig';
import { appConfig } from '../../../utils/appConfig';
import { callKeyRotationParams } from './callKeyRotation';

export interface ElementCallAppearance {
	theme: `${'light' | 'dark'}${'' | '-medium-contrast' | '-high-contrast'}`;
	fontScale?: number;
}

export interface ElementCallWidgetOptions {
	/** Effective display selection from the host, independent of call media. */
	appearance?: ElementCallAppearance;
	/** The Matrix room the call takes place in. */
	roomId: string | null;
	/** Video or audio-only — Element Call starts with the camera off for audio. */
	isVideo: boolean;
	/** Skip the lobby and join immediately (we already asked the user). */
	skipLobby?: boolean;
	/** Called when Element Call asks the host to close or reports a hangup. */
	onClose?: () => void;
	/** Keeps the floating host surface visible when Element Call requests it. */
	onAlwaysOnScreenChange?: (alwaysOnScreen: boolean) => void;
	/**
	 * Who knocks on this call and its "Anklopfen" setting
	 * (ORISO-ElementCall#109). Sent once the widget is ready and whenever it
	 * changes. Leave it out where nobody may see knocks (advice seekers).
	 */
	knockState?: OrisoKnockState | null;
	/**
	 * The person flipped "Anklopfen" in the call. Resolves with the stored
	 * setting; a rejection tells the call to flip back.
	 */
	onSetKnock?: (knock: boolean) => Promise<boolean>;
	/**
	 * How the call starts, from the pre-join check (ElementCall#116). On the
	 * widget URL, so it holds before the call creates any track. Keep it the
	 * same for the whole call: the URL is rebuilt from it on a token refresh,
	 * and a different URL navigates the running call.
	 */
	callStart?: ElementCallStart | null;
	/**
	 * Call design S2 (`orisoHostChrome=1`): the call draws minimise and full
	 * screen in its own header, and the host shows no window buttons of its
	 * own over it. The call asks for them with `org.oriso.call.window`.
	 */
	hostChrome?: boolean;
	/** The call's header asked the host window to minimise or toggle full screen. */
	onWindowCommand?: (command: OrisoWindowCommand) => void;
	/**
	 * What the host window is now, sent as `org.oriso.call.window_state` once
	 * the call is ready and again on every change, so its header button shows
	 * the right state.
	 */
	windowState?: OrisoWindowState | null;
	/**
	 * Call design S6b (`orisoCallType`): the kind of conversation, which
	 * picks the call's first view — `group` starts in the circle, `single`
	 * in the one-to-one view — whatever the head count at the start.
	 * Left off the URL when unknown. Read when the address is built and kept
	 * for the call room (see `hostContextPending`).
	 */
	callType?: OrisoCallType | null;
	/**
	 * `orisoTopic` (FE#2233): what the call's title calls the conversation —
	 * a 1:1's Beratungsthema in the app language, a group chat's own name.
	 * Left off the URL when `null`. Read when the address is built and kept
	 * for the call room.
	 */
	callTopic?: string | null;
	/**
	 * `lang` (FE#2233): the app's UI language (`i18n.language`), so the call
	 * does not follow the browser's. Left off the URL when unknown. Read when
	 * the address is built and kept for the call room: switching the app's
	 * language mid-call must not navigate the call.
	 */
	language?: string | null;
	/**
	 * The conversation behind `callType` and `callTopic` is still being
	 * looked up. The room is joined meanwhile; only the address waits, so it
	 * is built once, with the conversation's kind and topic, and never again
	 * because they arrived late.
	 */
	hostContextPending?: boolean;
	/**
	 * #2864 (b): the caller's invitation is not out yet. The call room is
	 * joined meanwhile; Element Call itself starts (its address is built)
	 * once this turns false, so the other person rings as early as before
	 * while the window already shows "Verbindet…".
	 */
	startPending?: boolean;
	/**
	 * Call design S8 (`orisoInvite=1`): this person may hand out a link to
	 * the running call, so the call shows "Link teilen". Only together with
	 * `onInviteLink`.
	 */
	invite?: boolean;
	/**
	 * `org.oriso.call.invite_link`: create or reuse the call's link. Resolves
	 * with its URL, or `null` when the call cannot be shared right now.
	 */
	onInviteLink?: () => Promise<string | null>;
	/**
	 * `org.oriso.call.invite_available` (UserService#1662): whether the call
	 * may still offer its link. `invite` is on the address, which is built
	 * once; this switches "Link teilen" and "Einladelink senden" off (and on
	 * again) in the running call without reloading it. Sent once the call is
	 * ready and on every change, only while `invite` offers a link.
	 */
	inviteAvailable?: boolean;
	/**
	 * `org.oriso.call.counsellors`: the Matrix ids of the conversation's
	 * counsellors, from the userservice. The call labels only these
	 * "Beratung"; a role in a call identity record can be faked. Sent once
	 * the call is ready and again whenever the list changes; `null` sends
	 * nothing.
	 */
	counsellors?: readonly string[] | null;
	/**
	 * `org.oriso.call.host_share`: whether this host draws its share button
	 * over the call right now. Sent once the call is ready and on every
	 * change, so the call keeps a place free for it only while it is there;
	 * `null` sends nothing.
	 */
	hostShareShown?: boolean | null;
	/**
	 * `org.oriso.call.host_share_place`: the call says where the share
	 * button goes — right of its ⋮ in a compact header, or the top left
	 * corner.
	 */
	onHostSharePlace?: (place: OrisoHostSharePlace) => void;
}

/** Where the host's share button goes over the call (`host_share_place`). */
export type OrisoHostSharePlace = 'header' | 'corner';

const isHostSharePlace = (place: unknown): place is OrisoHostSharePlace =>
	place === 'header' || place === 'corner';

/**
 * `orisoCallType` values (call design LEDGER, FE#2233): `single` for a 1:1
 * conversation, `circle` for a Gesprächskreis (ADR-006 `SELF_HELP`), `group`
 * for any other group. An Element Call that does not know `circle` yet
 * treats it as it treats an unknown value.
 */
export type OrisoCallType = 'single' | 'circle' | 'group';

/** `org.oriso.call.window` commands (call design LEDGER). */
export type OrisoWindowCommand = 'minimise' | 'toggle_fullscreen';

const isWindowCommand = (value: unknown): value is OrisoWindowCommand =>
	value === 'minimise' || value === 'toggle_fullscreen';

/** `org.oriso.call.window_state` payload (call design LEDGER). */
export interface OrisoWindowState {
	fullscreen: boolean;
}

/**
 * Element Call's start parameters for the pre-join choice
 * (ORISO-ElementCall#116, `docs/url-params.md` there). Left out, the call
 * starts as `callIntent` implies, on the browser's default devices.
 */
export interface ElementCallStart {
	/** `audioEnabled`: microphone on or off. */
	audioEnabled?: boolean;
	/** `videoEnabled`: camera on or off; `false` never captures the camera. */
	videoEnabled?: boolean;
	/** `audioInput`: the microphone, by label. Unknown: default + notice. */
	audioInput?: string;
	/** `videoInput`: the camera, by label. Two alike: the first. */
	videoInput?: string;
	/**
	 * `audioOutput`: the speaker, by label (ORISO-ElementCall#198). Absent:
	 * the browser's default output.
	 */
	audioOutput?: string;
	/**
	 * `backgroundBlur`: blur the camera background on or off
	 * (ORISO-ElementCall#198). Absent: Element Call keeps its own setting.
	 */
	backgroundBlur?: boolean;
}

/** The start parameters as URL entries, in a stable order. */
const callStartParams = (start: ElementCallStart | null | undefined) => {
	const params: Record<string, string> = {};
	if (start?.audioEnabled !== undefined)
		params.audioEnabled = String(start.audioEnabled);
	if (start?.videoEnabled !== undefined)
		params.videoEnabled = String(start.videoEnabled);
	if (start?.audioInput) params.audioInput = start.audioInput;
	if (start?.videoInput) params.videoInput = start.videoInput;
	if (start?.audioOutput) params.audioOutput = start.audioOutput;
	if (start?.backgroundBlur !== undefined)
		params.backgroundBlur = String(start.backgroundBlur);
	return params;
};

/** ORISO's own widget actions, as the fork names them (ORISO-ElementCall#109, `src/widget.ts`). */
export const ORISO_WIDGET_ACTIONS = {
	/** toWidget `{ waiting, knock }`; `knock: null` = no link, no switch. */
	knockState: 'org.oriso.call.knock_state',
	/** fromWidget `{ knock }`; always answered, with `error` when it did not land. */
	setKnock: 'org.oriso.call.set_knock',
	/** fromWidget `{ command }`, answered `{}` (call design S2). */
	window: 'org.oriso.call.window',
	/** toWidget `{ fullscreen }` (call design S2). */
	windowState: 'org.oriso.call.window_state',
	/** fromWidget `{}`, answered `{ url }` or `{ error }` (call design S8). */
	inviteLink: 'org.oriso.call.invite_link',
	/** toWidget `{ userIds }`, answered `{}` (call design S1). */
	counsellors: 'org.oriso.call.counsellors',
	/** toWidget `{ available }`, answered `{}` (UserService#1662). */
	inviteAvailable: 'org.oriso.call.invite_available',
	/**
	 * fromWidget `{ video }`, answered `{}` (#2793): `video` is true while
	 * anyone in the call, this person included, shows a camera picture or
	 * shares a screen. Sent once joined and again on every change.
	 */
	mediaState: 'org.oriso.call.media_state',
	/** toWidget `{ shown }`, answered `{}` (#211 review). */
	hostShare: 'org.oriso.call.host_share',
	/** fromWidget `{ place: 'header' | 'corner' }`, answered `{}`. */
	hostSharePlace: 'org.oriso.call.host_share_place'
} as const;

export interface OrisoKnockState {
	/** People waiting to join this call, >= 0. */
	waiting: number;
	/** The call link's "Anklopfen"; `null` when the call has no link to switch. */
	knock: boolean | null;
}

export interface ElementCallWidget {
	/** `null` until every precondition is met; render nothing before then. */
	url: string | null;
	/**
	 * True once the widget has negotiated its capabilities. Events fed before
	 * that are dropped by `ClientWidgetApi.feedEvent`, so anything the widget
	 * must see from before — this person's own identity — is sent again then.
	 */
	ready: boolean;
	/** Ref callback for the iframe. Pass `null` on unmount to tear down. */
	attachIframe: (iframe: HTMLIFrameElement | null) => void;
	/** Requests a clean MatrixRTC leave through the widget protocol. */
	hangup: () => Promise<void>;
	/** Set when the call cannot be embedded at all; surface it, do not swallow. */
	error: Error | null;
	/** Microphone and camera as the call last reported them; `null` before. */
	devices: CallDeviceState | null;
	/**
	 * Whether the call shows any picture (a camera or a screen share, anyone's),
	 * as the call last reported it (`org.oriso.call.media_state`); `null`
	 * until it does, or for a call that does not report it.
	 */
	media: CallMediaState | null;
	/** Asks the call to switch the microphone or camera (`io.element.device_mute`). */
	setDevices: (
		change: Partial<CallDeviceState>
	) => Promise<CallDeviceState | null>;
}

/** The call's own report of its devices, as Element Call sends it. */
export interface CallDeviceState {
	audio_enabled: boolean;
	video_enabled: boolean;
}

/** The call's report of what it shows (#2793). */
export interface CallMediaState {
	/** Someone's camera is on, or someone shares a screen. */
	video: boolean;
}

/** `{ video }` from the call, or `null` when it is not a yes or no. */
const mediaStateOf = (data: IWidgetApiRequestData): CallMediaState | null => {
	const video = data?.video;
	return video === true || video === false ? { video } : null;
};

const deviceStateOf = (data: unknown): CallDeviceState | null => {
	const value = data as Partial<CallDeviceState> | null;
	return typeof value?.audio_enabled === 'boolean' &&
		typeof value.video_enabled === 'boolean'
		? {
				audio_enabled: value.audio_enabled,
				video_enabled: value.video_enabled
			}
		: null;
};

const widgetIdForRoom = async (
	roomId: string,
	instanceNonce: string
): Promise<string> => {
	const digest = await globalThis.crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(`${roomId}\u0000${instanceNonce}`)
	);
	return `oriso-call-${Array.from(new Uint8Array(digest))
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('')}`;
};

const fragmentParams = (url: string): URLSearchParams => {
	const hash = new URL(url).hash;
	const queryStart = hash.indexOf('?');
	return new URLSearchParams(queryStart === -1 ? '' : hash.slice(queryStart));
};

/**
 * Navigate a call iframe to a blank document so the browser releases the camera
 * and microphone it holds.
 *
 * Removing the element from the DOM is not reliable enough on its own: the
 * capture indicator can stay lit after a call ends, which on a counselling
 * platform reads to the person on the other side as still being watched.
 */
const releaseIframeDevices = (iframe: HTMLIFrameElement | null): void => {
	if (!iframe) return;
	try {
		iframe.src = 'about:blank';
	} catch {
		/* the iframe may already be detached; the devices go with it */
	}
};

export class CallRoomMembershipTimeoutError extends Error {
	readonly name = 'CallRoomMembershipTimeoutError';
}

/** Another tab of this browser is in a call as the same Matrix device. */
export class CallOpenInAnotherTabError extends Error {
	readonly name = 'CallOpenInAnotherTabError';
}

const waitForWidgetRoomMembership = (
	client: MatrixClient,
	roomId: string,
	userId: string,
	signal: AbortSignal
): Promise<void> => {
	const isReady = () => {
		const room = client.getRoom(roomId);
		if (room?.getMyMembership() !== 'join') return false;

		// The widget receives this state event from OrisoWidgetDriver. The
		// local Room can exist before its joined state is available to read.
		return (
			room
				.getLiveTimeline()
				.getState(EventTimeline.FORWARDS)
				?.getStateEvents(EventType.RoomMember, userId)
				?.getContent().membership === 'join'
		);
	};

	if (signal.aborted) return Promise.reject(signal.reason);
	if (isReady()) return Promise.resolve();

	return new Promise((resolve, reject) => {
		const cleanup = () => {
			clearTimeout(timeout);
			client.off(ClientEvent.Room, check);
			client.off(RoomEvent.MyMembership, check);
			client.off(RoomStateEvent.Events, check);
			signal.removeEventListener('abort', abort);
		};
		const check = () => {
			if (!isReady()) return;
			cleanup();
			resolve();
		};
		const abort = () => {
			cleanup();
			reject(signal.reason);
		};
		const timeout = setTimeout(() => {
			cleanup();
			reject(
				new CallRoomMembershipTimeoutError(
					'Matrix did not sync the call room membership.'
				)
			);
		}, 20_000);

		client.on(ClientEvent.Room, check);
		client.on(RoomEvent.MyMembership, check);
		client.on(RoomStateEvent.Events, check);
		signal.addEventListener('abort', abort, { once: true });
		check();
	});
};

const sendWindowState = (api: ClientWidgetApi, state: OrisoWindowState) => {
	void api.transport
		.send(ORISO_WIDGET_ACTIONS.windowState, {
			fullscreen: state.fullscreen
		})
		.catch(() => {
			/* an older call without its own window buttons, or it went away */
		});
};

const sendCounsellors = (api: ClientWidgetApi, userIds: string[]) => {
	void api.transport
		.send(ORISO_WIDGET_ACTIONS.counsellors, { userIds })
		.catch(() => {
			/* an older call that labels nobody, or it went away */
		});
};

const sendInviteAvailable = (api: ClientWidgetApi, available: boolean) => {
	void api.transport
		.send(ORISO_WIDGET_ACTIONS.inviteAvailable, { available })
		.catch(() => {
			/* an older call that keeps its link entries, or it went away */
		});
};

const sendHostShare = (api: ClientWidgetApi, shown: boolean) => {
	void api.transport
		.send(ORISO_WIDGET_ACTIONS.hostShare, { shown })
		.catch(() => {
			/* an older call that keeps the corner free, or it went away */
		});
};

const sendKnockState = (api: ClientWidgetApi, state: OrisoKnockState) => {
	void api.transport
		.send(ORISO_WIDGET_ACTIONS.knockState, {
			waiting: Math.max(0, Math.floor(state.waiting)),
			knock: state.knock
		})
		.catch(() => {
			/* an older call without the knock switch, or it went away */
		});
};

/**
 * The call's appearance: the person's own scheme, contrast and text size,
 * for every call alike — 1:1, Kreis and group, audio and video
 * (FE#1134, Frank 30 Nov: a dark 1:1 beside a light group call). The
 * conversation type and the call intent decide the arrangement inside the
 * call, never its scheme. Pinned on the URL even without a selection, so
 * Element Call's own default can never restyle the call (FE#900).
 * Someone without a selection — a guest from a shared link — gets their
 * device's light or dark (Frank, 30 Nov), and light where the device
 * says nothing.
 */
const deviceScheme = (): ElementCallAppearance['theme'] =>
	typeof window !== 'undefined' &&
	window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
		? 'dark'
		: 'light';

export const callAppearance = (
	appearance: ElementCallAppearance | undefined
) => {
	const scale = appearance?.fontScale;
	return {
		name: appearance?.theme ?? deviceScheme(),
		fontScale:
			scale !== undefined && scale >= 0.5 && scale <= 3
				? scale
				: undefined
	};
};

export const useElementCallWidget = (
	client: MatrixClient | null,
	{
		roomId,
		isVideo,
		appearance,
		skipLobby = true,
		onClose,
		onAlwaysOnScreenChange,
		knockState = null,
		onSetKnock,
		callStart = null,
		hostChrome = false,
		onWindowCommand,
		windowState = null,
		callType = null,
		callTopic = null,
		language = null,
		hostContextPending = false,
		startPending = false,
		invite = false,
		onInviteLink,
		inviteAvailable = true,
		counsellors = null,
		hostShareShown = null,
		onHostSharePlace
	}: ElementCallWidgetOptions
): ElementCallWidget => {
	// By value: an equal choice in a new object must not rebuild the URL.
	const callStartQuery = new URLSearchParams(
		callStartParams(callStart)
	).toString();
	const [error, setError] = useState<Error | null>(null);
	const [url, setUrl] = useState<string | null>(null);
	const [ready, setReady] = useState(false);
	const [devices, setDeviceState] = useState<CallDeviceState | null>(null);
	const [media, setMediaState] = useState<CallMediaState | null>(null);
	const apiRef = useRef<ClientWidgetApi | null>(null);
	const readyApiRef = useRef<ClientWidgetApi | null>(null);
	const driverRef = useRef<OrisoWidgetDriver | null>(null);
	const attachedIframeRef = useRef<HTMLIFrameElement | null>(null);
	const instanceNonceRef = useRef(globalThis.crypto.randomUUID());
	const messageGuardRef = useRef<
		((event: MessageEvent<unknown>) => void) | null
	>(null);
	// Read inside the widget's action handlers, which outlive a render.
	const knockStateRef = useRef<OrisoKnockState | null>(knockState);
	knockStateRef.current = knockState;
	const onSetKnockRef = useRef(onSetKnock);
	onSetKnockRef.current = onSetKnock;
	const onWindowCommandRef = useRef(onWindowCommand);
	onWindowCommandRef.current = onWindowCommand;
	const onInviteLinkRef = useRef(onInviteLink);
	onInviteLinkRef.current = onInviteLink;
	const onHostSharePlaceRef = useRef(onHostSharePlace);
	onHostSharePlaceRef.current = onHostSharePlace;
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	const onAlwaysOnScreenChangeRef = useRef(onAlwaysOnScreenChange);
	onAlwaysOnScreenChangeRef.current = onAlwaysOnScreenChange;
	// What the open channel was set up for; it stays valid while these hold.
	const channelRef = useRef<{
		iframe: HTMLIFrameElement;
		roomId: string;
		url: string;
	} | null>(null);
	// Without somebody to make the link, the call must not offer one.
	const offersInvite = invite && !!onInviteLink;
	// The Träger's brand is read when the URL is built, not watched: a tenant
	// that resolves again or changes later must not rebuild the address of a
	// running call (the effect below blanks the URL and would navigate it).
	const tenant = useTenant();
	const tenantRef = useRef(tenant);
	tenantRef.current = tenant;
	// Frozen per call room: a token refresh hands the effect below a new
	// client and rebuilds the URL, and a brand read afresh then (the tenant
	// resolved meanwhile, or its colours changed) would navigate the call.
	const brandRef = useRef<{
		roomId: string;
		params: Record<string, string>;
	} | null>(null);
	// The same for the conversation's kind, its topic and the app language
	// (FE#2233): read when the address is first built for a room, so a
	// language switch or a late lookup never navigates a running call. Let go
	// once there is no call room, so the next call starts from what is
	// current — even in the same room.
	const hostContext = {
		callType,
		callTopic,
		language,
		appearance: callAppearance(appearance)
	};
	const hostContextRef = useRef(hostContext);
	hostContextRef.current = hostContext;
	const frozenHostContextRef = useRef<{
		roomId: string;
		context: typeof hostContext;
	} | null>(null);

	// FE#3128: fixed per call room for the same reason. A change by the admin
	// is meant for the next call, never for the one that is running.
	const frozenKeyRotationRef = useRef<{
		roomId: string;
		params: ReturnType<typeof callKeyRotationParams>;
	} | null>(null);

	// A widget client cannot join rooms. Gate iframe creation on the host's
	// membership so Element Call never starts against an invited/unknown room.
	useEffect(() => {
		const preparation = new AbortController();
		const { signal } = preparation;
		setUrl(null);
		// `ready` belongs to the channel (closeChannel resets it): a running
		// call keeps its channel through the client refresh that lands here.
		setError(null);

		if (!roomId) {
			frozenHostContextRef.current = null;
			frozenKeyRotationRef.current = null;
		}
		if (!client || !roomId) return undefined;
		const lockUser = client.getUserId();
		const lockDevice = client.getDeviceId();
		const callLock =
			lockUser && lockDevice
				? holdCallLock(callLockName(lockUser, lockDevice))
				: null;

		const hostContextFor = (room: string) => {
			if (frozenHostContextRef.current?.roomId !== room) {
				frozenHostContextRef.current = {
					roomId: room,
					context: { ...hostContextRef.current }
				};
			}
			return frozenHostContextRef.current.context;
		};

		const keyRotationFor = (room: string) => {
			if (frozenKeyRotationRef.current?.roomId !== room) {
				frozenKeyRotationRef.current = {
					roomId: room,
					params: callKeyRotationParams()
				};
			}
			return frozenKeyRotationRef.current.params;
		};

		const brandFor = (room: string) => {
			if (brandRef.current?.roomId !== room) {
				brandRef.current = {
					roomId: room,
					params: callBrandParams(
						tenantRef.current,
						endpoints.tenantServiceBase
					)
				};
			}
			return brandRef.current.params;
		};

		const prepare = async () => {
			try {
				const configuredBaseUrl = getElementCallBaseUrl();
				if (!configuredBaseUrl) {
					throw new Error(
						'REACT_APP_ELEMENT_CALL_BASE_URL is not set — cannot embed the call.'
					);
				}

				const elementCallUrl = new URL(
					'/room',
					new URL(configuredBaseUrl)
				);
				const userId = client.getUserId();
				const deviceId = client.getDeviceId();
				const baseUrl = client.getHomeserverUrl();
				if (!userId || !deviceId || !baseUrl) {
					throw new Error(
						'Matrix session incomplete — cannot embed the call.'
					);
				}

				if (client.getRoom(roomId)?.getMyMembership() !== 'join') {
					await client.joinRoom(roomId);
				}
				if (signal.aborted) return;
				await waitForWidgetRoomMembership(
					client,
					roomId,
					userId,
					signal
				);
				if (signal.aborted) return;
				// Before the widget exists: a refused tab never joins the call.
				if (callLock && !(await callLock.granted)) {
					throw new CallOpenInAnotherTabError(
						'This call is already open in another tab.'
					);
				}
				if (signal.aborted) return;

				const widgetId = await widgetIdForRoom(
					roomId,
					instanceNonceRef.current
				);
				if (signal.aborted) return;
				// Prepared, but the conversation's kind and topic are still
				// on their way, or the caller's invitation is not out yet
				// (#2864 b): this effect runs again when they are.
				if (hostContextPending || startPending) return;
				const keyRotationParams = await keyRotationFor(roomId);
				if (signal.aborted) return;
				const host = hostContextFor(roomId);
				elementCallUrl.hash = `?${new URLSearchParams({
					widgetId,
					parentUrl: window.location.origin,
					roomId,
					userId,
					deviceId,
					baseUrl,
					confineToRoom: 'true',
					header: 'none',
					// Ask for the ORISO design explicitly. The call must not
					// infer it from `parentUrl`: that is the generic widget
					// parameter every embedded Element Call carries, so a plain
					// Element Web embedding of the same build would otherwise
					// get our grove, our backdrop and our animals.
					orisoDesign: 'true',
					theme: host.appearance.name,
					...(host.appearance.fontScale === undefined
						? {}
						: { fontScale: String(host.appearance.fontScale) }),
					skipLobby: String(skipLobby),
					// Per-participant media E2EE is the ADR-018 default. Element
					// Call only encrypts LiveKit media when the host asks for it
					// (the host owns the Olm path that distributes media keys).
					// Kill-switch: releaseToggles.enableCallMediaE2EE === false.
					...(appConfig?.releaseToggles?.enableCallMediaE2EE === false
						? {}
						: { perParticipantE2EE: 'true' }),
					// FE#3128: the platform's choice for when keys change.
					...keyRotationParams,
					// The counselling centre's backdrop, if it set one. Left off
					// the URL entirely when it did not, so the call falls back
					// to the handoff's default rather than to an empty string.
					...(appConfig?.calls?.atmosphere
						? { orisoAtmosphere: appConfig.calls.atmosphere }
						: {}),
					// Call design S2: the call owns the window buttons.
					...(hostChrome ? { orisoHostChrome: '1' } : {}),
					// Call design S6b: the conversation's kind, not its size.
					...(host.callType ? { orisoCallType: host.callType } : {}),
					// FE#2233: the call's title names the topic (1:1) or the chat (group).
					...(host.callTopic ? { orisoTopic: host.callTopic } : {}),
					// Call design S8: "Link teilen" in the call's header.
					...(offersInvite ? { orisoInvite: '1' } : {}),
					intent: 'start_call',
					callIntent: isVideo ? 'video' : 'audio',
					// The pre-join choice (ElementCall#116): on/off and the
					// devices by label, read before any track exists.
					...Object.fromEntries(new URLSearchParams(callStartQuery)),
					// The Träger's colours and logo (#2188), appended so every
					// parameter above keeps its place. Left off the address
					// where the Träger has set nothing the call may use.
					...brandFor(roomId),
					// FE#2233: the app's language, not the browser's. Element
					// Call reads `lang` from the fragment.
					...(host.language ? { lang: host.language } : {})
				}).toString()}`;

				setUrl(elementCallUrl.toString());
			} catch (err) {
				if (!signal.aborted) setError(err as Error);
			}
		};

		void prepare();
		return () => {
			preparation.abort();
			callLock?.release();
		};
	}, [
		client,
		roomId,
		isVideo,
		skipLobby,
		callStartQuery,
		hostChrome,
		hostContextPending,
		startPending,
		offersInvite
	]);

	// Tear the channel down — leaking a ClientWidgetApi keeps a postMessage
	// listener alive against a dead iframe.
	const closeChannel = useCallback(() => {
		readyApiRef.current = null;
		channelRef.current = null;
		setReady(false);
		if (apiRef.current) {
			apiRef.current.stop();
			apiRef.current = null;
			driverRef.current = null;
		}
		if (messageGuardRef.current) {
			window.removeEventListener(
				'message',
				messageGuardRef.current,
				true
			);
			messageGuardRef.current = null;
		}
	}, []);

	const attachIframe = useCallback(
		(iframe: HTMLIFrameElement | null) => {
			/*
			 * The same running iframe keeps its channel.
			 *
			 * React re-attaches the same node whenever this callback's identity
			 * changes, and a token refresh changes it twice: a new `client`, and
			 * `url` blanked while it is rebuilt. Element Call negotiates its
			 * capabilities once, after content_loaded, and never again for a
			 * document that is already running. A fresh ClientWidgetApi on that
			 * node therefore had none: the keepalive of the call's delayed leave
			 * event went unanswered, then got "Missing capability", and MatrixRTC
			 * ended the call — "Verbindung verloren" (Frank on Dev, 1 Dec).
			 *
			 * Only with a client, though. A refresh swaps the SDK before it
			 * announces the new one and never hands this hook null; null means
			 * the session ended (sign-out, failed start), and a channel kept then
			 * would go on sending through the removed session.
			 */
			const channel = channelRef.current;
			if (
				iframe &&
				channel &&
				apiRef.current &&
				channel.iframe === iframe &&
				channel.roomId === roomId &&
				(url === null || channel.url === url) &&
				client &&
				driverRef.current?.setClient(client) !== false
			) {
				attachedIframeRef.current = iframe;
				return;
			}
			if (!iframe && channel && apiRef.current) {
				// Possibly only a ref replacement: React hands the same node to the
				// new callback within this commit. Close the channel only if the
				// node is still detached once that commit has ended.
				const detached = channel.iframe;
				attachedIframeRef.current = null;
				queueMicrotask(() => {
					if (attachedIframeRef.current === detached) return;
					if (channelRef.current === channel) closeChannel();
					releaseIframeDevices(detached);
				});
				return;
			}
			closeChannel();
			// Stopping the channel does not stop the call: the iframe document
			// keeps its camera and microphone tracks, so the capture indicator
			// stays lit after hanging up until the user reloads the page.
			// Navigating it away destroys that document and releases the
			// devices, whoever ended the call.
			//
			// Only when this iframe is really going away, though. React calls
			// the previous ref callback with null and the new one with the same
			// element whenever the callback's identity changes, so blanking
			// unconditionally would tear the media out of a live call.
			const previous = attachedIframeRef.current;
			if (previous && previous !== iframe) {
				if (iframe) {
					releaseIframeDevices(previous);
				} else {
					// A ref replacement is null -> same node within one React
					// commit. Only a node still detached after that commit ended
					// its call; blanking it sooner destroys a live widget.
					queueMicrotask(() => {
						if (attachedIframeRef.current !== previous) {
							releaseIframeDevices(previous);
						}
					});
				}
			}
			attachedIframeRef.current = null;

			if (!iframe) return;
			/*
			 * The node is still ours even when no channel can be opened for it
			 * yet, and recording that here is what keeps a live call alive.
			 *
			 * A token refresh gives this hook a new `client`, and the effect
			 * above answers by setting `url` to null for the moment it takes to
			 * rebuild it. That changes this callback's identity, so React
			 * detaches with null and re-attaches the SAME node — and the
			 * re-attachment used to return below without claiming the node.
			 * The microtask above then found nothing attached, concluded the
			 * iframe had gone, and navigated a running call to `about:blank`.
			 * The rebuilt URL is byte-identical for the same account, so
			 * nothing ever navigated it back; what followed was an origin
			 * mismatch and a closed call surface, from an ordinary refresh the
			 * user cannot see or avoid.
			 */
			attachedIframeRef.current = iframe;

			if (!client || !roomId || !url) return;

			const userId = client.getUserId();
			if (!userId) return;

			const expectedOrigin = new URL(url).origin;
			if (
				new URL(iframe.src, window.location.href).origin !==
				expectedOrigin
			) {
				setError(
					new Error(
						'Element Call iframe origin does not match the configured widget origin.'
					)
				);
				return;
			}

			const widgetId = fragmentParams(url).get('widgetId');
			if (!widgetId) {
				setError(new Error('Element Call widget id is missing.'));
				return;
			}
			const iframeWindow = iframe.contentWindow;
			const guardWidgetChannel = (event: MessageEvent<unknown>) => {
				const message = event.data as { widgetId?: unknown } | null;
				if (!message || message.widgetId !== widgetId) return;
				if (
					event.origin !== expectedOrigin ||
					event.source !== iframeWindow
				) {
					event.stopImmediatePropagation();
				}
			};
			// matrix-widget-api 1.13's strictOriginCheck compares with the host
			// origin and therefore rejects a legitimate cross-origin widget. A
			// capture-phase guard gives this channel the correct two-part
			// boundary: configured origin plus the mounted iframe window.
			window.addEventListener('message', guardWidgetChannel, true);
			messageGuardRef.current = guardWidgetChannel;

			const driver = new OrisoWidgetDriver(client, roomId);
			const widget = new Widget({
				id: widgetId,
				creatorUserId: userId,
				type: MatrixWidgetType.Custom,
				url,
				waitForIframeLoad: false
			});

			driverRef.current = driver;
			// Already recorded above; repeated here so the channel setup
			// reads as a whole.
			attachedIframeRef.current = iframe;
			const api = new ClientWidgetApi(widget, iframe, driver);
			apiRef.current = api;
			channelRef.current = { iframe, roomId, url };
			setReady(false);
			setDeviceState(null);
			setMediaState(null);
			api.setViewedRoomId(roomId);

			api.on('ready', () => {
				if (apiRef.current !== api) return;
				readyApiRef.current = api;
				setReady(true);
			});

			const handleClose = (
				event: CustomEvent<IWidgetApiRequest>
			): void => {
				event.preventDefault();
				api.transport.reply(event.detail, {});
				onCloseRef.current?.();
			};
			api.on('action:im.vector.hangup', handleClose);
			api.on('action:io.element.close', handleClose);

			// The call ended on its error page. Report code and category so
			// a call that could not connect reaches SigNoz
			// (ORISO-Frontend#2926); the page stays until the person
			// closes it, which arrives as `io.element.close`.
			api.on(
				'action:org.oriso.call.error',
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					api.transport.reply(event.detail, {});
					reportCallError(event.detail.data);
				}
			);

			api.on(
				'action:io.element.device_mute',
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					// The call reports every change; the minimized dock shows it.
					const reported = deviceStateOf(event.detail.data);
					if (reported && apiRef.current === api)
						setDeviceState(reported);
					api.transport.reply(event.detail, event.detail.data);
				}
			);
			// #2793: whether anyone shows a picture; the phone's floating
			// panel stays a compact strip without one.
			api.on(
				`action:${ORISO_WIDGET_ACTIONS.mediaState}`,
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					const reported = mediaStateOf(event.detail.data);
					if (!reported) {
						api.transport.reply(event.detail, {
							error: { message: 'video must be a boolean' }
						});
						return;
					}
					if (apiRef.current === api) setMediaState(reported);
					api.transport.reply(event.detail, {});
				}
			);
			api.on(
				'action:set_always_on_screen',
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					const value = event.detail.data.value === true;
					onAlwaysOnScreenChangeRef.current?.(value);
					api.transport.reply(event.detail, { success: true });
				}
			);
			const acknowledgeLifecycleAction = (
				event: CustomEvent<IWidgetApiRequest>
			): void => {
				event.preventDefault();
				api.transport.reply(event.detail, {});
			};
			for (const action of [
				'io.element.join',
				'io.element.tile_layout',
				'io.element.spotlight_layout'
			]) {
				api.on(`action:${action}`, acknowledgeLifecycleAction);
			}

			// Call design S2: minimise and full screen from the call's header.
			api.on(
				`action:${ORISO_WIDGET_ACTIONS.window}`,
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					const command = (event.detail.data as { command?: unknown })
						?.command;
					const handler = onWindowCommandRef.current;
					if (!isWindowCommand(command) || !handler) {
						api.transport.reply(event.detail, {
							error: { message: 'Unknown window command' }
						});
						return;
					}
					handler(command);
					api.transport.reply(event.detail, {});
				}
			);

			// Where the call wants the host's share button (#211 review).
			api.on(
				`action:${ORISO_WIDGET_ACTIONS.hostSharePlace}`,
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					// SAFETY: `place` stays unknown; isHostSharePlace checks it below.
					const place = (event.detail.data as { place?: unknown })
						?.place;
					if (!isHostSharePlace(place)) {
						api.transport.reply(event.detail, {
							error: { message: 'Unknown share button place' }
						});
						return;
					}
					onHostSharePlaceRef.current?.(place);
					api.transport.reply(event.detail, {});
				}
			);

			// Call design S8: the call's link, made or reused by the host. The
			// person who opens it knocks and is let in as before.
			api.on(
				`action:${ORISO_WIDGET_ACTIONS.inviteLink}`,
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					const handler = onInviteLinkRef.current;
					const fail = (error: string) =>
						api.transport.reply(event.detail, { error });
					if (!handler) {
						fail('This call has no link to share');
						return;
					}
					handler().then(
						(url) =>
							url
								? api.transport.reply(event.detail, { url })
								: fail('The link could not be created'),
						() => fail('The link could not be created')
					);
				}
			);

			// "Anklopfen" belongs to the host's call link (ElementCall#109):
			// change it there, answer either way, then tell the call the truth.
			api.on(
				`action:${ORISO_WIDGET_ACTIONS.setKnock}`,
				(event: CustomEvent<IWidgetApiRequest>) => {
					event.preventDefault();
					const knock = (event.detail.data as { knock?: unknown })
						?.knock;
					const handler = onSetKnockRef.current;
					const fail = (message: string) =>
						api.transport.reply(event.detail, {
							error: { message }
						});
					if (typeof knock !== 'boolean') {
						fail('knock must be a boolean');
						return;
					}
					if (!handler || knockStateRef.current?.knock == null) {
						fail('This call has no link to switch');
						return;
					}
					handler(knock).then(
						(stored) => {
							api.transport.reply(event.detail, {});
							sendKnockState(api, {
								waiting: knockStateRef.current?.waiting ?? 0,
								knock: stored
							});
						},
						() => {
							fail('Anklopfen was not changed');
							const current = knockStateRef.current;
							if (current) sendKnockState(api, current);
						}
					);
				}
			);
		},
		[client, closeChannel, roomId, url]
	);

	// The call keeps the last state it got, so send only on a change — and
	// again to every newly ready widget.
	const knockWaiting = knockState?.waiting;
	const knockSetting = knockState?.knock;
	useEffect(() => {
		const api = apiRef.current;
		if (!ready || !api || knockWaiting === undefined) return;
		sendKnockState(api, {
			waiting: knockWaiting,
			knock: knockSetting ?? null
		});
	}, [ready, knockWaiting, knockSetting]);

	const windowFullscreen = windowState?.fullscreen;
	useEffect(() => {
		const api = apiRef.current;
		if (!ready || !api || windowFullscreen === undefined) return;
		sendWindowState(api, { fullscreen: windowFullscreen });
	}, [ready, windowFullscreen]);

	// The URL keeps the entry appearance for this room. The ready channel
	// carries the latest selection, including edits made during negotiation.
	const { name: liveTheme, fontScale: liveFontScale } =
		callAppearance(appearance);
	useEffect(() => {
		const api = apiRef.current;
		if (!ready || !api || readyApiRef.current !== api) return;
		void api
			.updateTheme({
				name: liveTheme,
				...(liveFontScale === undefined
					? {}
					: { fontScale: liveFontScale })
			})
			.catch(() => {
				/* the widget may close during capability negotiation */
			});
	}, [ready, liveTheme, liveFontScale]);

	// Not part of the address: the call switches its link entries live.
	useEffect(() => {
		const api = apiRef.current;
		if (!ready || !api || !offersInvite) return;
		sendInviteAvailable(api, inviteAvailable);
	}, [ready, offersInvite, inviteAvailable]);

	useEffect(() => {
		const api = apiRef.current;
		if (!ready || !api || hostShareShown === null) return;
		sendHostShare(api, hostShareShown);
	}, [ready, hostShareShown]);

	// By value: the same people in a new array are not a change.
	const counsellorsKey = counsellors ? JSON.stringify(counsellors) : null;
	useEffect(() => {
		const api = apiRef.current;
		if (!ready || !api || counsellorsKey === null) return;
		sendCounsellors(api, JSON.parse(counsellorsKey) as string[]);
	}, [ready, counsellorsKey]);

	const hangup = useCallback(async (): Promise<void> => {
		if (!apiRef.current) return;
		await apiRef.current.transport.send('im.vector.hangup', {});
	}, []);

	const setDevices = useCallback(
		async (
			change: Partial<CallDeviceState>
		): Promise<CallDeviceState | null> => {
			const api = apiRef.current;
			if (!api) return null;
			const reply = await api.transport.send('io.element.device_mute', {
				...change
			});
			const reported = deviceStateOf(reply);
			if (reported && apiRef.current === api) setDeviceState(reported);
			return reported;
		},
		[]
	);

	// Push room and to-device traffic into the widget. The widget API only
	// *answers* requests; anything the widget needs to observe has to be fed.
	useEffect(() => {
		if (!client || !roomId) return undefined;

		const pendingDecryptions = new Map<
			MatrixEvent,
			{
				listener: (event: MatrixEvent, error?: Error) => void;
				timeout: ReturnType<typeof setTimeout>;
			}
		>();
		const clearPendingDecryption = (event: MatrixEvent) => {
			const pending = pendingDecryptions.get(event);
			if (!pending) return;
			clearTimeout(pending.timeout);
			event.off('Event.decrypted' as any, pending.listener as any);
			pendingDecryptions.delete(event);
		};
		const feedAllowedRoomEvent = (event: MatrixEvent) => {
			if (event.getRoomId() !== roomId) return;
			// The RECEIVE set: this is the path that carries an identity into
			// the call, and identity is readable by the widget but not
			// writable by it, so the two sets differ by exactly that event.
			if (!ALLOWED_RECEIVE_ROOM_EVENT_TYPES.has(event.getType())) return;
			apiRef.current
				?.feedEvent(event.getEffectiveEvent() as never, roomId)
				.catch(() => {
					/* the widget may have gone away mid-call */
				});
		};
		const waitForSuccessfulDecryption = (event: MatrixEvent) => {
			if (pendingDecryptions.has(event)) return;

			const listener = (decryptedEvent: MatrixEvent, error?: Error) => {
				if (error || decryptedEvent.getType() === 'm.room.encrypted') {
					// Keep waiting: Megolm keys frequently arrive after the event,
					// and the SDK re-runs decryption when they do. Only report it,
					// so a call that stays silent is not silent in the log too.
					console.warn(
						'[call] call event still undecrypted, waiting for the key:',
						event.getId(),
						error?.message ?? 'no decryption error reported'
					);
					return;
				}
				clearPendingDecryption(event);
				feedAllowedRoomEvent(decryptedEvent);
			};
			const timeout = setTimeout(
				() => {
					// The widget never received this event. For
					// `io.element.call.encryption_keys` that means media stays
					// undecodable — the participant is connected but silent, with
					// nothing else in the UI to explain it (see ElementCall#35).
					console.error(
						'[call] dropping call event that never decrypted:',
						event.getId(),
						'in',
						event.getRoomId(),
						'— media keys carried by this event are lost'
					);
					clearPendingDecryption(event);
				},
				5 * 60 * 1000
			);
			pendingDecryptions.set(event, { listener, timeout });
			event.on('Event.decrypted' as any, listener as any);

			// Close the race where Rust Crypto finishes between the initial type
			// check and listener registration.
			if (event.getType() !== 'm.room.encrypted') listener(event);
		};
		const feedOrWaitForDecryption = (event: MatrixEvent) => {
			if (event.getRoomId() !== roomId) return;
			if (event.getType() === 'm.room.encrypted') {
				waitForSuccessfulDecryption(event);
				return;
			}
			feedAllowedRoomEvent(event);
		};

		const onTimeline = (
			event: MatrixEvent,
			_room: unknown,
			toStartOfTimeline: boolean | undefined
		) => {
			if (toStartOfTimeline) return; // backfill, not live
			feedOrWaitForDecryption(event);
		};

		const onLocalEchoUpdated = (event: MatrixEvent) => {
			feedOrWaitForDecryption(event);
		};

		const onStateEvent = (
			event: MatrixEvent,
			state: { roomId: string }
		) => {
			if (state.roomId !== roomId) return;
			if (!ALLOWED_RECEIVE_STATE_EVENT_TYPES.has(event.getType())) return;
			apiRef.current
				?.feedStateUpdate(event.getEffectiveEvent() as never)
				.catch(() => {
					/* see above */
				});
		};

		const onToDevice = (event: MatrixEvent) => {
			// The host client receives all to-device traffic, including device
			// verification and room-key material that has nothing to do with the
			// call. Forwarding it wholesale would hand that to a separate origin.
			if (!ALLOWED_TO_DEVICE_EVENT_TYPES.has(event.getType())) return;
			apiRef.current
				?.feedToDevice(
					event.getEffectiveEvent() as never,
					event.getWireType() === 'm.room.encrypted'
				)
				.catch(() => {
					/* see above */
				});
		};

		client.on(RoomEvent.Timeline, onTimeline);
		client.on(RoomEvent.LocalEchoUpdated, onLocalEchoUpdated);
		client.on(RoomStateEvent.Events, onStateEvent);
		client.on(ClientEvent.ToDeviceEvent, onToDevice);

		return () => {
			client.off(RoomEvent.Timeline, onTimeline);
			client.off(RoomEvent.LocalEchoUpdated, onLocalEchoUpdated);
			client.off(RoomStateEvent.Events, onStateEvent);
			client.off(ClientEvent.ToDeviceEvent, onToDevice);
			Array.from(pendingDecryptions.keys()).forEach(
				clearPendingDecryption
			);
		};
	}, [client, roomId]);

	useEffect(
		() => () => {
			apiRef.current?.stop();
			apiRef.current = null;
			releaseIframeDevices(attachedIframeRef.current);
			attachedIframeRef.current = null;
			if (messageGuardRef.current) {
				window.removeEventListener(
					'message',
					messageGuardRef.current,
					true
				);
				messageGuardRef.current = null;
			}
		},
		[]
	);

	return {
		url,
		ready,
		attachIframe,
		hangup,
		error,
		devices,
		media,
		setDevices
	};
};
