import { feedbackMailIntentQueue } from './feedbackMailIntentQueue';
// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { chatTransportService } from './chatTransportService';
import { setMatrixClientServiceRef } from './matrixClientRegistry';

// Hoisted above the imports by vitest: endpoints/runtimeConfig read these
// REACT_APP_* vars at module load.
vi.hoisted(() => {
	const env = process.env as Record<string, string>;
	env.REACT_APP_API_URL = 'http://localhost:9001';
	env.REACT_APP_KEYCLOAK_REALM = 'oriso';
});

// The metadata-only notification is a network side effect; stub it so the
// transport tests stay deterministic and offline. We assert it never leaks
// message content (FE-H01) by inspecting the call args.
const apiPostMessageEventNotification = vi.fn(
	(_input: unknown): Promise<unknown> => Promise.resolve({})
);
vi.mock('../api/apiPostMessageEventNotification', () => ({
	apiPostMessageEventNotification: (input: unknown) =>
		apiPostMessageEventNotification(input)
}));

const apiGetSessionRoomBySessionId = vi.fn();
vi.mock('../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomBySessionId: (sessionId: number) =>
		apiGetSessionRoomBySessionId(sessionId)
}));

const ROOM_ID = '!room:matrix.example.org';
const OTHER_ROOM_ID = '!other:matrix.example.org';

describe('chatTransportService session resolution', () => {
	it('preserves session id zero for Matrix-backed group attachments', () => {
		expect(
			chatTransportService.resolveSession({
				item: { id: 0, matrixRoomId: ROOM_ID }
			})
		).toEqual({
			isMatrixSession: true,
			matrixRoomId: ROOM_ID,
			sessionId: 0
		});
	});

	it('uses null when a session id is absent', () => {
		expect(
			chatTransportService.resolveSession({
				item: { matrixRoomId: ROOM_ID }
			})
		).toEqual({
			isMatrixSession: true,
			matrixRoomId: ROOM_ID,
			sessionId: null
		});
	});
});

type Listener = (...args: any[]) => void;

/**
 * Minimal Matrix client double: enough of the EventEmitter surface for
 * onMatrixRoomLifecycle / onMatrixRoomMembers plus getRoom for member loading.
 */
const createFakeMatrixClient = (room: any = null) => {
	const listeners = new Map<string, Set<Listener>>();
	return {
		on: (event: string, listener: Listener) => {
			if (!listeners.has(event)) {
				listeners.set(event, new Set());
			}
			listeners.get(event).add(listener);
		},
		off: (event: string, listener: Listener) => {
			listeners.get(event)?.delete(listener);
		},
		emit: (event: string, ...args: any[]) => {
			listeners.get(event)?.forEach((listener) => listener(...args));
		},
		listenerCount: (event: string) => listeners.get(event)?.size || 0,
		getRoom: (roomId: string) => (room && roomId === ROOM_ID ? room : null)
	};
};

const createFakeEncryptedMatrixEvent = (failed = false) => {
	const decryptionListeners = new Set<Listener>();
	let eventType = failed ? 'm.room.message' : 'm.room.encrypted';
	let decryptionFailure = failed;
	const event = {
		getType: () => eventType,
		isEncrypted: () => true,
		isDecryptionFailure: () => decryptionFailure,
		on: (name: string, listener: Listener) => {
			if (name === 'Event.decrypted') decryptionListeners.add(listener);
		},
		off: (name: string, listener: Listener) => {
			if (name === 'Event.decrypted')
				decryptionListeners.delete(listener);
		},
		markDecrypted: () => {
			eventType = 'm.room.message';
			decryptionFailure = false;
		},
		emitDecrypted: (error?: Error) => {
			if (!error) {
				eventType = 'm.room.message';
				decryptionFailure = false;
			}
			decryptionListeners.forEach((listener) => listener(event, error));
		}
	};
	return { decryptionListeners, event };
};

