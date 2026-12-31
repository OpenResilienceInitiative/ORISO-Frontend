/**
 * Host-side widget driver for the embedded Element Call.
 *
 * Why this exists
 * ---------------
 * Element Call used to be embedded as a plain iframe in *SPA mode*: we handed
 * it our `accessToken`, `userId` and — critically — our `deviceId` through the
 * URL, and it built its own Matrix client from them. Two consequences:
 *
 *  1. Element Call ran a second Matrix client on *our* device. Its
 *     `initRustCrypto()` could not work, because the host owns that device's
 *     crypto state. A crypto-less client in an encrypted room cannot do
 *     per-participant media encryption at all, which is why media E2EE was
 *     forced off.
 *  2. A bearer token in a URL query string leaks into history, referrers and
 *     any logging in between.
 *
 * In widget (matryoshka) mode Element Call has no Matrix client of its own. It
 * asks *us* to send and read events over `postMessage`, and we answer using the
 * host client — the one that already has crypto set up (see ADR-004). That
 * makes encrypted to-device messaging work, which is the channel the media keys
 * travel on, so `E2eeType.PER_PARTICIPANT` becomes possible.
 *
 * Scope
 * -----
 * This is deliberately a *purpose-built* driver, not a general one like Element
 * Web's. It serves exactly the capabilities Element Call asks for and denies
 * everything else — see `orisoWidgetCapabilities.ts`.
 */

import {
	Capability,
	type IOpenIDCredentials,
	type IOpenIDUpdate,
	type IWidgetApiErrorResponseDataDetails,
	IRoomEvent,
	ISendDelayedEventDetails,
	ISendEventDetails,
	ITurnServer,
	OpenIDRequestState,
	SimpleObservable,
	WidgetDriver
} from 'matrix-widget-api';
import {
	EventTimeline,
	MatrixClient,
	MatrixError,
	MatrixEvent
} from 'matrix-js-sdk';
import type { SendToDeviceContentMap } from 'matrix-js-sdk/lib/client';
import type { ToDeviceBatch } from 'matrix-js-sdk/lib/models/ToDeviceMessage';

import {
	ALLOWED_RECEIVE_ROOM_EVENT_TYPES,
	ALLOWED_RECEIVE_STATE_EVENT_TYPES,
	ALLOWED_ROOM_EVENT_TYPES,
	ALLOWED_SEND_STATE_EVENT_TYPES,
	ALLOWED_TO_DEVICE_EVENT_TYPES,
	isAllowedWidgetCapability
} from './orisoWidgetCapabilities';
import { deadlineSignal } from '../../../utils/mediaDeadline';

/**
 * To-device events that carry per-participant media keys. These may only ever
 * be sent through Olm, never through the plaintext queue.
 */
/** Matrix events carry more than the widget spec's shape; narrow it here. */
const toWidgetEvent = (event: MatrixEvent): IRoomEvent =>
	event.getEffectiveEvent() as unknown as IRoomEvent;

const isNonEmptyString = (value: unknown): value is string =>
	typeof value === 'string' && value.length > 0;

const isValidOpenIDToken = (token: unknown): token is IOpenIDCredentials => {
	if (!token || typeof token !== 'object') return false;

	const { access_token, token_type, matrix_server_name, expires_in } =
		token as Record<string, unknown>;

	return (
		isNonEmptyString(access_token) &&
		isNonEmptyString(token_type) &&
		isNonEmptyString(matrix_server_name) &&
		typeof expires_in === 'number' &&
		Number.isFinite(expires_in) &&
		expires_in > 0
	);
};

export class OrisoWidgetDriver extends WidgetDriver {
	public constructor(
		private client: MatrixClient,
		/**
		 * The call room. The driver is bound to a single room on purpose: a call
		 * widget has no business reading any other conversation, so every request
		 * that names a different room is refused rather than proxied.
		 */
		private readonly roomId: string
	) {
		super();
	}

