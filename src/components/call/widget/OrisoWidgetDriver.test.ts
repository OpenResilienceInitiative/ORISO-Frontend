import {
	OpenIDRequestState,
	SimpleObservable,
	type IOpenIDUpdate
} from 'matrix-widget-api';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { MatrixError, type MatrixClient } from 'matrix-js-sdk';

import { OrisoWidgetDriver } from './OrisoWidgetDriver';

const CALL_ROOM = '!call:oriso.example';
const OTHER_ROOM = '!counselling:oriso.example';

/**
 * Stand-in for Olm: wraps every payload in an `m.room.encrypted` envelope per
 * device, the same shape `CryptoApi.encryptToDeviceMessages` returns.
 */
const createCrypto = () => ({
	encryptToDeviceMessages: vi.fn(
		async (
			_eventType: string,
			devices: { userId: string; deviceId: string }[],
			payload: object
		) => ({
			eventType: 'm.room.encrypted',
			batch: devices.map(({ userId, deviceId }) => ({
				userId,
				deviceId,
				payload: { algorithm: 'olm', for: deviceId, inner: payload }
			}))
		})
	)
});

const createClient = (overrides: Partial<MatrixClient> = {}) =>
	({
		sendEvent: vi.fn().mockResolvedValue({ event_id: '$evt' }),
		sendStateEvent: vi.fn().mockResolvedValue({ event_id: '$state' }),
		queueToDevice: vi.fn().mockResolvedValue(undefined),
		sendToDevice: vi.fn().mockResolvedValue({}),
		encryptAndSendToDevice: vi.fn().mockResolvedValue(undefined),
		getCrypto: vi.fn().mockReturnValue(createCrypto()),
		getUserId: vi.fn().mockReturnValue('@user:oriso.example'),
		getDeviceId: vi.fn().mockReturnValue('ORISO_WEB_test'),
		getRoom: vi.fn().mockReturnValue(null),
		...overrides
	}) as unknown as MatrixClient;