describe('chatTransportService Matrix timeline', () => {
	let fakeClient: ReturnType<typeof createFakeMatrixClient>;

	beforeEach(() => {
		fakeClient = createFakeMatrixClient();
		setMatrixClientServiceRef({
			getClient: () => fakeClient
		} as any);
	});

	afterEach(() => {
		setMatrixClientServiceRef(null);
	});

	it('provides a raw room-scoped timeline subscription without decryption side effects', () => {
		const { decryptionListeners, event } = createFakeEncryptedMatrixEvent();
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimelineRaw(
			ROOM_ID,
			listener
		);

		fakeClient.emit(
			'Room.timeline',
			event,
			{ roomId: OTHER_ROOM_ID },
			false
		);
		fakeClient.emit('Room.timeline', event, { roomId: ROOM_ID }, true);
		fakeClient.emit('Room.timeline', event, { roomId: ROOM_ID }, false);

		expect(listener).toHaveBeenCalledTimes(1);
		expect(decryptionListeners.size).toBe(0);

		detach?.();
		expect(fakeClient.listenerCount('Room.timeline')).toBe(0);
	});

	it('reports the moment a message in the watched room is actually redacted', () => {
		const listener = vi.fn();
		const redaction = { getType: () => 'm.room.redaction' };
		const detach = chatTransportService.onMatrixRedaction(
			ROOM_ID,
			listener
		);

		// Room.redaction fires when the SDK flips the target to "redacted",
		// including the remote echo of our OWN redaction, which never
		// produces a second Room.timeline event.
		fakeClient.emit('Room.redaction', redaction, { roomId: OTHER_ROOM_ID });
		expect(listener).not.toHaveBeenCalled();
		fakeClient.emit('Room.redaction', redaction, { roomId: ROOM_ID });
		expect(listener).toHaveBeenCalledTimes(1);

		detach?.();
		expect(fakeClient.listenerCount('Room.redaction')).toBe(0);
	});

	it('refreshes an initial-sync historical event when decryption finishes later', () => {
		const { event } = createFakeEncryptedMatrixEvent();
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);
		fakeClient.emit('Room.timeline', event, { roomId: ROOM_ID }, true);
		event.emitDecrypted();
		expect(listener).toHaveBeenLastCalledWith(
			event,
			{ roomId: ROOM_ID },
			false
		);
		detach?.();
	});
	it('watches cached encrypted events when the reload view attaches after timeline hydration', () => {
		const { event, decryptionListeners } = createFakeEncryptedMatrixEvent();
		const room = { roomId: ROOM_ID, timeline: [event] };
		fakeClient = createFakeMatrixClient(room);
		setMatrixClientServiceRef({ getClient: () => fakeClient } as any);
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);
		event.emitDecrypted();
		expect(listener).toHaveBeenLastCalledWith(event, room, false);
		detach?.();
		expect(decryptionListeners.size).toBe(0);
	});
	it.each([true, false])(
		'keeps failed-decryption placeholders subscribed until original-key restoration succeeds (cached: %s)',
		(cached) => {
			const { event, decryptionListeners } =
				createFakeEncryptedMatrixEvent(true);
			const room = { roomId: ROOM_ID, timeline: cached ? [event] : [] };
			fakeClient = createFakeMatrixClient(room);
			setMatrixClientServiceRef({ getClient: () => fakeClient } as any);
			const listener = vi.fn();
			const detach = chatTransportService.onMatrixTimeline(
				ROOM_ID,
				listener
			);
			if (!cached) fakeClient.emit('Room.timeline', event, room, false);
			expect(event.getType()).toBe('m.room.message');
			expect(decryptionListeners.size).toBe(1);
			listener.mockClear();
			// SDK failure state remains authoritative even when the callback has no error argument.
			decryptionListeners.forEach((callback) => callback(event));
			expect(listener).not.toHaveBeenCalled();
			expect(decryptionListeners.size).toBe(1);
			event.emitDecrypted();
			expect(listener).toHaveBeenCalledWith(event, room, false);
			expect(decryptionListeners.size).toBe(0);
			detach?.();
		}
	);
	it('notifies again when a live encrypted event decrypts after first delivery', () => {
		const { decryptionListeners, event } = createFakeEncryptedMatrixEvent();
		const room = { roomId: ROOM_ID };
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);

		fakeClient.emit('Room.timeline', event, room, false);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(listener).toHaveBeenLastCalledWith(event, room, false);

		event.emitDecrypted(new Error('room key not available yet'));
		expect(listener).toHaveBeenCalledTimes(1);

		event.emitDecrypted();
		expect(listener).toHaveBeenCalledTimes(2);
		expect(listener).toHaveBeenLastCalledWith(event, room, false);

		detach?.();
		expect(decryptionListeners.size).toBe(0);
	});

	it('does not register a decryption listener after synchronous detach', () => {
		const { decryptionListeners, event } = createFakeEncryptedMatrixEvent();
		const room = { roomId: ROOM_ID };
		let detach: (() => void) | null = null;
		const listener = vi.fn(() => detach?.());
		detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);

		fakeClient.emit('Room.timeline', event, room, false);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(decryptionListeners.size).toBe(0);

		event.emitDecrypted();
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it('removes a pending decryption listener on detach', () => {
		const { decryptionListeners, event } = createFakeEncryptedMatrixEvent();
		const room = { roomId: ROOM_ID };
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);

		fakeClient.emit('Room.timeline', event, room, false);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(decryptionListeners.size).toBe(1);

		detach?.();
		expect(decryptionListeners.size).toBe(0);

		event.emitDecrypted();
		expect(listener).toHaveBeenCalledTimes(1);
	});

	/**
	 * A retry after a key import, a backup restore or a sender-device update
	 * can succeed long after the per-event watch expired, or for an event this
	 * view never saw arrive (scrollback, a re-attached view). The client
	 * re-emits every event's `Event.decrypted`; the chat must re-render on it,
	 * or the message stays "Nachricht verschlüsselt" until the next reload.
	 */
	it('re-renders a late decryption of an untracked event in the watched room', () => {
		const room = { roomId: ROOM_ID, timeline: [] };
		fakeClient = createFakeMatrixClient(room);
		setMatrixClientServiceRef({ getClient: () => fakeClient } as any);
		const { event } = createFakeEncryptedMatrixEvent();
		(event as any).getRoomId = () => ROOM_ID;
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);

		event.emitDecrypted();
		fakeClient.emit('Event.decrypted', event);

		expect(listener).toHaveBeenCalledOnce();
		expect(listener).toHaveBeenCalledWith(event, room, false);

		detach?.();
		expect(fakeClient.listenerCount('Event.decrypted')).toBe(0);
	});

	it('ignores client-level decryptions of other rooms and failed retries', () => {
		fakeClient = createFakeMatrixClient({ roomId: ROOM_ID, timeline: [] });
		setMatrixClientServiceRef({ getClient: () => fakeClient } as any);
		const { event: other } = createFakeEncryptedMatrixEvent();
		(other as any).getRoomId = () => OTHER_ROOM_ID;
		other.emitDecrypted();
		const { event: failed } = createFakeEncryptedMatrixEvent(true);
		(failed as any).getRoomId = () => ROOM_ID;
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);

		fakeClient.emit('Event.decrypted', other);
		fakeClient.emit('Event.decrypted', failed);
		fakeClient.emit('Event.decrypted', failed, new Error('no key'));

		expect(listener).not.toHaveBeenCalled();
		detach?.();
	});

	it('does not notify twice when the per-event watch already handles the decryption', () => {
		const { event } = createFakeEncryptedMatrixEvent();
		(event as any).getRoomId = () => ROOM_ID;
		const room = { roomId: ROOM_ID, timeline: [] };
		fakeClient = createFakeMatrixClient(room);
		setMatrixClientServiceRef({ getClient: () => fakeClient } as any);
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixTimeline(ROOM_ID, listener);
		fakeClient.emit('Room.timeline', event, room, false);
		listener.mockClear();

		// The SDK re-emits on the client before the event's own listeners run.
		event.markDecrypted();
		fakeClient.emit('Event.decrypted', event);
		event.emitDecrypted();

		expect(listener).toHaveBeenCalledOnce();
		detach?.();
	});

	it('expires a pending decryption listener after five minutes', () => {
		vi.useFakeTimers();
		try {
			const { decryptionListeners, event } =
				createFakeEncryptedMatrixEvent();
			const room = { roomId: ROOM_ID };
			const listener = vi.fn();
			chatTransportService.onMatrixTimeline(ROOM_ID, listener);

			fakeClient.emit('Room.timeline', event, room, false);
			expect(decryptionListeners.size).toBe(1);

			vi.advanceTimersByTime(5 * 60 * 1000);
			expect(decryptionListeners.size).toBe(0);

			event.emitDecrypted();
			expect(listener).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('chatTransportService Matrix read receipts (FE#1802)', () => {
	const ME = '@me:example.org';
	const receipt = (userId: string) => ({
		getType: () => 'm.receipt',
		getContent: () => ({
			$event: { 'm.read': { [userId]: { ts: 1 } } }
		})
	});
	let fakeClient: ReturnType<typeof createFakeMatrixClient> & {
		getUserId: () => string;
	};

	beforeEach(() => {
		fakeClient = { ...createFakeMatrixClient(), getUserId: () => ME };
		setMatrixClientServiceRef({ getClient: () => fakeClient } as any);
	});

	afterEach(() => setMatrixClientServiceRef(null));

	it('notifies on a peer receipt in the room, not on my own or another room', () => {
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixReadReceipt(
			ROOM_ID,
			listener
		);

		fakeClient.emit('Room.receipt', receipt(ME), { roomId: ROOM_ID });
		fakeClient.emit('Room.receipt', receipt('@peer:example.org'), {
			roomId: OTHER_ROOM_ID
		});
		expect(listener).not.toHaveBeenCalled();

		fakeClient.emit('Room.receipt', receipt('@peer:example.org'), {
			roomId: ROOM_ID
		});
		expect(listener).toHaveBeenCalledTimes(1);

		detach?.();
		expect(fakeClient.listenerCount('Room.receipt')).toBe(0);
	});
	it('ignores a Room.receipt that carries no m.receipt event', () => {
		// The practice fake emits the message itself; reading its body as a
		// receipt looped refresh → mark read → refresh.
		const listener = vi.fn();
		chatTransportService.onMatrixReadReceipt(ROOM_ID, listener);

		fakeClient.emit(
			'Room.receipt',
			{
				getType: () => 'm.room.message',
				getContent: () => ({ msgtype: 'm.text', body: 'Hallo' })
			},
			{ roomId: ROOM_ID }
		);

		expect(listener).not.toHaveBeenCalled();
	});
});

describe('chatTransportService Matrix room lifecycle', () => {
	let fakeClient: ReturnType<typeof createFakeMatrixClient>;

	beforeEach(() => {
		fakeClient = createFakeMatrixClient();
		setMatrixClientServiceRef({
			getClient: () => fakeClient
		} as any);
	});

	afterEach(() => {
		setMatrixClientServiceRef(null);
	});

	it('returns null when the Matrix client is not initialized', () => {
		setMatrixClientServiceRef(null);
		expect(
			chatTransportService.onMatrixRoomLifecycle(ROOM_ID, () => {})
		).toBeNull();
	});

	it('notifies when own membership changes to leave for the watched room', () => {
		const listener = vi.fn();
		chatTransportService.onMatrixRoomLifecycle(ROOM_ID, listener);

		fakeClient.emit(
			'Room.myMembership',
			{ roomId: ROOM_ID },
			'leave',
			'join'
		);

		expect(listener).toHaveBeenCalledWith({
			type: 'myMembership',
			membership: 'leave',
			prevMembership: 'join'
		});
	});

	it('notifies when own membership changes to ban', () => {
		const listener = vi.fn();
		chatTransportService.onMatrixRoomLifecycle(ROOM_ID, listener);

		fakeClient.emit(
			'Room.myMembership',
			{ roomId: ROOM_ID },
			'ban',
			'join'
		);

		expect(listener).toHaveBeenCalledWith({
			type: 'myMembership',
			membership: 'ban',
			prevMembership: 'join'
		});
	});

	it('ignores own-membership changes of other rooms and non-terminal memberships', () => {
		const listener = vi.fn();
		chatTransportService.onMatrixRoomLifecycle(ROOM_ID, listener);

		fakeClient.emit(
			'Room.myMembership',
			{ roomId: OTHER_ROOM_ID },
			'leave',
			'join'
		);
		fakeClient.emit(
			'Room.myMembership',
			{ roomId: ROOM_ID },
			'join',
			'invite'
		);

		expect(listener).not.toHaveBeenCalled();
	});

	it('notifies on m.room.tombstone timeline events for the watched room', () => {
		const listener = vi.fn();
		chatTransportService.onMatrixRoomLifecycle(ROOM_ID, listener);

		fakeClient.emit(
			'Room.timeline',
			{ getType: () => 'm.room.tombstone' },
			{ roomId: ROOM_ID },
			false
		);

		expect(listener).toHaveBeenCalledWith({ type: 'tombstoned' });
	});

	it('ignores non-tombstone timeline events', () => {
		const listener = vi.fn();
		chatTransportService.onMatrixRoomLifecycle(ROOM_ID, listener);

		fakeClient.emit(
			'Room.timeline',
			{ getType: () => 'm.room.message' },
			{ roomId: ROOM_ID },
			false
		);

		expect(listener).not.toHaveBeenCalled();
	});

	it('detaches listeners on cleanup', () => {
		const listener = vi.fn();
		const detach = chatTransportService.onMatrixRoomLifecycle(
			ROOM_ID,
			listener
		);

		detach();
		fakeClient.emit(
			'Room.myMembership',
			{ roomId: ROOM_ID },
			'leave',
			'join'
		);

		expect(listener).not.toHaveBeenCalled();
		expect(fakeClient.listenerCount('Room.myMembership')).toBe(0);
		expect(fakeClient.listenerCount('Room.timeline')).toBe(0);
	});
});

describe('chatTransportService Matrix room members', () => {
	afterEach(() => {
		setMatrixClientServiceRef(null);
	});

	it('loads full membership from the homeserver before reading (lazyLoadMembers)', async () => {
		const loadMembersIfNeeded = vi.fn(() => Promise.resolve());
		const members = [{ userId: '@a:x' }, { userId: '@b:x' }];
		const room = {
			loadMembersIfNeeded,
			getMembers: () => members
		};
		setMatrixClientServiceRef({
			getClient: () => createFakeMatrixClient(room)
		} as any);

		const result =
			await chatTransportService.loadMatrixRoomMembers(ROOM_ID);

		expect(loadMembersIfNeeded).toHaveBeenCalled();
		expect(result).toEqual(members);
	});

	it('falls back to the cached member list when the lazy load fails', async () => {
		const members = [{ userId: '@a:x' }];
		const room = {
			loadMembersIfNeeded: () => Promise.reject(new Error('offline')),
			getMembers: () => members
		};
		setMatrixClientServiceRef({
			getClient: () => createFakeMatrixClient(room)
		} as any);

		await expect(
			chatTransportService.loadMatrixRoomMembers(ROOM_ID)
		).resolves.toEqual(members);
	});

	it('returns an empty list when the room is unknown', async () => {
		setMatrixClientServiceRef({
			getClient: () => createFakeMatrixClient(null)
		} as any);

		await expect(
			chatTransportService.loadMatrixRoomMembers(ROOM_ID)
		).resolves.toEqual([]);
	});

	it('notifies on RoomState.members and RoomMember.membership for the watched room only', () => {
		const fakeClient = createFakeMatrixClient();
		setMatrixClientServiceRef({
			getClient: () => fakeClient
		} as any);

		const listener = vi.fn();
		const detach = chatTransportService.onMatrixRoomMembers(
			ROOM_ID,
			listener
		);

		fakeClient.emit('RoomState.members', {}, { roomId: ROOM_ID }, {});
		fakeClient.emit('RoomMember.membership', {}, { roomId: ROOM_ID });
		expect(listener).toHaveBeenCalledTimes(2);

		fakeClient.emit('RoomState.members', {}, { roomId: OTHER_ROOM_ID }, {});
		fakeClient.emit('RoomMember.membership', {}, { roomId: OTHER_ROOM_ID });
		expect(listener).toHaveBeenCalledTimes(2);

		detach();
		fakeClient.emit('RoomState.members', {}, { roomId: ROOM_ID }, {});
		expect(listener).toHaveBeenCalledTimes(2);
	});
});

describe('chatTransportService sendTextMessage (Matrix-only transport)', () => {
	beforeEach(() => {
		apiPostMessageEventNotification.mockClear();
	});

	afterEach(() => {
		setMatrixClientServiceRef(null);
	});

	it('rejects (no silent success, no RC path) when the session has no Matrix room', async () => {
		const sendMessage = vi.fn();
		const override = {
			getClient: () => createFakeMatrixClient(),
			sendMessage
		} as any;

		await expect(
			chatTransportService.sendTextMessage({
				roomIdOrSessionId: 42,
				message: 'hello',
				sendMailNotification: false,
				isEncrypted: false,
				matrixRoomId: undefined,
				matrixClientServiceOverride: override
			})
		).rejects.toThrow('Cannot send message: session has no Matrix room');

		// The removed REST fallback must not be reached: no send, no
		// metadata notification.
		expect(sendMessage).not.toHaveBeenCalled();
		expect(apiPostMessageEventNotification).not.toHaveBeenCalled();
	});

	it('rejects when a Matrix room exists but the client is not initialized', async () => {
		const override = {
			getClient: () => null,
			sendMessage: vi.fn()
		} as any;

		await expect(
			chatTransportService.sendTextMessage({
				roomIdOrSessionId: ROOM_ID,
				message: 'hello',
				sendMailNotification: false,
				isEncrypted: false,
				matrixRoomId: ROOM_ID,
				matrixClientServiceOverride: override
			})
		).rejects.toThrow('Matrix client not initialized');
	});

	// A failed SDK send surfaces unchanged: no fallback path, no metadata
	// notification for a message that never arrived (replaces the retired
	// Cypress spec matrix-send-message-privacy, FE#2572).
	it('rejects with the SDK error and sends no notification when the Matrix send fails', async () => {
		const failure = new Error('SDK send failed');
		const override = {
			getClient: () => createFakeMatrixClient(),
			sendMessage: vi.fn(() => Promise.reject(failure))
		} as any;

		await expect(
			chatTransportService.sendTextMessage({
				roomIdOrSessionId: ROOM_ID,
				message: 'secret text',
				sendMailNotification: true,
				isEncrypted: false,
				matrixRoomId: ROOM_ID,
				matrixClientServiceOverride: override
			})
		).rejects.toBe(failure);
		expect(override.sendMessage).toHaveBeenCalledTimes(1);
		expect(apiPostMessageEventNotification).not.toHaveBeenCalled();
	});

	it.each([false, true])(
		'resolves the current case room before sending (encryption required: %s)',
		async (requireEncryptedRoom) => {
			apiGetSessionRoomBySessionId.mockResolvedValueOnce({
				sessions: [{ session: { id: 42, matrixRoomId: ROOM_ID } }]
			});
			const sendMessage = vi.fn(() =>
				Promise.resolve({ event_id: '$evt:matrix.example.org' })
			);
			const override = {
				getClient: () => createFakeMatrixClient(),
				sendMessage
			} as any;

			await chatTransportService.sendTextMessage({
				roomIdOrSessionId: 42,
				message: 'hello after accept',
				sendMailNotification: false,
				isEncrypted: false,
				sessionId: 42,
				matrixRoomId: undefined,
				requireEncryptedRoom,
				matrixClientServiceOverride: override
			});

			expect(apiGetSessionRoomBySessionId).toHaveBeenCalledWith(42);
			expect(sendMessage).toHaveBeenCalledWith(
				ROOM_ID,
				'hello after accept',
				{
					replyToEventId: null,
					threadRootId: null,
					requireEncryptedRoom
				}
			);
		}
	);

	it('rejects when refreshing a stale session still returns no Matrix room', async () => {
		apiGetSessionRoomBySessionId.mockResolvedValueOnce({ sessions: [] });

		await expect(
			chatTransportService.sendTextMessage({
				roomIdOrSessionId: 42,
				message: 'hello',
				sendMailNotification: false,
				isEncrypted: false,
				sessionId: 42,
				matrixRoomId: undefined,
				matrixClientServiceOverride: {
					getClient: () => createFakeMatrixClient(),
					sendMessage: vi.fn()
				} as any
			})
		).rejects.toThrow('Cannot send message: session has no Matrix room');
	});

	it('sends via the Matrix client with the room id and message when a room id is present', async () => {
		const sendMessage = vi.fn(() =>
			Promise.resolve({ event_id: '$evt:matrix.example.org' })
		);
		const override = {
			getClient: () => createFakeMatrixClient(),
			sendMessage
		} as any;

		const result = await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			message: 'hello world',
			sendMailNotification: false,
			isEncrypted: false,
			matrixRoomId: ROOM_ID,
			matrixClientServiceOverride: override
		});

		expect(sendMessage).toHaveBeenCalledWith(ROOM_ID, 'hello world', {
			replyToEventId: null,
			threadRootId: null
		});
		expect(result).toEqual({
			success: true,
			event_id: '$evt:matrix.example.org'
		});

		// A metadata-only notification fires, and it never carries the
		// plaintext message body across the Matrix privacy boundary (FE-H01).
		expect(apiPostMessageEventNotification).toHaveBeenCalledTimes(1);
		const notificationArg =
			apiPostMessageEventNotification.mock.calls[0][0];
		expect(notificationArg).toMatchObject({
			roomId: ROOM_ID,
			matrixRoom: true
		});
		expect(JSON.stringify(notificationArg)).not.toContain('hello world');
	});

	it('marks team-room text notifications without exposing message content', async () => {
		const override = {
			getClient: () => createFakeMatrixClient(),
			sendMessage: vi.fn(() => Promise.resolve({ event_id: '$team' }))
		} as any;

		await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			message: 'internal team text',
			sendMailNotification: false,
			isEncrypted: false,
			matrixRoomId: ROOM_ID,
			teamDiscussion: true,
			matrixClientServiceOverride: override
		});

		expect(apiPostMessageEventNotification).toHaveBeenCalledWith(
			expect.objectContaining({ roomId: ROOM_ID, teamDiscussion: true })
		);
		expect(
			JSON.stringify(apiPostMessageEventNotification.mock.calls[0][0])
		).not.toContain('internal team text');
	});
});