	/**
	 * Hand the driver the client a token refresh put in place.
	 *
	 * The widget negotiated its capabilities with this channel once, after it
	 * loaded, and never does again for a document that is already running. So
	 * a running call keeps its channel and the channel keeps its driver; only
	 * the client underneath is replaced. Refused for another account or
	 * device: the call's MatrixRTC membership names this one.
	 */
	public setClient(client: MatrixClient): boolean {
		if (client === this.client) return true;
		if (
			client.getUserId() !== this.client.getUserId() ||
			client.getDeviceId() !== this.client.getDeviceId()
		) {
			return false;
		}
		this.client = client;
		return true;
	}

	/**
	 * Hands a Matrix error on with its type. Without it the widget reads only
	 * "Error updating delayed event" and takes a 404 (the server already sent
	 * our leave) or a 429 for a network error: it retries ten times in about a
	 * second, then ends the call with "Connection lost". With the type it
	 * schedules a new delayed event, or waits as long as the server asks.
	 */
	public processError(
		error: Error
	): IWidgetApiErrorResponseDataDetails | undefined {
		return error instanceof MatrixError
			? { matrix_api_error: error.asWidgetApiErrorData() }
			: undefined;
	}

	private assertRoom(roomId?: string | null): string {
		if (roomId && roomId !== this.roomId) {
			throw new Error(
				`Call widget requested room ${roomId} but is confined to ${this.roomId}`
			);
		}
		return this.roomId;
	}

	public async validateCapabilities(
		requested: Set<Capability>
	): Promise<Set<Capability>> {
		const granted = new Set<Capability>();
		const userId = this.client.getUserId();
		const deviceId = this.client.getDeviceId();
		if (!userId || !deviceId) return granted;
		requested.forEach((capability) => {
			if (
				isAllowedWidgetCapability(
					capability,
					userId,
					deviceId,
					this.roomId
				)
			) {
				granted.add(capability);
			} else {
				// eslint-disable-next-line no-console
				console.warn('[call] denied widget capability:', capability);
			}
		});
		return granted;
	}

	public askOpenID(observer: SimpleObservable<IOpenIDUpdate>): void {
		try {
			void this.client.getOpenIdToken().then(
				(token) =>
					observer.update(
						isValidOpenIDToken(token)
							? {
									state: OpenIDRequestState.Allowed,
									token
								}
							: { state: OpenIDRequestState.Blocked }
					),
				() => observer.update({ state: OpenIDRequestState.Blocked })
			);
		} catch {
			observer.update({ state: OpenIDRequestState.Blocked });
		}
	}

	public async sendEvent(
		eventType: string,
		content: unknown,
		stateKey: string | null = null,
		roomId: string | null = null
	): Promise<ISendEventDetails> {
		const targetRoom = this.assertRoom(roomId);
		const allowedTypes =
			stateKey === null
				? ALLOWED_ROOM_EVENT_TYPES
				: ALLOWED_SEND_STATE_EVENT_TYPES;
		if (!allowedTypes.has(eventType)) {
			throw new Error(`Call widget may not send ${eventType}`);
		}
		if (stateKey !== null) {
			const userId = this.client.getUserId();
			const deviceId = this.client.getDeviceId();
			const allowedStateKeys = new Set([
				userId,
				`_${userId}_${deviceId}_m.call`,
				`${userId}_${deviceId}_m.call`
			]);
			if (!userId || !deviceId || !allowedStateKeys.has(stateKey)) {
				throw new Error(
					'Call widget may only update its own MatrixRTC membership'
				);
			}
		}

		const response =
			stateKey === null
				? await this.client.sendEvent(
						targetRoom,
						eventType as any,
						content as any
					)
				: await this.client.sendStateEvent(
						targetRoom,
						eventType as any,
						content as any,
						stateKey
					);

		return { roomId: targetRoom, eventId: response.event_id };
	}