describe('OrisoWidgetDriver', () => {
	let client: MatrixClient;
	let driver: OrisoWidgetDriver;

	beforeEach(() => {
		client = createClient();
		driver = new OrisoWidgetDriver(client, CALL_ROOM);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe('OpenID', () => {
		const validToken = {
			access_token: 'openid-token',
			token_type: 'Bearer',
			matrix_server_name: 'oriso.example',
			expires_in: 3600
		};

		it('allows the trusted call widget with the exact host token', async () => {
			const token = { ...validToken };
			const getOpenIdToken = vi.fn().mockResolvedValue(token);
			driver = new OrisoWidgetDriver(
				createClient({ getOpenIdToken }),
				CALL_ROOM
			);
			const updates: IOpenIDUpdate[] = [];

			driver.askOpenID(
				new SimpleObservable((update) => updates.push(update))
			);

			await vi.waitFor(() => expect(updates).toHaveLength(1));
			expect(getOpenIdToken).toHaveBeenCalledTimes(1);
			expect(updates).toEqual([
				{ state: OpenIDRequestState.Allowed, token }
			]);
			expect(updates[0].token).toBe(token);
		});

		it('blocks a rejected host request without exposing the rejection', async () => {
			const rejection = new Error('sensitive host failure');
			const getOpenIdToken = vi.fn().mockRejectedValue(rejection);
			driver = new OrisoWidgetDriver(
				createClient({ getOpenIdToken }),
				CALL_ROOM
			);
			const updates: IOpenIDUpdate[] = [];
			const consoleError = vi
				.spyOn(console, 'error')
				.mockImplementation(() => undefined);
			const consoleWarn = vi
				.spyOn(console, 'warn')
				.mockImplementation(() => undefined);
			const consoleLog = vi
				.spyOn(console, 'log')
				.mockImplementation(() => undefined);

			expect(() =>
				driver.askOpenID(
					new SimpleObservable((update) => updates.push(update))
				)
			).not.toThrow();

			await vi.waitFor(() => expect(updates).toHaveLength(1));
			expect(getOpenIdToken).toHaveBeenCalledTimes(1);
			expect(updates).toEqual([{ state: OpenIDRequestState.Blocked }]);
			expect(consoleError).not.toHaveBeenCalled();
			expect(consoleWarn).not.toHaveBeenCalled();
			expect(consoleLog).not.toHaveBeenCalled();
		});

		it('blocks a synchronous host throw without exposing it', () => {
			const rejection = new Error('sensitive synchronous failure');
			const getOpenIdToken = vi.fn(() => {
				throw rejection;
			});
			driver = new OrisoWidgetDriver(
				createClient({ getOpenIdToken }),
				CALL_ROOM
			);
			const updates: IOpenIDUpdate[] = [];
			const consoleError = vi
				.spyOn(console, 'error')
				.mockImplementation(() => undefined);
			const consoleWarn = vi
				.spyOn(console, 'warn')
				.mockImplementation(() => undefined);
			const consoleLog = vi
				.spyOn(console, 'log')
				.mockImplementation(() => undefined);

			expect(() =>
				driver.askOpenID(
					new SimpleObservable((update) => updates.push(update))
				)
			).not.toThrow();

			expect(getOpenIdToken).toHaveBeenCalledTimes(1);
			expect(updates).toEqual([{ state: OpenIDRequestState.Blocked }]);
			expect(consoleError).not.toHaveBeenCalled();
			expect(consoleWarn).not.toHaveBeenCalled();
			expect(consoleLog).not.toHaveBeenCalled();
		});

		it.each([
			['empty access token', { ...validToken, access_token: '' }],
			['non-string access token', { ...validToken, access_token: 42 }],
			['empty token type', { ...validToken, token_type: '' }],
			['non-string token type', { ...validToken, token_type: null }],
			['empty server name', { ...validToken, matrix_server_name: '' }],
			[
				'non-string server name',
				{ ...validToken, matrix_server_name: false }
			],
			['zero expiry', { ...validToken, expires_in: 0 }],
			['negative expiry', { ...validToken, expires_in: -1 }],
			['infinite expiry', { ...validToken, expires_in: Infinity }],
			['non-number expiry', { ...validToken, expires_in: '3600' }]
		])(
			'blocks a malformed token with %s without exposing it',
			async (_, token) => {
				const getOpenIdToken = vi.fn().mockResolvedValue(token);
				driver = new OrisoWidgetDriver(
					createClient({ getOpenIdToken }),
					CALL_ROOM
				);
				const updates: IOpenIDUpdate[] = [];
				const consoleError = vi
					.spyOn(console, 'error')
					.mockImplementation(() => undefined);
				const consoleWarn = vi
					.spyOn(console, 'warn')
					.mockImplementation(() => undefined);
				const consoleLog = vi
					.spyOn(console, 'log')
					.mockImplementation(() => undefined);

				driver.askOpenID(
					new SimpleObservable((update) => updates.push(update))
				);

				await vi.waitFor(() => expect(updates).toHaveLength(1));
				expect(getOpenIdToken).toHaveBeenCalledTimes(1);
				expect(updates).toEqual([
					{ state: OpenIDRequestState.Blocked }
				]);
				expect(consoleError).not.toHaveBeenCalled();
				expect(consoleWarn).not.toHaveBeenCalled();
				expect(consoleLog).not.toHaveBeenCalled();
			}
		);
	});

	describe('room confinement', () => {
		it('refuses to send into a room other than the call room', async () => {
			// A call widget has no business writing into the counselling session.
			await expect(
				driver.sendEvent('m.reaction', {}, null, OTHER_ROOM)
			).rejects.toThrow(/confined/);
			expect(client.sendEvent).not.toHaveBeenCalled();
		});

		it('refuses to read a room other than the call room', async () => {
			await expect(
				driver.readRoomState(OTHER_ROOM, 'm.room.member', undefined)
			).rejects.toThrow(/confined/);
		});

		it('treats an omitted room id as the call room', async () => {
			await driver.sendEvent('m.reaction', { hello: true });

			expect(client.sendEvent).toHaveBeenCalledWith(
				CALL_ROOM,
				'm.reaction',
				{ hello: true }
			);
		});
	});

	describe('capabilities', () => {
		it('grants what Element Call needs and drops the rest', async () => {
			const granted = await driver.validateCapabilities(
				new Set([
					'org.matrix.msc4157.send.delayed_event',
					'org.matrix.msc3819.send.to_device:io.element.call.encryption_keys',
					'org.matrix.msc2762.send.event:m.room.message'
				])
			);

			expect(granted).toEqual(
				new Set([
					'org.matrix.msc4157.send.delayed_event',
					'org.matrix.msc3819.send.to_device:io.element.call.encryption_keys'
				])
			);
		});
	});

	describe('to-device sending', () => {
		it('encrypts media keys through the host crypto stack', async () => {
			const crypto = createCrypto();
			client = createClient({
				getCrypto: vi.fn().mockReturnValue(crypto)
			});
			driver = new OrisoWidgetDriver(client, CALL_ROOM);

			await driver.sendToDevice('io.element.call.encryption_keys', true, {
				'@asker:oriso.example': { DEV1: { key: 'a' } },
				'@counsellor:oriso.example': { DEV2: { key: 'a' } }
			});

			// Same payload for both devices, so one encryption covers both.
			expect(crypto.encryptToDeviceMessages).toHaveBeenCalledTimes(1);
			expect(crypto.encryptToDeviceMessages).toHaveBeenCalledWith(
				'io.element.call.encryption_keys',
				[
					{ userId: '@asker:oriso.example', deviceId: 'DEV1' },
					{ userId: '@counsellor:oriso.example', deviceId: 'DEV2' }
				],
				{ key: 'a' }
			);
		});

		it('sends media keys straight away instead of queueing them (FE#1828)', async () => {
			// `encryptAndSendToDevice` appends to the client-wide to-device queue,
			// which sends one batch at a time. A backlog of room-history key
			// requests (one batch per device) sat in front of the call key and
			// held it back for 30-60 s, so the peer's video stayed black.
			await driver.sendToDevice('io.element.call.encryption_keys', true, {
				'@asker:oriso.example': { DEV1: { key: 'a' } }
			});

			expect(client.encryptAndSendToDevice).not.toHaveBeenCalled();
			expect(client.queueToDevice).not.toHaveBeenCalled();
			expect(client.sendToDevice).toHaveBeenCalledTimes(1);
			const [eventType, contentMap] = vi.mocked(client.sendToDevice).mock
				.calls[0];
			expect(eventType).toBe('m.room.encrypted');
			expect(
				Object.fromEntries(
					Array.from(contentMap, ([userId, byDevice]) => [
						userId,
						Object.fromEntries(byDevice)
					])
				)
			).toEqual({
				'@asker:oriso.example': {
					DEV1: {
						algorithm: 'olm',
						for: 'DEV1',
						inner: { key: 'a' }
					}
				}
			});
		});

		it('falls back to the retrying queue when the direct send fails', async () => {
			vi.mocked(client.sendToDevice).mockRejectedValueOnce(
				new Error('network down')
			);

			await driver.sendToDevice('io.element.call.encryption_keys', true, {
				'@asker:oriso.example': { DEV1: { key: 'a' } }
			});

			expect(client.queueToDevice).toHaveBeenCalledTimes(1);
			expect(client.queueToDevice).toHaveBeenCalledWith(
				expect.objectContaining({
					eventType: 'm.room.encrypted',
					batch: [
						expect.objectContaining({
							userId: '@asker:oriso.example',
							deviceId: 'DEV1'
						})
					]
				})
			);
		});

		it('sends nothing when no target device is known to the crypto stack', async () => {
			vi.mocked(
				(client.getCrypto() as any).encryptToDeviceMessages
			).mockResolvedValueOnce({
				eventType: 'm.room.encrypted',
				batch: []
			});

			await driver.sendToDevice('io.element.call.encryption_keys', true, {
				'@asker:oriso.example': { UNKNOWN: { key: 'a' } }
			});

			expect(client.sendToDevice).not.toHaveBeenCalled();
			expect(client.queueToDevice).not.toHaveBeenCalled();
		});

		it('sends one encrypted batch per distinct payload', async () => {
			const crypto = createCrypto();
			client = createClient({
				getCrypto: vi.fn().mockReturnValue(crypto)
			});
			driver = new OrisoWidgetDriver(client, CALL_ROOM);

			await driver.sendToDevice('io.element.call.encryption_keys', true, {
				'@asker:oriso.example': {
					DEV1: { key: 'a' },
					DEV2: { key: 'b' }
				}
			});

			expect(crypto.encryptToDeviceMessages).toHaveBeenCalledTimes(2);
			expect(client.sendToDevice).toHaveBeenCalledTimes(2);
		});

		it('refuses to send keys when the host has no crypto', async () => {
			// Falling back to plaintext here would leak the media keys that the
			// whole call encryption rests on.
			driver = new OrisoWidgetDriver(
				createClient({ getCrypto: vi.fn().mockReturnValue(undefined) }),
				CALL_ROOM
			);

			await expect(
				driver.sendToDevice('io.element.call.encryption_keys', true, {
					'@asker:oriso.example': { DEV1: { key: 'a' } }
				})
			).rejects.toThrow(/no crypto/);
		});

		it('refuses to send media keys in the clear even when asked to', async () => {
			// The iframe controls the `encrypted` flag. If it could set it to
			// false for a key-bearing type, the media keys the whole call rests
			// on would go out in plaintext.
			await expect(
				driver.sendToDevice('io.element.call.encryption_keys', false, {
					'@asker:oriso.example': { DEV1: { key: 'a' } }
				})
			).rejects.toThrow(/never travel in plaintext/);
			expect(client.queueToDevice).not.toHaveBeenCalled();

			await expect(
				driver.sendToDevice('io.element.call.encryption_keys', false, {
					'@asker:oriso.example': { DEV1: { key: 'a' } }
				})
			).rejects.toThrow(/never travel in plaintext/);
		});

		it('rejects every non-key to-device event', async () => {
			await expect(
				driver.sendToDevice('m.call.hangup', false, {
					'@asker:oriso.example': {
						DEV1: { reason: 'user_hangup' }
					}
				})
			).rejects.toThrow(/may not send/);
			expect(client.queueToDevice).not.toHaveBeenCalled();
			expect(client.encryptAndSendToDevice).not.toHaveBeenCalled();
		});
	});

	describe('delayed events', () => {
		// Delayed events implement call-membership expiry: a participant that
		// crashes still disappears from the call. Untested, a broken one leaves
		// ghosts in every call.
		it('schedules a delayed state event in the call room', async () => {
			const client2 = createClient({
				_unstable_sendDelayedStateEvent: vi
					.fn()
					.mockResolvedValue({ delay_id: 'delay-1' })
			} as never);
			const d = new OrisoWidgetDriver(client2, CALL_ROOM);

			const res = await d.sendDelayedEvent(
				30_000,
				'org.matrix.msc3401.call.member',
				{ memberships: [] },
				'@user:oriso.example_ORISO_WEB_test_m.call'
			);

			expect(res).toEqual({ roomId: CALL_ROOM, delayId: 'delay-1' });
			expect(
				client2._unstable_sendDelayedStateEvent
			).toHaveBeenCalledWith(
				CALL_ROOM,
				{ delay: 30_000 },
				'org.matrix.msc3401.call.member',
				{ memberships: [] },
				'@user:oriso.example_ORISO_WEB_test_m.call'
			);
		});

		it('refuses to schedule into another room', async () => {
			await expect(
				driver.sendDelayedEvent(
					30_000,
					'm.reaction',
					{},
					null,
					OTHER_ROOM
				)
			).rejects.toThrow(/confined/);
		});

		it.each([
			[
				'cancelScheduledDelayedEvent',
				'_unstable_cancelScheduledDelayedEvent'
			],
			[
				'restartScheduledDelayedEvent',
				'_unstable_restartScheduledDelayedEvent'
			],
			['sendScheduledDelayedEvent', '_unstable_sendScheduledDelayedEvent']
		] as const)('%s goes to the client', async (method, clientMethod) => {
			const client2 = createClient({
				[clientMethod]: vi.fn().mockResolvedValue({})
			} as never);
			const d = new OrisoWidgetDriver(client2, CALL_ROOM);

			await d[method]('delay-1');

			expect(client2[clientMethod]).toHaveBeenCalledWith('delay-1');
		});

		// Element Call rebuilds the server's error from this. As a bare message
		// a late keep-alive (404) or a rate limit (429) ended the call.
		it.each([
			[404, 'M_NOT_FOUND', undefined, null],
			[429, 'M_LIMIT_EXCEEDED', { 'Retry-After': '2' }, 2000]
		])(
			'hands a %i from the server on so the call can recover',
			(status, errcode, headers, retryAfterMs) => {
				const details = driver.processError(
					new MatrixError(
						{ errcode, error: 'refused' },
						status,
						undefined,
						undefined,
						new Headers(headers)
					)
				);

				const rebuilt = MatrixError.fromWidgetApiErrorData(
					details!.matrix_api_error!
				);
				expect(rebuilt.httpStatus).toBe(status);
				expect(rebuilt.errcode).toBe(errcode);
				expect(rebuilt.getRetryAfterMs()).toBe(retryAfterMs);
			}
		);

		it('adds no Matrix error where there was none', () => {
			expect(driver.processError(new Error('offline'))).toBeUndefined();
		});
	});

	describe('reading the timeline', () => {
		const eventStub = (type: string, id: string, content = {}) => ({
			getType: () => type,
			getId: () => id,
			getStateKey: () => undefined,
			getContent: () => content,
			getEffectiveEvent: () => ({ type, event_id: id, content })
		});

		const clientWithTimeline = (events: unknown[]) =>
			createClient({
				getRoom: vi.fn().mockReturnValue({
					getLiveTimeline: () => ({
						getEvents: () => events,
						getState: () => null
					})
				})
			} as never);

		it('filters by event type and honours the limit', async () => {
			const d = new OrisoWidgetDriver(
				clientWithTimeline([
					eventStub('m.reaction', '$1'),
					eventStub('m.room.message', '$2'),
					eventStub('m.reaction', '$3'),
					eventStub('m.reaction', '$4')
				]),
				CALL_ROOM
			);

			const out = await d.readRoomEvents('m.reaction', undefined, 2);

			// Newest last: the limit keeps the most recent matches.
			expect(
				out.map((e) => (e as { event_id: string }).event_id)
			).toEqual(['$3', '$4']);
		});

		it('reads an identity it may not send', async () => {
			/*
			 * The asymmetry that keeps the design's first rule intact.
			 *
			 * Identity moved out of room state (which Matrix does not
			 * encrypt) and into the encrypted timeline, so the widget has to
			 * be able to READ a timeline event of this type to draw anybody.
			 * Before the split, both directions of room events were checked
			 * against one set, so allowing the read would have allowed the
			 * widget to write somebody else's identity — the one thing the
			 * call must never decide.
			 */
			const IDENTITY = 'org.oriso.call.identity';
			const d = new OrisoWidgetDriver(
				clientWithTimeline([
					eventStub(IDENTITY, '$1', {
						kind: 'animal',
						file: 'fox.svg',
						bg: '#165E83',
						ink: '#ffffff'
					})
				]),
				CALL_ROOM
			);

			const out = await d.readRoomEvents(IDENTITY, undefined, 10);
			expect(out).toHaveLength(1);

			await expect(
				d.sendEvent(IDENTITY, { kind: 'animal' })
			).rejects.toThrow(/may not send/);
		});

		it('returns only what follows `since`', async () => {
			const d = new OrisoWidgetDriver(
				clientWithTimeline([
					eventStub('m.reaction', '$1'),
					eventStub('m.reaction', '$2'),
					eventStub('m.reaction', '$3')
				]),
				CALL_ROOM
			);

			const out = await d.readRoomTimeline(
				CALL_ROOM,
				'm.reaction',
				undefined,
				undefined,
				0,
				'$1'
			);

			expect(
				out.map((e) => (e as { event_id: string }).event_id)
			).toEqual(['$2', '$3']);
		});

		it('refuses to read the timeline of another room', async () => {
			await expect(
				driver.readRoomEvents('m.reaction', undefined, 10, [OTHER_ROOM])
			).rejects.toThrow(/confined/);
		});
	});

	describe('state events', () => {
		it('sends a state event when a state key is given', async () => {
			await driver.sendEvent(
				'org.matrix.msc3401.call.member',
				{ memberships: [] },
				'@user:oriso.example_ORISO_WEB_test_m.call'
			);

			expect(client.sendStateEvent).toHaveBeenCalledWith(
				CALL_ROOM,
				'org.matrix.msc3401.call.member',
				{ memberships: [] },
				'@user:oriso.example_ORISO_WEB_test_m.call'
			);
			expect(client.sendEvent).not.toHaveBeenCalled();
		});

		it('returns nothing for a room the client has not synced', async () => {
			await expect(
				driver.readRoomState(CALL_ROOM, 'm.room.member', undefined)
			).resolves.toEqual([]);
		});
	});
});

describe('downloadFile (MSC4039)', () => {
	const AVATAR = 'mxc://oriso.example/member-avatar';
	const ROOM_AVATAR = 'mxc://oriso.example/room-avatar';
	const FOREIGN = 'mxc://oriso.example/someones-private-attachment';

	const roomWith = (memberAvatars: (string | undefined)[]) => ({
		getMxcAvatarUrl: () => ROOM_AVATAR,
		getLiveTimeline: () => ({
			getState: () => ({
				getStateEvents: (type: string) =>
					type === 'm.room.member'
						? memberAvatars.map((avatar_url) => ({
								getContent: () => ({ avatar_url })
							}))
						: []
			})
		})
	});

	const clientWithRoom = (
		memberAvatars: (string | undefined)[],
		overrides: Partial<MatrixClient> = {}
	) =>
		createClient({
			getRoom: vi
				.fn()
				.mockImplementation((roomId: string) =>
					roomId === CALL_ROOM ? roomWith(memberAvatars) : null
				),
			getAccessToken: vi.fn().mockReturnValue('host-token'),
			mxcUrlToHttp: vi
				.fn()
				.mockReturnValue(
					'https://hs.example/_matrix/client/v1/media/download/oriso.example/member-avatar'
				),
			...overrides
		} as unknown as Partial<MatrixClient>);

	const okFetch = (blob: Blob) =>
		vi.fn().mockResolvedValue({
			ok: true,
			status: 200,
			blob: async () => blob
		});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('fetches a member avatar with the host token against the authenticated endpoint', async () => {
		const blob = new Blob([new Uint8Array([1, 2, 3])]);
		const fetchSpy = okFetch(blob);
		vi.stubGlobal('fetch', fetchSpy);
		const client = clientWithRoom([AVATAR]);
		const driver = new OrisoWidgetDriver(client, CALL_ROOM);

		await expect(driver.downloadFile(AVATAR)).resolves.toEqual({
			file: blob
		});

		// useAuthentication (last arg) must be true and allowDirectLinks false.
		expect(client.mxcUrlToHttp).toHaveBeenCalledWith(
			AVATAR,
			undefined,
			undefined,
			undefined,
			false,
			true,
			true
		);
		expect(fetchSpy).toHaveBeenCalledWith(expect.any(String), {
			headers: { Authorization: 'Bearer host-token' },
			signal: expect.any(AbortSignal)
		});
	});

	it('allows the room avatar', async () => {
		const blob = new Blob([]);
		vi.stubGlobal('fetch', okFetch(blob));
		const driver = new OrisoWidgetDriver(clientWithRoom([]), CALL_ROOM);
		await expect(driver.downloadFile(ROOM_AVATAR)).resolves.toEqual({
			file: blob
		});
	});

	it('refuses media that is not an avatar of the call room', async () => {
		const fetchSpy = okFetch(new Blob([]));
		vi.stubGlobal('fetch', fetchSpy);
		const driver = new OrisoWidgetDriver(
			clientWithRoom([AVATAR]),
			CALL_ROOM
		);

		await expect(driver.downloadFile(FOREIGN)).rejects.toThrow(
			/only download avatars of its own call room/
		);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('refuses a non-mxc URI so the host cannot be used as a fetch proxy', async () => {
		const fetchSpy = okFetch(new Blob([]));
		vi.stubGlobal('fetch', fetchSpy);
		const driver = new OrisoWidgetDriver(
			clientWithRoom([AVATAR]),
			CALL_ROOM
		);

		await expect(
			driver.downloadFile('https://evil.example/pixel.png')
		).rejects.toThrow(/only download mxc:\/\/ media/);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('refuses when the host has no access token rather than falling back', async () => {
		const fetchSpy = okFetch(new Blob([]));
		vi.stubGlobal('fetch', fetchSpy);
		const driver = new OrisoWidgetDriver(
			clientWithRoom([AVATAR], {
				getAccessToken: vi.fn().mockReturnValue(null)
			} as unknown as Partial<MatrixClient>),
			CALL_ROOM
		);

		await expect(driver.downloadFile(AVATAR)).rejects.toThrow(
			/no access token/
		);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('surfaces a failed media request instead of returning an empty file', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({ ok: false, status: 404 })
		);
		const driver = new OrisoWidgetDriver(
			clientWithRoom([AVATAR]),
			CALL_ROOM
		);
		await expect(driver.downloadFile(AVATAR)).rejects.toThrow(/404/);
	});

	it('does not implement uploadFile', async () => {
		const driver = new OrisoWidgetDriver(
			clientWithRoom([AVATAR]),
			CALL_ROOM
		);
		expect(() => driver.uploadFile(new Blob([]))).toThrow(
			/not implemented/
		);
	});
	describe('a token refresh replaces the client underneath', () => {
		let driver: OrisoWidgetDriver;
		beforeEach(() => {
			driver = new OrisoWidgetDriver(createClient(), CALL_ROOM);
		});

		it('sends through the refreshed client of the same account and device', async () => {
			const refreshed = createClient({
				_unstable_restartScheduledDelayedEvent: vi
					.fn()
					.mockResolvedValue({})
			} as Partial<MatrixClient>);
			expect(driver.setClient(refreshed)).toBe(true);
			await driver.restartScheduledDelayedEvent('delay-1');
			expect(
				refreshed._unstable_restartScheduledDelayedEvent
			).toHaveBeenCalledWith('delay-1');
		});

		it('refuses a client of another device: the membership names this one', () => {
			const other = createClient({
				getDeviceId: vi.fn().mockReturnValue('OTHER_DEVICE')
			} as Partial<MatrixClient>);
			expect(driver.setClient(other)).toBe(false);
		});
	});
});

describe('OrisoWidgetDriver: a stalled avatar download', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('is given up instead of keeping the call widget waiting', async () => {
		vi.useFakeTimers();
		vi.stubGlobal(
			'fetch',
			vi.fn(
				(_url: string, init: RequestInit) =>
					new Promise((_resolve, reject) => {
						init.signal?.addEventListener('abort', () =>
							reject(new DOMException('Aborted', 'AbortError'))
						);
					})
			)
		);
		const driver = new OrisoWidgetDriver(
			createClient({
				getAccessToken: vi.fn().mockReturnValue('token'),
				getRoom: vi.fn().mockReturnValue({
					getMxcAvatarUrl: () => 'mxc://oriso.example/avatar',
					getMembers: () => [],
					getJoinedMembers: () => []
				}),
				mxcUrlToHttp: vi
					.fn()
					.mockReturnValue('https://matrix.test/avatar')
			} as never),
			CALL_ROOM
		);
		let failure: unknown;
		driver.downloadFile('mxc://oriso.example/avatar').catch((error) => {
			failure = error;
		});

		await vi.advanceTimersByTimeAsync(300_000);

		expect(failure).toMatchObject({ name: 'AbortError' });
	});
});