describe('chatTransportService team attachment notifications', () => {
	afterEach(() => setMatrixClientServiceRef(null));

	it('rejects a file send without a Matrix service and sends no notification', async () => {
		setMatrixClientServiceRef(null);
		const notify = vi.fn();
		await expect(
			chatTransportService.sendFileMessage(
				ROOM_ID,
				new File(['x'], 'note.txt'),
				{ postMessageEventNotification: notify }
			)
		).rejects.toThrow('Matrix client not initialized');
		expect(notify).not.toHaveBeenCalled();
	});

	it('passes the account check to Matrix and keeps it out of the notification', async () => {
		const sendFileMessage = vi
			.fn()
			.mockResolvedValue({ event_id: '$file' });
		setMatrixClientServiceRef({ sendFileMessage } as any);
		const canSend = () => true;
		const notify = vi.fn().mockResolvedValue({});
		await chatTransportService.sendFileMessage(
			ROOM_ID,
			new File(['x'], 'note.txt'),
			{ canSend, postMessageEventNotification: notify }
		);
		expect(sendFileMessage.mock.calls[0][2].canSend).toBe(canSend);
		expect(notify).toHaveBeenCalledTimes(1);
		expect(notify.mock.calls[0][0]).not.toHaveProperty('canSend');
	});

	it('keeps the receipt but skips follow-up work after a login change in flight', async () => {
		let current = true;
		const sendFileMessage = vi.fn(async () => {
			current = false;
			return { event_id: '$accepted' };
		});
		setMatrixClientServiceRef({ sendFileMessage } as any);
		const notify = vi.fn().mockResolvedValue({});
		await expect(
			chatTransportService.sendFileMessage(
				ROOM_ID,
				new File(['x'], 'note.txt'),
				{ canSend: () => current, postMessageEventNotification: notify }
			)
		).resolves.toEqual({ event_id: '$accepted' });
		expect(sendFileMessage).toHaveBeenCalledOnce();
		expect(notify).not.toHaveBeenCalled();
	});

	it('marks an attachment sent in the team room as teamDiscussion', async () => {
		const postNotification = vi.fn(() => Promise.resolve({}));
		setMatrixClientServiceRef({
			getClient: () => ({}),
			sendFileMessage: vi.fn(() => Promise.resolve({ event_id: '$file' }))
		} as any);

		await chatTransportService.sendFileMessage(
			ROOM_ID,
			new File(['x'], 'note.txt'),
			{
				teamDiscussion: true,
				postMessageEventNotification: postNotification
			}
		);

		expect(postNotification).toHaveBeenCalledWith(
			expect.objectContaining({ roomId: ROOM_ID, teamDiscussion: true })
		);
	});

	// The attachment notification carries metadata only: never the file name,
	// its contents or a preview (replaces the retired Cypress spec
	// matrix-send-message-privacy, FE#2572).
	it('posts attachment notifications without the file name, contents or previews', async () => {
		const postNotification = vi.fn(() => Promise.resolve({}));
		setMatrixClientServiceRef({
			getClient: () => ({}),
			sendFileMessage: vi.fn(() => Promise.resolve({ event_id: '$file' }))
		} as any);

		await chatTransportService.sendFileMessage(
			ROOM_ID,
			new File(['secret body'], 'case-note.txt', { type: 'text/plain' }),
			{
				threadRootId: '$root',
				supervisorMessage: true,
				senderDisplayName: 'Counsellor',
				postMessageEventNotification: postNotification
			}
		);

		expect(postNotification).toHaveBeenCalledTimes(1);
		const serialized = JSON.stringify(postNotification.mock.calls);
		expect(serialized).not.toContain('case-note');
		expect(serialized).not.toContain('secret body');
		const body = (postNotification.mock.calls[0] as unknown[])[0] as Record<
			string,
			unknown
		>;
		expect(body).toMatchObject({ roomId: ROOM_ID, matrixRoom: true });
		expect(body.messagePreview ?? null).toBeNull();
		expect(body.threadParentPreview ?? null).toBeNull();
	});

	it('forwards the thread root to the Matrix file sender', async () => {
		const sendFileMessage = vi.fn(() =>
			Promise.resolve({ event_id: '$file' })
		);
		setMatrixClientServiceRef({
			getClient: () => ({}),
			sendFileMessage
		} as any);

		await chatTransportService.sendFileMessage(
			ROOM_ID,
			new File(['x'], 'photo.png', { type: 'image/png' }),
			{
				threadRootId: '$thread-root:example.org',
				postMessageEventNotification: vi.fn(() => Promise.resolve({}))
			}
		);

		expect(sendFileMessage).toHaveBeenCalledWith(
			ROOM_ID,
			expect.any(File),
			expect.objectContaining({
				threadRootId: '$thread-root:example.org'
			})
		);
	});
});