	/**
	 * Delayed events implement call-membership expiry: a client schedules its own
	 * "I have left" state event up front, so a participant that crashes or loses
	 * the network still disappears from the call instead of lingering forever.
	 */
	public async sendDelayedEvent(
		delay: number,
		eventType: string,
		content: unknown,
		stateKey: string | null = null,
		roomId: string | null = null
	): Promise<ISendDelayedEventDetails> {
		const targetRoom = this.assertRoom(roomId);
		const allowedTypes =
			stateKey === null
				? ALLOWED_ROOM_EVENT_TYPES
				: ALLOWED_SEND_STATE_EVENT_TYPES;
		if (!allowedTypes.has(eventType)) {
			throw new Error(`Call widget may not delay ${eventType}`);
		}
		if (stateKey !== null) {
			const userId = this.client.getUserId();
			const deviceId = this.client.getDeviceId();
			const allowedStateKeys = new Set([
				userId,
				`_${userId}_${deviceId}_m.call`,
				`${userId}_${deviceId}_m.call`
			]);
			if (!userId || !deviceId || !allowedStateKeys.has(stateKey)) {
				throw new Error(
					'Call widget may only delay its own MatrixRTC membership'
				);
			}
		}
		// matrix-widget-api >= 1.20 passes no parent delay id: scheduling with
		// `parent_delay_id` is no longer supported (MSC4140), so only `delay`.
		const delayOpts = { delay };

		const response =
			stateKey === null
				? await this.client._unstable_sendDelayedEvent(
						targetRoom,
						delayOpts,
						null,
						eventType as any,
						content as any
					)
				: await this.client._unstable_sendDelayedStateEvent(
						targetRoom,
						delayOpts,
						eventType as any,
						content as any,
						stateKey
					);

		return { roomId: targetRoom, delayId: response.delay_id };
	}

	/*
	 * matrix-widget-api >= 1.20 dispatches `update_delayed_event` to one method
	 * per action. The keepalive (`restart`) keeps the membership alive; `send`
	 * delivers the "I have left" event now on hang-up; `cancel` drops it.
	 */
	public async cancelScheduledDelayedEvent(delayId: string): Promise<void> {
		await this.client._unstable_cancelScheduledDelayedEvent(delayId);
	}

	public async restartScheduledDelayedEvent(delayId: string): Promise<void> {
		await this.client._unstable_restartScheduledDelayedEvent(delayId);
	}

	public async sendScheduledDelayedEvent(delayId: string): Promise<void> {
		await this.client._unstable_sendScheduledDelayedEvent(delayId);
	}

	/**
	 * The media-key channel. `encrypted` is honoured rather than ignored: when
	 * Element Call asks for an encrypted send we route through Olm, which is the
	 * whole point of running in widget mode. A crypto-less client would have to
	 * downgrade this to plaintext.
	 */
	public async sendToDevice(
		eventType: string,
		encrypted: boolean,
		contentMap: { [userId: string]: { [deviceId: string]: object } }
	): Promise<void> {
		// These refusals are correct, but they abort media key distribution, and
		// the widget surfaces nothing for it — the call connects and stays
		// silent (ElementCall#35). Say so in the host log before throwing.
		if (!ALLOWED_TO_DEVICE_EVENT_TYPES.has(eventType)) {
			console.warn(
				'[call] refusing to-device send of disallowed type:',
				eventType
			);
			throw new Error(`Call widget may not send ${eventType} to devices`);
		}
		if (!encrypted) {
			console.error(
				'[call] refusing to send',
				eventType,
				'unencrypted — media keys are not distributed, so the call will',
				'connect without audio or video'
			);
			throw new Error(
				`Refusing to send ${eventType} unencrypted: call keys must never ` +
					'travel in plaintext.'
			);
		}

		const crypto = this.client.getCrypto();
		if (!crypto) {
			console.error(
				'[call] refusing to send',
				eventType,
				'— host client has no crypto, so media keys cannot be distributed'
			);
			throw new Error(
				'Refusing to send call keys: host client has no crypto. ' +
					'Encrypted calls require an initialised crypto stack (ADR-004).'
			);
		}

		// `encryptToDeviceMessages` takes one payload for a set of devices, so
		// group the map by payload identity rather than sending per device.
		const byPayload = new Map<
			string,
			{ devices: { userId: string; deviceId: string }[]; payload: object }
		>();
		Object.entries(contentMap).forEach(([userId, byDevice]) => {
			Object.entries(byDevice).forEach(([deviceId, payload]) => {
				const key = JSON.stringify(payload);
				const existing = byPayload.get(key);
				if (existing) {
					existing.devices.push({ userId, deviceId });
				} else {
					byPayload.set(key, {
						devices: [{ userId, deviceId }],
						payload
					});
				}
			});
		});

		await Promise.all(
			Array.from(byPayload.values()).map(async ({ devices, payload }) => {
				const batch = await crypto.encryptToDeviceMessages(
					eventType,
					devices,
					payload as any
				);
				await this.deliverNow(batch);
			})
		);
	}

