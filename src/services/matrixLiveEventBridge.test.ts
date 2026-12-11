// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { createRequire } from 'module';
import { MatrixEvent } from 'matrix-js-sdk';
import { matrixRtcMembership } from './matrixRtcActiveMembership';
import { MatrixLiveEventBridge } from './matrixLiveEventBridge';
import { forgetSettledCalls, rememberSettledCall } from './settledCalls';

// Hoisted above the imports by vitest: endpoints/runtimeConfig read these
// REACT_APP_* vars at module load (transitively via CallManager).
vi.hoisted(() => {
	const env = process.env as Record<string, string>;
	env.REACT_APP_API_URL = 'http://localhost:9001';
	env.REACT_APP_KEYCLOAK_REALM = 'oriso';
});

// The bridge lazy-requires CallManager and videoCallHelpers inside its
// handlers (to dodge a circular import with matrixClientService). Those real
// modules pull in a heavy transitive graph (matrix-js-sdk webrtc, lottie,
// endpoints). Because the bridge uses CommonJS require() (not a static ESM
// import), vitest's vi.mock does not intercept it. Instead we intercept the
// underlying Node module loader for exactly these two specifiers and return
// lightweight stubs — keeping the test deterministic and free of the heavy
// call/video subsystem. The bridge only require()s these lazily inside its
// handlers (never at import time), so patching here — after the imports — is
// still in place before any test triggers a handler.
const receiveCall = vi.fn();
const endCall = vi.fn();
const endCallIfMatching = vi.fn();
const isVideoCallFromMatrixInviteContent = vi.fn(
	(_content: unknown): boolean => false
);

const nodeRequire = createRequire(import.meta.url);
const Module = nodeRequire('module') as {
	_load: (...args: unknown[]) => unknown;
};
const originalLoad = Module._load;
Module._load = function patchedLoad(this: unknown, ...args: unknown[]) {
	const request = args[0];
	if (request === './CallManager') {
		return {
			callManager: {
				receiveCall: (...callArgs: unknown[]) =>
					receiveCall(...callArgs),
				endCall: (...callArgs: unknown[]) => endCall(...callArgs),
				endCallIfMatching: (...callArgs: unknown[]) =>
					endCallIfMatching(...callArgs)
			}
		};
	}
	if (request === '../utils/videoCallHelpers') {
		return {
			isVideoCallFromMatrixInviteContent: (content: unknown) =>
				isVideoCallFromMatrixInviteContent(content)
		};
	}
	return originalLoad.apply(this, args);
};

const ROOM_ID = '!room:matrix.example.org';
const MY_USER_ID = '@me:matrix.example.org';
const OTHER_USER_ID = '@peer:matrix.example.org';

type Listener = (...args: any[]) => void;

/**
 * Minimal Matrix client double: enough EventEmitter surface for the bridge
 * (on / removeAllListeners) plus getUserId and a manual emit helper.
 */
const createFakeMatrixClient = (userId = MY_USER_ID) => {
	const listeners = new Map<string, Set<Listener>>();
	const event = {
		on: (event: string, listener: Listener) => {
			if (!listeners.has(event)) {
				listeners.set(event, new Set());
			}
			listeners.get(event)!.add(listener);
		},
		removeAllListeners: (event: string) => {
			listeners.delete(event);
		},
		removeListener: (event: string, listener: Listener) => {
			listeners.get(event)?.delete(listener);
		},
		getUserId: () => userId,
		listenerCount: (event: string) => listeners.get(event)?.size || 0,
		emit: (event: string, ...args: any[]) => {
			listeners.get(event)?.forEach((listener) => listener(...args));
		}
	};
	return event;
};

const makeEvent = (overrides: Record<string, any> = {}) => {
	const {
		type = 'm.room.message',
		content = {},
		sender = OTHER_USER_ID,
		ts = Date.now(),
		id = '$evt:matrix.example.org'
	} = overrides;
	let currentType = type;
	let currentContent = content;
	const listeners = new Map<string, Set<Listener>>();
	const event = {
		getType: () => currentType,
		getContent: () => currentContent,
		getSender: () => sender,
		getTs: () => ts,
		getLocalAge: () => Date.now() - ts,
		getId: () => id,
		on: (event: string, listener: Listener) => {
			if (!listeners.has(event)) listeners.set(event, new Set());
			listeners.get(event)!.add(listener);
		},
		off: (event: string, listener: Listener) => {
			listeners.get(event)?.delete(listener);
		},
		emitDecrypted: (
			clearEvent?: { type: string; content: Record<string, any> },
			error?: Error
		) => {
			if (clearEvent && !error) {
				currentType = clearEvent.type;
				currentContent = clearEvent.content;
			}
			listeners
				.get('Event.decrypted')
				?.forEach((listener) => listener(event, error));
		}
	};
	return event;
};

const room = { roomId: ROOM_ID };