describe('chatTransportService markRoomAsRead', () => {
	afterEach(() => {
		setMatrixClientServiceRef(null);
	});

	const setClientWithRoom = (room: any) => {
		setMatrixClientServiceRef({
			getClient: () => ({
				getRoom: (roomId: string) =>
					room && roomId === ROOM_ID ? room : null,
				sendReadReceipt: room?.sendReadReceipt
			})
		} as any);
	};

	it('sends a read receipt for the latest live-timeline event', async () => {
		const latestEvent = { id: 'latest' };
		const sendReadReceipt = vi.fn(() => Promise.resolve());
		const room = {
			getLiveTimeline: () => ({
				getEvents: () => [{ id: 'older' }, latestEvent]
			}),
			sendReadReceipt
		};
		setClientWithRoom(room);

		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(true);

		expect(sendReadReceipt).toHaveBeenCalledTimes(1);
		expect(sendReadReceipt).toHaveBeenCalledWith(latestEvent);
	});

	it('is a safe no-op (false, no throw) when the Matrix client is missing', async () => {
		setMatrixClientServiceRef(null);
		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(false);
	});

	it('is a safe no-op when the room is unknown', async () => {
		setClientWithRoom(null);
		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(false);
	});

	it('is a safe no-op when the room has no events', async () => {
		const sendReadReceipt = vi.fn(() => Promise.resolve());
		const room = {
			getLiveTimeline: () => ({ getEvents: () => [] }),
			sendReadReceipt
		};
		setClientWithRoom(room);

		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(false);
		expect(sendReadReceipt).not.toHaveBeenCalled();
	});

	it('reports false for a failing read-receipt send (no throw)', async () => {
		const room = {
			getLiveTimeline: () => ({
				getEvents: () => [{ id: 'latest' }]
			}),
			sendReadReceipt: () => Promise.reject(new Error('offline'))
		};
		setClientWithRoom(room);

		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(false);
	});
});