	/**
	 * Puts an already encrypted batch on the wire immediately.
	 *
	 * `MatrixClient.encryptAndSendToDevice` is deliberately not used for media
	 * keys: it appends to the client-wide to-device queue, which sends one batch
	 * per HTTP request in strict order. The room-history key request puts one
	 * batch per peer device into that queue — hundreds on an account with many
	 * devices — and a call key behind them reached the peer 30-60 s late, so
	 * the peer's video stayed black (FE#1828). A call key is time-critical, so
	 * it skips the line. If the direct send fails it is handed to the queue,
	 * which retries with backoff, so a flaky connection loses nothing.
	 */
	private async deliverNow(batch: ToDeviceBatch): Promise<void> {
		if (batch.batch.length === 0) return;

		const contentMap: SendToDeviceContentMap = new Map();
		batch.batch.forEach(({ userId, deviceId, payload }) => {
			const byDevice = contentMap.get(userId) ?? new Map();
			byDevice.set(deviceId, payload);
			contentMap.set(userId, byDevice);
		});

		try {
			await this.client.sendToDevice(batch.eventType, contentMap);
		} catch (error) {
			console.warn(
				'[call] direct to-device send failed, queueing for retry:',
				error
			);
			await this.client.queueToDevice(batch);
		}
	}

	public async readRoomEvents(
		eventType: string,
		msgtype: string | undefined,
		limit: number,
		roomIds: string[] | null = null,
		since?: string
	): Promise<IRoomEvent[]> {
		const targetRoom = this.assertRoom(roomIds?.[0] ?? null);
		if (!ALLOWED_RECEIVE_ROOM_EVENT_TYPES.has(eventType)) return [];
		return this.readRoomTimeline(
			targetRoom,
			eventType,
			msgtype,
			undefined,
			limit,
			since
		);
	}

	public async readRoomTimeline(
		roomId: string,
		eventType: string,
		msgtype: string | undefined,
		stateKey: string | undefined,
		limit: number,
		since: string | undefined
	): Promise<IRoomEvent[]> {
		const targetRoom = this.assertRoom(roomId);
		// Reads use the wider set: the widget may read an identity it may not
		// send. Sends above keep `ALLOWED_ROOM_EVENT_TYPES`.
		if (!ALLOWED_RECEIVE_ROOM_EVENT_TYPES.has(eventType)) return [];
		const room = this.client.getRoom(targetRoom);
		if (!room) return [];

		const events = room
			.getLiveTimeline()
			.getEvents()
			.filter((event) => {
				if (event.getType() !== eventType) return false;
				if (msgtype && event.getContent().msgtype !== msgtype)
					return false;
				if (stateKey !== undefined && event.getStateKey() !== stateKey)
					return false;
				return true;
			});

		// `since` is an event id: everything strictly after it, newest last.
		const sinceIndex = since
			? events.findIndex((event) => event.getId() === since)
			: -1;
		const window =
			sinceIndex === -1 ? events : events.slice(sinceIndex + 1);

		// A limit of 0 means "no limit" per the widget spec.
		const limited = limit > 0 ? window.slice(-limit) : window;
		return limited.map(toWidgetEvent);
	}

	public async readStateEvents(
		eventType: string,
		stateKey: string | undefined,
		limit: number,
		roomIds: string[] | null = null
	): Promise<IRoomEvent[]> {
		this.assertRoom(roomIds?.[0] ?? null);
		if (!ALLOWED_RECEIVE_STATE_EVENT_TYPES.has(eventType)) return [];
		return this.readRoomState(this.roomId, eventType, stateKey).then(
			(events) => (limit > 0 ? events.slice(0, limit) : events)
		);
	}