describe('MatrixLiveEventBridge initialize / timeline binding', () => {
	let bridge: MatrixLiveEventBridge;
	let client: ReturnType<typeof createFakeMatrixClient>;

	beforeEach(() => {
		receiveCall.mockClear();
		endCall.mockClear();
		endCallIfMatching.mockClear();
		isVideoCallFromMatrixInviteContent.mockClear();
		isVideoCallFromMatrixInviteContent.mockReturnValue(false);
		bridge = new MatrixLiveEventBridge();
		client = createFakeMatrixClient();
	});

	afterEach(() => {
		bridge.destroy();
	});

	it('attaches a Room.timeline listener on initialize and marks itself initialized', () => {
		expect(bridge.isInitialized()).toBe(false);

		bridge.initialize(client as any);

		expect(bridge.isInitialized()).toBe(true);
		expect(bridge.getClient()).toBe(client);
		expect(client.listenerCount('Room.timeline')).toBe(1);
	});

	it('ignores historical events (toStartOfTimeline === true)', () => {
		bridge.initialize(client as any);
		const callback = vi.fn();
		bridge.on('directMessage', callback);

		// Historical playback (scroll-back / initial sync backfill).
		client.emit('Room.timeline', makeEvent(), room, true);

		expect(callback).not.toHaveBeenCalled();
	});

	it('forwards metadata-only directMessage for live m.room.message events', () => {
		bridge.initialize(client as any);
		const callback = vi.fn();
		bridge.on('directMessage', callback);

		client.emit(
			'Room.timeline',
			makeEvent({ content: { msgtype: 'm.text', body: 'secret body' } }),
			room,
			false
		);

		expect(callback).toHaveBeenCalledTimes(1);
		const payload = callback.mock.calls[0][0];
		expect(payload).toMatchObject({
			roomId: ROOM_ID,
			sender: OTHER_USER_ID,
			isOwnMessage: false,
			msgtype: 'm.text'
		});
		// Bodies never cross into the bridged event (Matrix privacy boundary).
		expect(JSON.stringify(payload)).not.toContain('secret body');
	});

	// Call answers carry the SDP of the answering side. No subscriber needs it,
	// so it must not cross the bridge under any event name (replaces the
	// retired Cypress spec matrix-live-event-bridge, FE#2572).
	it('does not forward m.call.answer payloads to any subscriber', () => {
		bridge.initialize(client as any);
		const triggerEvent = vi.spyOn(bridge as any, 'triggerEvent');

		client.emit(
			'Room.timeline',
			makeEvent({
				type: 'm.call.answer',
				content: {
					call_id: 'call-1',
					version: 1,
					answer: { type: 'answer', sdp: 'v=0 secret sdp' }
				}
			}),
			room,
			false
		);

		expect(triggerEvent).not.toHaveBeenCalled();
		expect(receiveCall).not.toHaveBeenCalled();
		expect(endCall).not.toHaveBeenCalled();
		expect(endCallIfMatching).not.toHaveBeenCalled();
	});

	// FE#1435: UserService posts this notice as the accepting counsellor into
	// the enquiry room, where the agency's other counsellors sit as silent
	// members (InquiryAcceptanceNoticeDelivery). It is their takeover signal.
	it('flags the enquiry-accepted system notice, and nothing else', () => {
		bridge.initialize(client as any);
		const callback = vi.fn();
		bridge.on('directMessage', callback);
		const notice = (type: string) =>
			makeEvent({
				content: {
					msgtype: 'm.text',
					body: `[SYSTEM_NOTIFICATION]${JSON.stringify({
						type,
						title: 'Anfrage angenommen',
						acceptance: { sessionId: 262 }
					})}`
				}
			});

		client.emit('Room.timeline', notice('INQUIRY_ACCEPTED'), room, false);
		client.emit('Room.timeline', notice('USER_LEFT_CHAT'), room, false);
		client.emit(
			'Room.timeline',
			makeEvent({
				content: { msgtype: 'm.text', body: 'INQUIRY_ACCEPTED' }
			}),
			room,
			false
		);

		expect(callback.mock.calls.map(([p]) => p.enquiryAccepted)).toEqual([
			true,
			false,
			false
		]);
		expect(JSON.stringify(callback.mock.calls[0][0])).not.toContain(
			'Anfrage angenommen'
		);
	});

	// #2860: a call room's identity, reaction and ring events reloaded the open
	// chat, the session list and the notification feed on every arrival.
	it('does not report events of a dedicated call room as messages', () => {
		bridge.initialize(client as any);
		const callback = vi.fn();
		bridge.on('directMessage', callback);
		const callRoom = {
			roomId: '!call:matrix.example.org',
			currentState: {
				getStateEvents: (type: string, stateKey: string) =>
					type === 'org.oriso.call.binding' && stateKey === ''
						? { getContent: () => ({ call_id: 'call-1' }) }
						: null
			}
		};
		const encrypted = makeEvent({ type: 'm.room.encrypted' });

		client.emit('Room.timeline', encrypted, callRoom, false);
		encrypted.emitDecrypted({
			type: 'm.reaction',
			content: {}
		});
		client.emit(
			'Room.timeline',
			makeEvent({ content: { msgtype: 'm.text', body: 'x' } }),
			callRoom,
			false
		);

		expect(callback).not.toHaveBeenCalled();
	});

	it('still reports encrypted events of a conversation room', () => {
		bridge.initialize(client as any);
		const callback = vi.fn();
		bridge.on('directMessage', callback);
		const chatRoom = {
			roomId: ROOM_ID,
			currentState: { getStateEvents: () => null }
		};

		client.emit(
			'Room.timeline',
			makeEvent({ type: 'm.room.encrypted' }),
			chatRoom,
			false
		);

		expect(callback).toHaveBeenCalledTimes(1);
		expect(callback.mock.calls[0][0]).toMatchObject({ roomId: ROOM_ID });
	});

	it('refreshes metadata only once when an encrypted message decrypts later', () => {
		bridge.initialize(client as any);
		const callback = vi.fn();
		bridge.on('directMessage', callback);
		const event = makeEvent({ type: 'm.room.encrypted' });

		client.emit('Room.timeline', event, room, false);
		event.emitDecrypted({
			type: 'm.room.message',
			content: { msgtype: 'm.text', body: 'secret body' }
		});

		expect(callback).toHaveBeenCalledTimes(1);
	});
});