describe('chatTransportService markRoomAsRead dedupe (FE#1802)', () => {
	afterEach(() => {
		setMatrixClientServiceRef(null);
	});

	const roomWithEvents = (events: any[], sendReadReceipt: any) => {
		const client = {
			getRoom: (roomId: string) =>
				roomId === ROOM_ID
					? {
							getLiveTimeline: () => ({
								getEvents: () => events
							})
						}
					: null,
			sendReadReceipt
		};
		currentEvents = events;
		lastClient = client;
		setMatrixClientServiceRef({ getClient: () => client } as any);
	};
	let currentEvents: any[] = [];
	let lastClient: any = null;
	const roomWithEventsOnSameClient = (events: any[]) => {
		currentEvents = events;
		lastClient.getRoom = (roomId: string) =>
			roomId === ROOM_ID
				? {
						getLiveTimeline: () => ({
							getEvents: () => currentEvents
						})
					}
				: null;
	};
	const event = (id: string, extra: Record<string, unknown> = {}) => ({
		getId: () => id,
		...extra
	});

	it('sends one receipt per latest event, even when asked again while it is in flight', async () => {
		const first = event('$first');
		const events: any[] = [first];
		const sendReadReceipt = vi.fn(() => Promise.resolve());
		roomWithEvents(events, sendReadReceipt);

		await Promise.all([
			chatTransportService.markRoomAsRead(ROOM_ID),
			chatTransportService.markRoomAsRead(ROOM_ID),
			chatTransportService.markRoomAsRead(ROOM_ID)
		]);
		expect(sendReadReceipt).toHaveBeenCalledTimes(1);

		const second = event('$second');
		events.push(second);
		await chatTransportService.markRoomAsRead(ROOM_ID);
		expect(sendReadReceipt).toHaveBeenCalledTimes(2);
		expect(sendReadReceipt).toHaveBeenLastCalledWith(second);
	});

	it('gives a caller that joins an in-flight send the real result of that send', async () => {
		let failSend!: (error: Error) => void;
		const sendReadReceipt = vi.fn(
			() =>
				new Promise<void>((_resolve, reject) => {
					failSend = reject;
				})
		);
		roomWithEvents([event('$latest')], sendReadReceipt);

		const first = chatTransportService.markRoomAsRead(ROOM_ID);
		const second = chatTransportService.markRoomAsRead(ROOM_ID);
		failSend(new Error('offline'));

		await expect(first).resolves.toBe(false);
		await expect(second).resolves.toBe(false);
		expect(sendReadReceipt).toHaveBeenCalledTimes(1);
	});

	it('sends the receipt for the newest readable event, not a later one still encrypted or failed', async () => {
		const readable = event('$readable', {
			getType: () => 'm.room.message',
			isEncrypted: () => true,
			isDecryptionFailure: () => false
		});
		const failed = {
			getType: () => 'm.room.message',
			isEncrypted: () => true,
			isDecryptionFailure: () => true
		};
		const stillEncrypted = { getType: () => 'm.room.encrypted' };
		const sendReadReceipt = vi.fn(() => Promise.resolve());
		roomWithEvents([readable, failed, stillEncrypted], sendReadReceipt);

		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(true);
		expect(sendReadReceipt).toHaveBeenCalledWith(readable);
	});

	it('dedupes by event id and forgets it with the Matrix client (no event kept)', async () => {
		const sendReadReceipt = vi.fn(() => Promise.resolve());
		roomWithEvents([event('$same')], sendReadReceipt);
		await chatTransportService.markRoomAsRead(ROOM_ID);

		// Same event id, re-read as a new object: no second receipt.
		roomWithEventsOnSameClient([event('$same')]);
		await chatTransportService.markRoomAsRead(ROOM_ID);
		expect(sendReadReceipt).toHaveBeenCalledTimes(1);

		// A new client (sign-in again, token refresh) starts from scratch.
		roomWithEvents([event('$same')], sendReadReceipt);
		await chatTransportService.markRoomAsRead(ROOM_ID);
		expect(sendReadReceipt).toHaveBeenCalledTimes(2);
	});

	it('retries the same event after a failed send', async () => {
		const latest = event('$latest');
		const sendReadReceipt = vi
			.fn()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(undefined);
		roomWithEvents([latest], sendReadReceipt);

		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(false);
		await expect(
			chatTransportService.markRoomAsRead(ROOM_ID)
		).resolves.toBe(true);
		expect(sendReadReceipt).toHaveBeenCalledTimes(2);
	});
});