	public async readRoomState(
		roomId: string,
		eventType: string,
		stateKey: string | undefined
	): Promise<IRoomEvent[]> {
		const targetRoom = this.assertRoom(roomId);
		if (!ALLOWED_RECEIVE_STATE_EVENT_TYPES.has(eventType)) return [];
		const room = this.client.getRoom(targetRoom);
		if (!room) return [];

		const currentState = room
			.getLiveTimeline()
			.getState(EventTimeline.FORWARDS);
		if (!currentState) return [];

		const events =
			stateKey === undefined
				? currentState.getStateEvents(eventType)
				: [currentState.getStateEvents(eventType, stateKey)].filter(
						(event): event is MatrixEvent => Boolean(event)
					);

		return (Array.isArray(events) ? events : []).map(toWidgetEvent);
	}

	/**
	 * True when `mxcUri` is an avatar that this call room legitimately shows:
	 * the room's own avatar, or the avatar of one of its members.
	 *
	 * This is the whole reason we can afford to answer media requests at all.
	 * Media on a homeserver is not room-scoped — anyone holding an `mxc://` URI
	 * that the *host* user may read can fetch it, including attachments from
	 * unrelated conversations. A general `downloadFile` would therefore turn the
	 * call iframe into a read primitive for every file the counsellor can see.
	 * Confining it to the avatars already rendered in this call keeps the widget
	 * to data it can observe anyway through the `m.room.member` state it is
	 * granted.
	 */
	private isCallRoomAvatar(mxcUri: string): boolean {
		const room = this.client.getRoom(this.roomId);
		if (!room) return false;

		if (room.getMxcAvatarUrl() === mxcUri) return true;

		const currentState = room
			.getLiveTimeline()
			.getState(EventTimeline.FORWARDS);
		if (!currentState) return false;

		return currentState
			.getStateEvents('m.room.member')
			.some((event) => event.getContent()?.avatar_url === mxcUri);
	}

	/**
	 * MSC4039 `org.matrix.msc4039.download_file`.
	 *
	 * The widget has no Matrix login of its own — `createRoomWidgetClient` is
	 * given no access token — so once the homeserver enforces authenticated
	 * media it cannot fetch a participant avatar itself. There is no widget API
	 * action for a *thumbnail* (MSC4039's request carries only `content_uri`),
	 * so this returns the original file and the widget scales it down.
	 *
	 * We fetch with the host's own credentials against
	 * `/_matrix/client/v1/media/download`. The token never crosses the iframe
	 * boundary, and the legacy unauthenticated endpoint is never used.
	 */
	public async downloadFile(
		contentUri: string
	): Promise<{ file: XMLHttpRequestBodyInit }> {
		if (
			typeof contentUri !== 'string' ||
			!contentUri.startsWith('mxc://')
		) {
			throw new Error('Call widget may only download mxc:// media');
		}
		if (!this.isCallRoomAvatar(contentUri)) {
			throw new Error(
				'Call widget may only download avatars of its own call room'
			);
		}

		const token = this.client.getAccessToken();
		if (!token) {
			throw new Error('Host client has no access token for media');
		}

		// No width/height: this resolves to the authenticated *download*
		// endpoint, which is what MSC4039 specifies. `allowDirectLinks` stays
		// false so a non-mxc src can never be fetched verbatim, and
		// `useAuthentication` is what selects /_matrix/client/v1/media over the
		// legacy unauthenticated /_matrix/media/v3 route.
		const url = this.client.mxcUrlToHttp(
			contentUri,
			undefined,
			undefined,
			undefined,
			false, // allowDirectLinks
			true, // allowRedirects
			true // useAuthentication
		);
		if (!url) {
			throw new Error(`Could not resolve media URL for ${contentUri}`);
		}

		const response = await fetch(url, {
			headers: { Authorization: `Bearer ${token}` },
			signal: deadlineSignal()
		});
		if (!response.ok) {
			throw new Error(
				`Authenticated media download failed with ${response.status}`
			);
		}
		return { file: await response.blob() };
	}

	/**
	 * TURN credentials come from the LiveKit SFU in our deployment, not from the
	 * homeserver, so there is nothing to hand over. Returning without yielding
	 * leaves the widget on its configured ICE servers.
	 */
	public async *getTurnServers(): AsyncGenerator<ITurnServer> {
		// eslint-disable-next-line no-empty-function
	}
}