describe('MatrixLiveEventBridge call-invite de-dupe & stale handling', () => {
	let bridge: MatrixLiveEventBridge;
	let client: ReturnType<typeof createFakeMatrixClient>;

	const emitInvite = (overrides: Record<string, any> = {}) =>
		client.emit(
			'Room.timeline',
			makeEvent({ type: 'm.call.invite', ...overrides }),
			room,
			false
		);

	beforeEach(() => {
		receiveCall.mockClear();
		endCall.mockClear();
		endCallIfMatching.mockClear();
		isVideoCallFromMatrixInviteContent.mockClear();
		isVideoCallFromMatrixInviteContent.mockReturnValue(false);
		bridge = new MatrixLiveEventBridge();
		client = createFakeMatrixClient();
		bridge.initialize(client as any);
	});

	afterEach(() => {
		bridge.destroy();
	});

	it('ignores stale call invites older than 10s (history/replay on login)', () => {
		emitInvite({
			content: { call_id: 'call-stale' },
			ts: Date.now() - 60_000
		});

		expect(receiveCall).not.toHaveBeenCalled();
	});

	it('recovers an old Element Call invite when the call room still has active MatrixRTC membership', () => {
		const callRoomId = '!active-call:matrix.example.org';
		const activeCallRoom = { roomId: callRoomId };
		(client as any).getRoom = vi.fn((roomId: string) =>
			roomId === callRoomId ? activeCallRoom : null
		);
		const membershipSpy = vi
			.spyOn(matrixRtcMembership, 'callRoomLiveness')
			.mockReturnValue(true);

		emitInvite({
			content: {
				call_id: 'call-active-after-reload',
				is_element_call: true,
				is_group_call: false,
				is_video: false,
				call_room_id: callRoomId
			},
			ts: Date.now() - 60_000
		});

		expect(receiveCall).toHaveBeenCalledWith(
			callRoomId,
			false,
			'call-active-after-reload',
			OTHER_USER_ID,
			false,
			ROOM_ID,
			true
		);
		membershipSpy.mockRestore();
	});

	it('does not ring an old invite when the call room liveness is unknown', () => {
		const callRoomId = '!unknown-call:matrix.example.org';
		(client as any).getRoom = vi.fn((roomId: string) =>
			roomId === callRoomId ? { roomId: callRoomId } : null
		);
		const membershipSpy = vi
			.spyOn(matrixRtcMembership, 'callRoomLiveness')
			.mockReturnValue(null);

		emitInvite({
			content: {
				call_id: 'call-unknown-after-reload',
				is_element_call: true,
				is_group_call: false,
				is_video: false,
				call_room_id: callRoomId
			},
			ts: Date.now() - 60_000
		});

		expect(receiveCall).not.toHaveBeenCalled();
		membershipSpy.mockRestore();
	});

	it.each([
		['a live member in the room state', true],
		['only a left membership in the room state', false],
		['no readable room state', false]
	] as const)(
		'rings an old invite after reload only on real live state (%s)',
		(_label, rings) => {
			const callRoomId = '!real-state-call:matrix.example.org';
			const live = {
				application: 'm.call',
				call_id: '',
				device_id: 'D',
				focus_active: {
					type: 'livekit',
					focus_selection: 'oldest_membership'
				},
				foci_preferred: []
			};
			const events =
				_label === 'a live member in the room state'
					? [live]
					: _label === 'only a left membership in the room state'
						? [{}]
						: null;
			const callRoom = {
				roomId: callRoomId,
				getLiveTimeline: () => ({
					getState: () =>
						events === null
							? undefined
							: {
									getStateEvents: (type: string) =>
										type ===
										'org.matrix.msc3401.call.member'
											? events.map((content) => ({
													getContent: () => content,
													getSender: () =>
														OTHER_USER_ID,
													getTs: () =>
														Date.now() - 1000
												}))
											: []
								}
				}),
				hasMembershipState: (userId: string) => userId === OTHER_USER_ID
			};
			(client as any).getRoom = vi.fn((roomId: string) =>
				roomId === callRoomId ? callRoom : null
			);
			(client as any).matrixRTC = {
				getRoomSession: () => ({ memberships: [] })
			};

			const callId = `call-real-state-${String(rings)}-${events === null}`;
			emitInvite({
				content: {
					call_id: callId,
					is_element_call: true,
					is_group_call: false,
					is_video: false,
					call_room_id: callRoomId
				},
				ts: Date.now() - 60_000
			});

			const rang = receiveCall.mock.calls.some(
				(args) => args[2] === callId
			);
			expect(rang).toBe(rings);
		}
	);

	it.each(['timeline', 'decryption'] as const)(
		'ignores an explicitly expired one-to-one invite delivered through %s despite retained caller membership',
		(delivery) => {
			const callRoomId = '!retained-call:matrix.example.org';
			const content = {
				call_id: 'expired-one-to-one',
				call_room_id: callRoomId,
				is_element_call: true,
				is_group_call: false,
				lifetime: 60_000
			};
			const clearInvite = { type: 'org.oriso.call.invite', content };
			const sentAt = Date.now();
			const event = makeEvent(
				delivery === 'timeline'
					? { ...clearInvite, ts: sentAt }
					: { type: 'm.room.encrypted', ts: sentAt }
			);
			const sourceRoom = {
				...room,
				getLiveTimeline: () => ({ getEvents: () => [event] })
			};
			Object.assign(client, {
				getRoom: () => ({ roomId: callRoomId }),
				isInitialSyncComplete: () => true
			});
			const membershipSpy = vi
				.spyOn(matrixRtcMembership, 'callRoomLiveness')
				.mockReturnValue(true);
			vi.useFakeTimers();
			try {
				vi.setSystemTime(
					sentAt + (delivery === 'timeline' ? 60_000 : 0)
				);
				client.emit('Room.timeline', event, sourceRoom, false, false, {
					liveEvent: delivery === 'decryption'
				});
				if (delivery === 'decryption') {
					vi.setSystemTime(sentAt + 60_000);
					event.emitDecrypted(clearInvite);
				}

				expect(receiveCall).not.toHaveBeenCalled();
			} finally {
				membershipSpy.mockRestore();
				vi.useRealTimers();
			}
		}
	);

	it.each([
		{ serverAge: 2000, timestampOffset: -120_000, rings: true },
		{ serverAge: 90_000, timestampOffset: 30_000, rings: false }
	])(
		'uses the homeserver age ($serverAge ms) to expire a one-to-one offer despite client clock skew',
		({ serverAge, timestampOffset, rings }) => {
			const callRoomId = '!retained-call:matrix.example.org';
			const event = new MatrixEvent({
				type: 'org.oriso.call.invite',
				room_id: ROOM_ID,
				sender: OTHER_USER_ID,
				origin_server_ts: Date.now() + timestampOffset,
				unsigned: { age: serverAge },
				content: {
					call_id: 'one-to-one',
					call_room_id: callRoomId,
					is_element_call: true,
					lifetime: 60_000
				}
			});
			Object.assign(client, { getRoom: () => ({ roomId: callRoomId }) });
			const membershipSpy = vi
				.spyOn(matrixRtcMembership, 'callRoomLiveness')
				.mockReturnValue(true);
			try {
				client.emit('Room.timeline', event, room, false);
				expect(receiveCall).toHaveBeenCalledTimes(rings ? 1 : 0);
			} finally {
				membershipSpy.mockRestore();
			}
		}
	);

	describe('group-call invite age limit (#2481)', () => {
		const callRoomId = '!group-call:matrix.example.org';
		const groupInvite = (callId: string, sentAt: number) =>
			makeEvent({
				type: 'org.oriso.call.invite',
				content: {
					call_id: callId,
					call_room_id: callRoomId,
					is_element_call: true,
					is_group_call: true,
					is_video: true,
					lifetime: 60_000
				},
				ts: sentAt
			});
		let membershipSpy: ReturnType<typeof vi.spyOn>;

		beforeEach(() => {
			Object.assign(client, {
				getRoom: (roomId: string) =>
					roomId === callRoomId ? { roomId } : null
			});
			// The group call is still running: someone else is in it.
			membershipSpy = vi
				.spyOn(matrixRtcMembership, 'callRoomLiveness')
				.mockReturnValue(true);
		});

		afterEach(() => {
			membershipSpy.mockRestore();
		});

		it('does not ring an old group invite delivered on the timeline', () => {
			client.emit(
				'Room.timeline',
				groupInvite('old-group', Date.now() - 5 * 60_000),
				room,
				false
			);

			expect(receiveCall).not.toHaveBeenCalled();
		});

		it('does not ring an old group invite found by the reload scan', () => {
			const old = groupInvite('old-group-sync', Date.now() - 5 * 60_000);
			Object.assign(client, {
				getRooms: () => [
					{
						...room,
						getLiveTimeline: () => ({ getEvents: () => [old] })
					}
				]
			});

			client.emit('sync', 'PREPARED', null);

			expect(receiveCall).not.toHaveBeenCalled();
		});

		it('still rings a fresh group invite', () => {
			client.emit(
				'Room.timeline',
				groupInvite('fresh-group', Date.now() - 2_000),
				room,
				false
			);

			expect(receiveCall).toHaveBeenCalledExactlyOnceWith(
				callRoomId,
				true,
				'fresh-group',
				OTHER_USER_ID,
				true,
				ROOM_ID,
				true
			);
		});

		it('still rings a group invite recovered after a reload inside its lifetime', () => {
			const recent = groupInvite('recent-group', Date.now() - 30_000);
			Object.assign(client, {
				getRooms: () => [
					{
						...room,
						getLiveTimeline: () => ({ getEvents: () => [recent] })
					}
				]
			});

			client.emit('sync', 'PREPARED', null);

			expect(receiveCall).toHaveBeenCalledExactlyOnceWith(
				callRoomId,
				true,
				'recent-group',
				OTHER_USER_ID,
				true,
				ROOM_ID,
				true
			);
		});

		/*
		 * dev.oriso.org, 4 Dec 2026: people left a call one participant
		 * stayed in, and it rang for them again. A replaced Matrix client
		 * (token refresh) or a reload empties the bridge's own memory of
		 * the invitation; the call room is still occupied, so inside the
		 * invitation's lifetime it rang a second time.
		 */
		describe('a call this person already answered, declined or left', () => {
			const recentIn = (callId: string) => {
				const recent = groupInvite(callId, Date.now() - 30_000);
				Object.assign(client, {
					getRooms: () => [
						{
							...room,
							getLiveTimeline: () => ({
								getEvents: () => [recent]
							})
						}
					]
				});
				return recent;
			};

			beforeEach(() => forgetSettledCalls());
			afterEach(() => forgetSettledCalls());

			it('does not ring again from the scan after the client was replaced', () => {
				recentIn('left-group');
				rememberSettledCall(MY_USER_ID, 'left-group');

				client.emit('sync', 'PREPARED', null);

				expect(receiveCall).not.toHaveBeenCalled();
			});

			it('does not ring again when the new client replays the timeline', () => {
				const recent = recentIn('left-group-timeline');
				rememberSettledCall(MY_USER_ID, 'left-group-timeline');

				client.emit('Room.timeline', recent, room, false);

				expect(receiveCall).not.toHaveBeenCalled();
			});

			it('still rings a new call in the same conversation', () => {
				recentIn('next-group');
				rememberSettledCall(MY_USER_ID, 'left-group');

				client.emit('sync', 'PREPARED', null);

				expect(receiveCall).toHaveBeenCalledExactlyOnceWith(
					callRoomId,
					true,
					'next-group',
					OTHER_USER_ID,
					true,
					ROOM_ID,
					true
				);
			});

			it('still rings for another account on the same browser', () => {
				recentIn('left-group');
				rememberSettledCall('@other:matrix.example.org', 'left-group');

				client.emit('sync', 'PREPARED', null);

				expect(receiveCall).toHaveBeenCalledTimes(1);
			});
		});
	});

	it('keeps a live offer eligible during delayed decryption despite client clock skew', async () => {
		vi.useFakeTimers();
		try {
			const receivedAt = Date.now();
			const invite = new MatrixEvent({
				type: 'm.room.encrypted',
				room_id: ROOM_ID,
				sender: OTHER_USER_ID,
				origin_server_ts: receivedAt - 120_000,
				unsigned: { age: 2000 }
			});
			const sourceRoom = {
				...room,
				getLiveTimeline: () => ({ getEvents: () => [invite] })
			};
			Object.assign(client, { isInitialSyncComplete: () => true });
			client.emit('Room.timeline', invite, sourceRoom, false, false, {
				liveEvent: true
			});
			vi.setSystemTime(receivedAt + 15_000);
			const clearEvent = {
				type: 'org.oriso.call.invite',
				content: {
					call_id: 'delayed-one-to-one',
					is_element_call: true,
					lifetime: 60_000
				}
			};
			const decryptEvent = vi.fn().mockResolvedValue({ clearEvent });
			await invite.attemptDecryption({ decryptEvent } as Parameters<
				MatrixEvent['attemptDecryption']
			>[0]);

			expect(receiveCall).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it('retries a stale Element Call invite after membership state finishes syncing', () => {
		const callRoomId = '!late-membership:matrix.example.org';
		const historicalInvite = makeEvent({
			type: 'org.oriso.call.invite',
			content: {
				call_id: 'call-late-membership',
				is_element_call: true,
				is_group_call: false,
				is_video: false,
				call_room_id: callRoomId
			},
			ts: Date.now() - 60_000
		});
		(client as any).getRoom = vi.fn(() => null);

		client.emit('Room.timeline', historicalInvite, room, false);
		expect(receiveCall).not.toHaveBeenCalled();

		(client as any).getRooms = vi.fn(() => [
			{
				roomId: ROOM_ID,
				getLiveTimeline: () => ({ getEvents: () => [historicalInvite] })
			}
		]);
		(client as any).getRoom = vi.fn((roomId: string) =>
			roomId === callRoomId ? { roomId } : null
		);
		const membershipSpy = vi
			.spyOn(matrixRtcMembership, 'callRoomLiveness')
			.mockReturnValue(true);

		client.emit('sync', 'SYNCING', null);

		expect(receiveCall).toHaveBeenCalledWith(
			callRoomId,
			false,
			'call-late-membership',
			OTHER_USER_ID,
			false,
			ROOM_ID,
			true
		);
		membershipSpy.mockRestore();
	});

	it('scans the synced timeline after reload for an active Element Call invite', () => {
		const callRoomId = '!active-call:matrix.example.org';
		const historicalInvite = makeEvent({
			type: 'org.oriso.call.invite',
			content: {
				call_id: 'call-active-in-sync',
				is_element_call: true,
				is_group_call: false,
				is_video: false,
				call_room_id: callRoomId
			},
			ts: Date.now() - 60_000
		});
		const syncedSignalRoom = {
			roomId: ROOM_ID,
			getLiveTimeline: () => ({ getEvents: () => [historicalInvite] })
		};
		const activeCallRoom = { roomId: callRoomId };
		(client as any).getRooms = vi.fn(() => [syncedSignalRoom]);
		(client as any).getRoom = vi.fn((roomId: string) =>
			roomId === callRoomId ? activeCallRoom : null
		);
		const membershipSpy = vi
			.spyOn(matrixRtcMembership, 'callRoomLiveness')
			.mockReturnValue(true);

		client.emit('sync', 'PREPARED', null);

		expect(receiveCall).toHaveBeenCalledWith(
			callRoomId,
			false,
			'call-active-in-sync',
			OTHER_USER_ID,
			false,
			ROOM_ID,
			true
		);
		membershipSpy.mockRestore();
	});

	it('stops active-call recovery after two sync scans without a candidate', () => {
		const getRooms = vi.fn(() => []);
		(client as any).getRooms = getRooms;

		client.emit('sync', 'PREPARED', null);
		client.emit('sync', 'SYNCING', 'PREPARED');
		client.emit('sync', 'SYNCING', 'SYNCING');

		expect(getRooms).toHaveBeenCalledTimes(2);
		expect(receiveCall).not.toHaveBeenCalled();
	});

	it('recovers an older active invite when the newest candidate was already processed', () => {
		const newestCallRoomId = '!newest-call:matrix.example.org';
		const olderCallRoomId = '!older-call:matrix.example.org';
		emitInvite({
			content: {
				call_id: 'already-processed',
				is_element_call: true,
				call_room_id: newestCallRoomId
			},
			ts: Date.now()
		});
		receiveCall.mockClear();

		const newestInvite = makeEvent({
			type: 'org.oriso.call.invite',
			content: {
				call_id: 'already-processed',
				is_element_call: true,
				call_room_id: newestCallRoomId
			},
			ts: Date.now()
		});
		const olderInvite = makeEvent({
			type: 'org.oriso.call.invite',
			content: {
				call_id: 'recoverable-older',
				is_element_call: true,
				call_room_id: olderCallRoomId
			},
			ts: Date.now() - 60_000
		});
		(client as any).getRooms = vi.fn(() => [
			{
				roomId: ROOM_ID,
				getLiveTimeline: () => ({
					getEvents: () => [olderInvite, newestInvite]
				})
			}
		]);
		(client as any).getRoom = vi.fn((roomId: string) => ({ roomId }));
		const membershipSpy = vi
			.spyOn(matrixRtcMembership, 'callRoomLiveness')
			.mockReturnValue(true);

		client.emit('sync', 'PREPARED', null);

		expect(receiveCall).toHaveBeenCalledWith(
			olderCallRoomId,
			true,
			'recoverable-older',
			OTHER_USER_ID,
			false,
			ROOM_ID,
			true
		);
		membershipSpy.mockRestore();
	});

	it.each([false, true])(
		'skips an expired one-to-one invite during sync and recovers the next active invite (group=%s)',
		(isGroupCall) => {
			const callRoomId = '!eligible-call:matrix.example.org';
			const expiredRoomId = '!retained-call:matrix.example.org';
			const now = Date.now();
			const makeInvite = (
				callId: string,
				roomId: string,
				group: boolean,
				sentAt: number,
				lifetime: number
			) =>
				makeEvent({
					type: 'org.oriso.call.invite',
					content: {
						call_id: callId,
						call_room_id: roomId,
						is_element_call: true,
						is_group_call: group,
						lifetime
					},
					ts: sentAt
				});
			const eligible = makeInvite(
				'active',
				callRoomId,
				isGroupCall,
				now - 50_000,
				60_000
			);
			const expired = makeInvite(
				'expired',
				expiredRoomId,
				false,
				now - 40_000,
				30_000
			);
			Object.assign(client, {
				getRooms: () => [
					{
						...room,
						getLiveTimeline: () => ({
							getEvents: () => [eligible, expired]
						})
					}
				],
				getRoom: (roomId: string) => ({ roomId })
			});
			const membershipSpy = vi
				.spyOn(matrixRtcMembership, 'callRoomLiveness')
				.mockReturnValue(true);
			try {
				client.emit('sync', 'PREPARED', null);

				expect(receiveCall).toHaveBeenCalledExactlyOnceWith(
					callRoomId,
					true,
					'active',
					OTHER_USER_ID,
					isGroupCall,
					ROOM_ID,
					true
				);
			} finally {
				membershipSpy.mockRestore();
			}
		}
	);

	it('ignores our own call invites', () => {
		emitInvite({
			content: { call_id: 'call-mine' },
			sender: MY_USER_ID,
			ts: Date.now()
		});

		expect(receiveCall).not.toHaveBeenCalled();
	});

	it('receives a fresh incoming invite and de-dupes repeats of the same call_id', () => {
		emitInvite({
			content: { call_id: 'call-fresh' },
			ts: Date.now()
		});
		// A duplicate delivery of the same call must not re-trigger.
		emitInvite({
			content: { call_id: 'call-fresh' },
			ts: Date.now()
		});

		expect(receiveCall).toHaveBeenCalledTimes(1);
		// (roomId, isVideo, callId, sender, isGroupCall, notifyRoomId)
		const args = receiveCall.mock.calls[0];
		expect(args[0]).toBe(ROOM_ID);
		expect(args[2]).toBe('call-fresh');
		expect(args[3]).toBe(OTHER_USER_ID);
		expect(args[4]).toBe(false);
	});

	it('routes an Element/LiveKit group call invite through CallManager as a group call', () => {
		emitInvite({
			content: {
				call_id: 'call-group',
				is_group_call: true,
				is_video: true,
				call_room_id: '!element:matrix.example.org'
			},
			ts: Date.now()
		});

		expect(receiveCall).toHaveBeenCalledTimes(1);
		const args = receiveCall.mock.calls[0];
		expect(args[0]).toBe('!element:matrix.example.org'); // callRoomId
		expect(args[1]).toBe(true); // isVideo
		expect(args[2]).toBe('call-group'); // callId
		expect(args[4]).toBe(true); // isGroupCall
	});

	it('ignores an encrypted group-call invite that only decrypts after its freshness window', () => {
		const event = makeEvent({
			type: 'm.room.encrypted',
			ts: Date.now() - 11_000
		});

		client.emit('Room.timeline', event, room, false);
		expect(receiveCall).not.toHaveBeenCalled();

		// A missing room key can fail the first attempt. The bridge must remain
		// subscribed so the Rust-Crypto retry can deliver the clear event later.
		event.emitDecrypted(undefined, new Error('missing room key'));
		expect(receiveCall).not.toHaveBeenCalled();

		event.emitDecrypted({
			type: 'org.oriso.call.invite',
			content: {
				call_id: 'call-encrypted',
				is_group_call: true,
				is_element_call: true,
				is_video: true,
				call_room_id: '!element:matrix.example.org'
			}
		});

		expect(receiveCall).not.toHaveBeenCalled();

		// Further SDK notifications for the same MatrixEvent must not dispatch it
		// again after the bridge has consumed the successful decryption.
		event.emitDecrypted();
		expect(receiveCall).not.toHaveBeenCalled();
	});

	it.each([
		{
			elapsed: 15_000,
			initialSyncComplete: true,
			liveEvent: true,
			ended: false,
			rings: true
		},
		{
			elapsed: 60_000,
			initialSyncComplete: true,
			liveEvent: true,
			ended: false,
			rings: false
		},
		{
			elapsed: 15_000,
			initialSyncComplete: true,
			liveEvent: true,
			ended: true,
			rings: false
		},
		{
			elapsed: 15_000,
			initialSyncComplete: false,
			liveEvent: true,
			ended: false,
			rings: false
		},
		{
			elapsed: 15_000,
			initialSyncComplete: true,
			liveEvent: false,
			ended: false,
			rings: false
		}
	])(
		'handles an encrypted invite after $elapsed ms (ready=$initialSyncComplete live=$liveEvent ended=$ended)',
		({ elapsed, initialSyncComplete, liveEvent, ended, rings }) => {
			vi.useFakeTimers();
			try {
				const sentAt = Date.now();
				const callId = 'delayed-invite';
				const event = makeEvent({
					type: 'm.room.encrypted',
					ts: sentAt
				});
				const timeline = [event];
				const sourceRoom = {
					...room,
					getLiveTimeline: () => ({ getEvents: () => timeline })
				};
				Object.assign(client, {
					isInitialSyncComplete: () => initialSyncComplete
				});
				client.emit('Room.timeline', event, sourceRoom, false, false, {
					liveEvent
				});
				expect(receiveCall).not.toHaveBeenCalled();

				vi.setSystemTime(sentAt + elapsed);
				if (ended) {
					const hangup = makeEvent({
						type: 'org.oriso.call.hangup',
						content: {
							call_id: callId,
							call_room_id: '!element:matrix.example.org'
						},
						ts: sentAt + 1
					});
					timeline.push(hangup);
					client.emit(
						'Room.timeline',
						hangup,
						sourceRoom,
						false,
						false,
						{ liveEvent }
					);
				}
				event.emitDecrypted({
					type: 'org.oriso.call.invite',
					content: {
						call_id: callId,
						call_room_id: '!element:matrix.example.org',
						is_element_call: true,
						is_group_call: true,
						is_video: true,
						lifetime: 60_000
					}
				});
				event.emitDecrypted();
				expect(receiveCall).toHaveBeenCalledTimes(rings ? 1 : 0);
			} finally {
				vi.useRealTimers();
			}
		}
	);

	it.each(['hangup', 'message', 'other-sender', 'expired'] as const)(
		'handles a delayed invite before a newer encrypted %s is decoded',
		(kind) => {
			vi.useFakeTimers();
			try {
				const sentAt = Date.now();
				const content = {
					call_id: 'delayed-invite',
					call_room_id: '!element:matrix.example.org'
				};
				const invite = makeEvent({
					type: 'm.room.encrypted',
					ts: sentAt
				});
				const next = makeEvent({
					type: 'm.room.encrypted',
					sender:
						kind === 'other-sender'
							? '@other:matrix.example.org'
							: OTHER_USER_ID,
					ts: sentAt
				});
				const timeline = [invite, next];
				const sourceRoom = {
					...room,
					getLiveTimeline: () => ({ getEvents: () => timeline })
				};
				Object.assign(client, { isInitialSyncComplete: () => true });
				for (const event of timeline)
					client.emit(
						'Room.timeline',
						event,
						sourceRoom,
						false,
						false,
						{ liveEvent: true }
					);

				vi.setSystemTime(sentAt + 15_000);
				invite.emitDecrypted({
					type: 'org.oriso.call.invite',
					content: {
						...content,
						is_element_call: true,
						lifetime: 60_000
					}
				});
				expect(receiveCall).toHaveBeenCalledTimes(
					kind === 'other-sender' ? 1 : 0
				);
				if (kind === 'expired') vi.advanceTimersByTime(45_000);
				next.emitDecrypted({
					type:
						kind === 'message' || kind === 'expired'
							? 'm.room.message'
							: 'org.oriso.call.hangup',
					content
				});
				expect(receiveCall).toHaveBeenCalledTimes(
					kind === 'hangup' || kind === 'expired' ? 0 : 1
				);
			} finally {
				vi.useRealTimers();
			}
		}
	);

	it.each(['rejection', 'message'] as const)(
		'waits for a same-account encrypted %s before ringing a delayed one-to-one invite',
		(kind) => {
			vi.useFakeTimers();
			try {
				const sentAt = Date.now();
				const content = {
					call_id: 'delayed-own-rejection',
					call_room_id: '!element:matrix.example.org'
				};
				const invite = makeEvent({
					type: 'm.room.encrypted',
					ts: sentAt
				});
				const rejection = makeEvent({
					type: 'm.room.encrypted',
					sender: MY_USER_ID,
					ts: sentAt + 1
				});
				const sourceRoom = {
					...room,
					getLiveTimeline: () => ({
						getEvents: () => [invite, rejection]
					})
				};
				Object.assign(client, { isInitialSyncComplete: () => true });
				for (const event of [invite, rejection])
					client.emit(
						'Room.timeline',
						event,
						sourceRoom,
						false,
						false,
						{
							liveEvent: true
						}
					);
				vi.setSystemTime(sentAt + 15_000);
				invite.emitDecrypted({
					type: 'org.oriso.call.invite',
					content: {
						...content,
						is_element_call: true,
						lifetime: 60_000
					}
				});
				expect(receiveCall).not.toHaveBeenCalled();
				rejection.emitDecrypted({
					type:
						kind === 'rejection'
							? 'org.oriso.call.hangup'
							: 'm.room.message',
					content: { ...content, reason: 'user_rejected' }
				});
				expect(receiveCall).toHaveBeenCalledTimes(
					kind === 'rejection' ? 0 : 1
				);
			} finally {
				vi.useRealTimers();
			}
		}
	);

	it.each([
		'caller',
		'own-rejection',
		'own-same-time',
		'own-other-room',
		'own-group',
		'own-hangup',
		'other-sender',
		'other-media-room',
		'earlier'
	] as const)(
		'checks an active RTC invite against a known later hangup (%s)',
		(kind) => {
			const sentAt = Date.now() - 15_000;
			const callRoomId = '!element:matrix.example.org';
			const content = {
				call_id: 'active-call',
				call_room_id: callRoomId
			};
			const invite = makeEvent({
				type: 'org.oriso.call.invite',
				content: {
					...content,
					is_element_call: true,
					is_group_call: kind === 'own-group'
				},
				ts: sentAt
			});
			const hangup = makeEvent({
				type: 'org.oriso.call.hangup',
				content: {
					...content,
					reason: [
						'own-rejection',
						'own-same-time',
						'own-other-room',
						'own-group'
					].includes(kind)
						? 'user_rejected'
						: 'user_hangup',
					call_room_id:
						kind === 'other-media-room' || kind === 'own-other-room'
							? '!other:matrix.example.org'
							: callRoomId
				},
				sender: kind.startsWith('own-')
					? MY_USER_ID
					: kind === 'other-sender'
						? '@other:matrix.example.org'
						: OTHER_USER_ID,
				ts:
					kind === 'earlier' || kind === 'own-same-time'
						? sentAt
						: sentAt + 1
			});
			const sourceRoom = {
				...room,
				getLiveTimeline: () => ({
					getEvents: () =>
						kind === 'earlier' ? [hangup, invite] : [invite, hangup]
				})
			};
			Object.assign(client, {
				getRooms: () => [sourceRoom],
				getRoom: () => ({ roomId: callRoomId })
			});
			const membership = vi
				.spyOn(matrixRtcMembership, 'callRoomLiveness')
				.mockReturnValue(true);
			try {
				client.emit('sync', 'SYNCING', null);
				expect(receiveCall).toHaveBeenCalledTimes(
					kind === 'caller' ||
						kind === 'own-rejection' ||
						kind === 'own-same-time'
						? 0
						: 1
				);
				client.emit('Room.timeline', invite, sourceRoom, false);
				expect(receiveCall).toHaveBeenCalledTimes(
					kind === 'caller' ||
						kind === 'own-rejection' ||
						kind === 'own-same-time'
						? 0
						: 1
				);
			} finally {
				membership.mockRestore();
			}
		}
	);

	it('ignores stale hangups but ends the call for a fresh hangup', () => {
		client.emit(
			'Room.timeline',
			makeEvent({
				type: 'm.call.hangup',
				content: { call_id: 'c' },
				ts: Date.now() - 60_000
			}),
			room,
			false
		);
		expect(endCallIfMatching).not.toHaveBeenCalled();

		client.emit(
			'Room.timeline',
			makeEvent({
				type: 'm.call.hangup',
				content: { call_id: 'c' },
				ts: Date.now()
			}),
			room,
			false
		);
		expect(endCallIfMatching).toHaveBeenCalledTimes(1);
		expect(endCallIfMatching).toHaveBeenCalledWith('c', room.roomId);
		expect(endCall).not.toHaveBeenCalled();
	});

	it('handles a fresh matching hangup when the recipient clock is ahead', () => {
		const hangup = new MatrixEvent({
			type: 'org.oriso.call.hangup',
			room_id: ROOM_ID,
			sender: OTHER_USER_ID,
			origin_server_ts: Date.now() - 120_000,
			unsigned: { age: 1000 },
			content: { call_id: 'fresh-call' }
		});

		client.emit('Room.timeline', hangup, room, false);

		expect(endCallIfMatching).toHaveBeenCalledExactlyOnceWith(
			'fresh-call',
			ROOM_ID
		);
	});
});