describe('chatTransportService reply relation (#435)', () => {
	beforeEach(() => {
		apiPostMessageEventNotification.mockClear();
	});

	const makeServiceFake = () => {
		const sendMessage = vi.fn(async () => ({ event_id: '$new:hs' }));
		return {
			fake: {
				getClient: () => ({}) as any,
				sendMessage
			} as any,
			sendMessage
		};
	};

	it('passes replyToEventId through to the Matrix send as an option', async () => {
		const { fake, sendMessage } = makeServiceFake();
		const result = await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			message: 'antwort',
			sendMailNotification: false,
			isEncrypted: true,
			matrixRoomId: ROOM_ID,
			replyToEventId: '$orig:hs',
			matrixClientServiceOverride: fake
		});
		expect(sendMessage).toHaveBeenCalledWith(ROOM_ID, 'antwort', {
			replyToEventId: '$orig:hs',
			threadRootId: null
		});
		expect(result).toEqual({ success: true, event_id: '$new:hs' });
	});

	it('sends without reply options when not replying', async () => {
		const { fake, sendMessage } = makeServiceFake();
		await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			message: 'normal',
			sendMailNotification: false,
			isEncrypted: true,
			matrixRoomId: ROOM_ID,
			matrixClientServiceOverride: fake
		});
		expect(sendMessage).toHaveBeenCalledWith(ROOM_ID, 'normal', {
			replyToEventId: null,
			threadRootId: null
		});
	});

	it('FE-H01: the metadata notification never carries reply content or ids beyond metadata', async () => {
		const { fake } = makeServiceFake();
		await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			message: 'geheime antwort',
			sendMailNotification: false,
			isEncrypted: true,
			matrixRoomId: ROOM_ID,
			replyToEventId: '$orig:hs',
			matrixClientServiceOverride: fake
		});
		expect(apiPostMessageEventNotification).toHaveBeenCalledTimes(1);
		const payload = apiPostMessageEventNotification.mock
			.calls[0][0] as Record<string, unknown>;
		const serialized = JSON.stringify(payload);
		expect(serialized).not.toContain('geheime antwort');
		expect(serialized).not.toContain('$orig:hs');
	});
});

describe('chatTransportService editing + reactions (#435)', () => {
	afterEach(() => {
		setMatrixClientServiceRef(null);
	});

	it('editTextMessage sends an m.replace edit via the Matrix client', async () => {
		const editMessage = vi.fn(async () => ({ event_id: '$edit:hs' }));
		const override = { getClient: () => ({}), editMessage } as any;

		const result = await chatTransportService.editTextMessage({
			matrixRoomId: ROOM_ID,
			targetEventId: '$orig:hs',
			message: 'korrigiert',
			matrixClientServiceOverride: override
		});

		expect(editMessage).toHaveBeenCalledWith(
			ROOM_ID,
			'$orig:hs',
			'korrigiert'
		);
		expect(result).toEqual({ success: true, event_id: '$edit:hs' });
	});

	it('editTextMessage rejects when the Matrix client is not initialized', async () => {
		const override = { getClient: () => null } as any;

		await expect(
			chatTransportService.editTextMessage({
				matrixRoomId: ROOM_ID,
				targetEventId: '$orig:hs',
				message: 'korrigiert',
				matrixClientServiceOverride: override
			})
		).rejects.toThrow('Matrix client not initialized');
	});

	it('sendReaction sends an m.annotation reaction via the Matrix client', async () => {
		const sendReaction = vi.fn(async () => ({ event_id: '$reaction:hs' }));
		const override = { getClient: () => ({}), sendReaction } as any;

		const result = await chatTransportService.sendReaction({
			matrixRoomId: ROOM_ID,
			targetEventId: '$msg:hs',
			key: '👍',
			matrixClientServiceOverride: override
		});

		expect(sendReaction).toHaveBeenCalledWith(ROOM_ID, '$msg:hs', '👍');
		expect(result).toEqual({ success: true, event_id: '$reaction:hs' });
	});

	it('removeReaction redacts the reaction event via the Matrix client', async () => {
		const redactEvent = vi.fn(async () => ({ event_id: '$redaction:hs' }));
		const override = { getClient: () => ({}), redactEvent } as any;

		const result = await chatTransportService.removeReaction({
			matrixRoomId: ROOM_ID,
			reactionEventId: '$reaction:hs',
			matrixClientServiceOverride: override
		});

		expect(redactEvent).toHaveBeenCalledWith(ROOM_ID, '$reaction:hs');
		expect(result).toEqual({ success: true, event_id: '$redaction:hs' });
	});

	it('redactMessage redacts the message event via the Matrix client', async () => {
		const redactEvent = vi.fn(async () => ({ event_id: '$redaction:hs' }));
		const override = { getClient: () => ({}), redactEvent } as any;

		const result = await chatTransportService.redactMessage({
			matrixRoomId: ROOM_ID,
			targetEventId: '$msg:hs',
			matrixClientServiceOverride: override
		});

		expect(redactEvent).toHaveBeenCalledWith(ROOM_ID, '$msg:hs');
		expect(result).toEqual({ success: true, event_id: '$redaction:hs' });
	});

	it('redactMessage rejects when the Matrix client is not initialized', async () => {
		const override = { getClient: () => null } as any;

		await expect(
			chatTransportService.redactMessage({
				matrixRoomId: ROOM_ID,
				targetEventId: '$msg:hs',
				matrixClientServiceOverride: override
			})
		).rejects.toThrow('Matrix client not initialized');
	});
});

describe('chatTransportService sendTextMessage mentions (#435)', () => {
	beforeEach(() => {
		apiPostMessageEventNotification.mockClear();
	});

	it('passes mentionedUserIds through to the Matrix send as an option', async () => {
		const sendMessage = vi.fn(async () => ({ event_id: '$new:hs' }));
		const fake = { getClient: () => ({}), sendMessage } as any;

		await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			message: 'Hallo @Anna',
			sendMailNotification: false,
			isEncrypted: true,
			matrixRoomId: ROOM_ID,
			mentionedUserIds: ['@anna:hs'],
			matrixClientServiceOverride: fake
		});

		expect(sendMessage).toHaveBeenCalledWith(ROOM_ID, 'Hallo @Anna', {
			replyToEventId: null,
			threadRootId: null,
			mentionedUserIds: ['@anna:hs']
		});
	});

	it('sends without a mentions option when nobody was mentioned', async () => {
		const sendMessage = vi.fn(async () => ({ event_id: '$new:hs' }));
		const fake = { getClient: () => ({}), sendMessage } as any;

		await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			message: 'normal',
			sendMailNotification: false,
			isEncrypted: true,
			matrixRoomId: ROOM_ID,
			matrixClientServiceOverride: fake
		});

		expect(sendMessage).toHaveBeenCalledWith(ROOM_ID, 'normal', {
			replyToEventId: null,
			threadRootId: null,
			mentionedUserIds: undefined
		});
	});
});

describe('explicit feedback metadata after successful Matrix delivery', () => {
	const userId = '@owner:example.org';
	beforeEach(() => {
		localStorage.clear();
		apiPostMessageEventNotification.mockReset().mockResolvedValue({});
	});
	afterEach(() => {
		feedbackMailIntentQueue.stop();
		setMatrixClientServiceRef(null);
		localStorage.clear();
	});
	const service = () => {
		const sendMessage = vi
			.fn()
			.mockResolvedValue({ event_id: '$feedback-text' });
		const sendFileMessage = vi
			.fn()
			.mockResolvedValue({ event_id: '$feedback-file' });
		const value = {
			getClient: () => ({ getUserId: () => userId }),
			sendMessage,
			sendFileMessage
		} as any;
		setMatrixClientServiceRef(value);
		feedbackMailIntentQueue.start(userId);
		return value;
	};
	it('preserves explicit feedback on a text thread and retries only metadata after POST fails', async () => {
		vi.useFakeTimers();
		const client = service();
		apiPostMessageEventNotification.mockRejectedValueOnce(
			new Error('offline')
		);
		const result = await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			matrixRoomId: ROOM_ID,
			message: '[SUPERVISOR_FEEDBACK] private counselling',
			sendMailNotification: true,
			isEncrypted: true,
			feedbackMailIntent: true,
			threadRootId: '$root',
			matrixClientServiceOverride: client
		});
		expect(result).toEqual({ success: true, event_id: '$feedback-text' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(client.sendMessage).toHaveBeenCalledOnce();
		expect(apiPostMessageEventNotification).toHaveBeenCalledTimes(2);
		expect(apiPostMessageEventNotification.mock.calls[1][0]).toEqual({
			roomId: ROOM_ID,
			matrixEventId: '$feedback-text',
			matrixRoom: true,
			threadRootId: '$root',
			feedbackMailIntent: true
		});
		expect(
			JSON.stringify(apiPostMessageEventNotification.mock.calls)
		).not.toContain('private');
		vi.useRealTimers();
	});
	it('preserves explicit feedback for a threaded attachment without file contents or names in metadata', async () => {
		const client = service();
		await chatTransportService.sendFileMessage(
			ROOM_ID,
			new File(['private counselling'], 'private.pdf'),
			{
				feedbackMailIntent: true,
				threadRootId: '$root',
				senderDisplayName: 'private person'
			}
		);
		await feedbackMailIntentQueue.flush();
		expect(client.sendFileMessage).toHaveBeenCalledOnce();
		expect(apiPostMessageEventNotification).toHaveBeenCalledWith({
			roomId: ROOM_ID,
			matrixEventId: '$feedback-file',
			matrixRoom: true,
			threadRootId: '$root',
			feedbackMailIntent: true
		});
		expect(
			JSON.stringify(apiPostMessageEventNotification.mock.calls)
		).not.toContain('private');
	});
	it('sends passage replies into supervision through the same feedback path (#2505)', async () => {
		const client = service();
		client.sendPassageReplies = vi
			.fn()
			.mockResolvedValue({ event_id: '$feedback-passages' });
		await chatTransportService.sendPassageReplies({
			matrixRoomId: ROOM_ID,
			replies: [],
			typedText: 'private counselling',
			labels: { voice: () => '' },
			feedbackMailIntent: true,
			matrixClientServiceOverride: client
		} as any);
		await feedbackMailIntentQueue.flush();
		expect(apiPostMessageEventNotification).toHaveBeenCalledWith({
			roomId: ROOM_ID,
			matrixEventId: '$feedback-passages',
			matrixRoom: true,
			threadRootId: null,
			feedbackMailIntent: true
		});
		expect(
			JSON.stringify(apiPostMessageEventNotification.mock.calls)
		).not.toContain('private');
	});
	it('sends passage replies into a thread and announces them for that thread', async () => {
		const client = service();
		client.sendPassageReplies = vi
			.fn()
			.mockResolvedValue({ event_id: '$thread-passages' });
		await chatTransportService.sendPassageReplies({
			matrixRoomId: ROOM_ID,
			replies: [],
			typedText: '',
			labels: { voice: () => '' },
			threadRootId: '$root',
			matrixClientServiceOverride: client
		} as any);
		expect(client.sendPassageReplies).toHaveBeenCalledWith(
			ROOM_ID,
			[],
			'',
			expect.anything(),
			{ threadRootId: '$root' }
		);
		expect(apiPostMessageEventNotification).toHaveBeenCalledWith(
			expect.objectContaining({
				roomId: ROOM_ID,
				threadRootId: '$root',
				matrixEventId: '$thread-passages'
			})
		);
	});
	it('does not infer feedback from a VISIBLE_TO aside or a supervisor metadata flag', async () => {
		const client = service();
		await chatTransportService.sendTextMessage({
			roomIdOrSessionId: ROOM_ID,
			matrixRoomId: ROOM_ID,
			message: '[VISIBLE_TO:someone] private aside',
			supervisorMessage: true,
			sendMailNotification: true,
			isEncrypted: true,
			matrixClientServiceOverride: client
		});
		expect(
			apiPostMessageEventNotification.mock.calls[0][0]
		).not.toHaveProperty('feedbackMailIntent', true);
		expect(localStorage.length).toBe(0);
	});
	it('never creates feedback metadata or a queue hint when Matrix delivery fails', async () => {
		const client = service();
		client.sendMessage.mockRejectedValueOnce(
			new Error('Matrix unavailable')
		);
		await expect(
			chatTransportService.sendTextMessage({
				roomIdOrSessionId: ROOM_ID,
				matrixRoomId: ROOM_ID,
				message: 'private',
				sendMailNotification: true,
				isEncrypted: true,
				feedbackMailIntent: true,
				matrixClientServiceOverride: client
			})
		).rejects.toThrow('Matrix unavailable');
		expect(apiPostMessageEventNotification).not.toHaveBeenCalled();
		expect(localStorage.length).toBe(0);
	});
});

// ORISO-Admin#1518 follow-up: a person removed from a Gesprächskreis must leave
// its running call even when the removal reached a freshly refreshed Matrix
// client, whose first sync omits rooms the user was banned from.
describe('getMyMatrixRoomMembership / onMatrixInitialSync', () => {
	afterEach(() => setMatrixClientServiceRef(null));

	const clientWith = (
		rooms: Record<string, string>,
		synced: boolean
	): Record<string, unknown> & { emitSync: (state: string) => void } => {
		const listeners = new Set<(state: string) => void>();
		return {
			getRoom: (id: string) =>
				id in rooms ? { getMyMembership: () => rooms[id] } : null,
			isInitialSyncComplete: () => synced,
			on: (_event: string, fn: (state: string) => void) =>
				listeners.add(fn),
			off: (_event: string, fn: (state: string) => void) =>
				listeners.delete(fn),
			emitSync: (state: string) => listeners.forEach((fn) => fn(state))
		};
	};

	it('reports the membership of a known room', () => {
		const client = clientWith({ [ROOM_ID]: 'ban' }, true);
		setMatrixClientServiceRef({ getClient: () => client } as any);
		expect(chatTransportService.getMyMatrixRoomMembership(ROOM_ID)).toBe(
			'ban'
		);
	});

	it('treats a room missing from a completed sync as left', () => {
		const client = clientWith({}, true);
		setMatrixClientServiceRef({ getClient: () => client } as any);
		expect(chatTransportService.getMyMatrixRoomMembership(ROOM_ID)).toBe(
			'leave'
		);
	});

	it('does not know yet before the first sync', () => {
		const client = clientWith({}, false);
		setMatrixClientServiceRef({ getClient: () => client } as any);
		expect(
			chatTransportService.getMyMatrixRoomMembership(ROOM_ID)
		).toBeNull();
	});

	// FE#2694: only a room the first sync has not reached yet is "loading";
	// without a client, or once the sync is through, nothing is pending.
	it('treats a room as pending only while the first sync is still running', () => {
		setMatrixClientServiceRef({
			getClient: () => clientWith({}, false)
		} as any);
		expect(chatTransportService.isMatrixRoomPending(ROOM_ID)).toBe(true);

		setMatrixClientServiceRef({
			getClient: () => clientWith({ [ROOM_ID]: 'join' }, false)
		} as any);
		expect(chatTransportService.isMatrixRoomPending(ROOM_ID)).toBe(false);

		setMatrixClientServiceRef({
			getClient: () => clientWith({}, true)
		} as any);
		expect(chatTransportService.isMatrixRoomPending(ROOM_ID)).toBe(false);

		setMatrixClientServiceRef(null);
		expect(chatTransportService.isMatrixRoomPending(ROOM_ID)).toBe(false);
	});

	it('calls back once when the first sync completes', () => {
		const client = clientWith({}, false);
		setMatrixClientServiceRef({ getClient: () => client } as any);
		const synced = vi.fn();
		chatTransportService.onMatrixInitialSync(synced);

		client.emitSync('RECONNECTING');
		expect(synced).not.toHaveBeenCalled();
		client.emitSync('PREPARED');
		client.emitSync('PREPARED');
		expect(synced).toHaveBeenCalledTimes(1);
	});

	it('also calls back when sync recovers from an error straight to SYNCING', () => {
		const client = clientWith({}, false);
		setMatrixClientServiceRef({ getClient: () => client } as any);
		const synced = vi.fn(() => true);
		chatTransportService.onMatrixInitialSync(synced);

		client.emitSync('ERROR');
		expect(synced).not.toHaveBeenCalled();
		client.emitSync('SYNCING');
		client.emitSync('SYNCING');
		expect(synced).toHaveBeenCalledTimes(1);
	});

	it('keeps waiting while the callback cannot decide yet', () => {
		const client = clientWith({}, false);
		setMatrixClientServiceRef({ getClient: () => client } as any);
		const synced = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
		chatTransportService.onMatrixInitialSync(synced);

		client.emitSync('PREPARED');
		client.emitSync('SYNCING');
		client.emitSync('SYNCING');
		expect(synced).toHaveBeenCalledTimes(2);
	});
});

describe('matrixRoomWindowHoldsStateBeforeMoreHistory (Dev test 2 Dec 2026)', () => {
	afterEach(() => setMatrixClientServiceRef(null));

	type Fake = { isState: () => boolean };
	const message: Fake = { isState: () => false };
	const state: Fake = { isState: () => true };
	const times = (event: Fake, count: number) =>
		Array.from({ length: count }, () => event);
	const withWindow = (events: Fake[], token: string | null = 'older') => {
		const live = {
			getEvents: () => events,
			getPaginationToken: () => token
		};
		const room = { roomId: ROOM_ID, getLiveTimeline: () => live };
		const client = {
			getRoom: () => room,
			scrollback: vi.fn(async () => room)
		};
		setMatrixClientServiceRef({
			getClient: () => client,
			waitUntilReady: async () => {}
		} as any);
		return events;
	};
	const check = () =>
		chatTransportService.matrixRoomWindowHoldsStateBeforeMoreHistory(
			ROOM_ID
		);

	it('is true when handover state took message slots of a full sync window', () => {
		withWindow([...times(message, 16), ...times(state, 4)]);
		expect(check()).toBe(true);
	});

	it('is false for one state event beside a full window of messages (#1718)', () => {
		withWindow([...times(message, 20), state]);
		expect(check()).toBe(false);
	});

	it('is false for a window of plain messages (#1718 contract)', () => {
		withWindow(times(message, 20));
		expect(check()).toBe(false);
	});

	it('is false for a young room whose whole history fits the window', () => {
		withWindow([...times(state, 6), ...times(message, 5)]);
		expect(check()).toBe(false);
	});

	it('is false when the window already reaches the start of the room', () => {
		withWindow([...times(message, 16), ...times(state, 4)], null);
		expect(check()).toBe(false);
	});

	it('ignores events that earlier back-pagination added to the live timeline', async () => {
		const events = withWindow(times(message, 20));
		await chatTransportService.loadEarlierMatrixRoomMessages(ROOM_ID);
		// The older page brought room creation state in front of the window.
		events.unshift(...times(state, 6), ...times(message, 10));
		expect(check()).toBe(false);
	});
});
