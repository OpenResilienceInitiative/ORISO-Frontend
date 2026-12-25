/**
 * Browser side of the history-key fan-out benchmark (local Synapse only).
 *
 * Runs the real MatrixRoomHistoryKeyTransfer and the real Rust crypto in
 * Chromium. The triggers mirror SessionStream: a conversation opening, and a
 * timeline refresh that finds an unreadable event. `mode` picks which
 * SessionStream behaviour is mirrored, so the same page measures dev and the
 * prototype. The runner (run.mjs) drives it and posts peer activity.
 */
import {
	ClientEvent,
	createClient,
	RoomEvent,
	type MatrixClient
} from 'matrix-js-sdk';
import * as transfer from '../../src/services/matrixRoomHistoryKeyTransfer';
import { isUndecryptedRoomEvent } from '../../src/utils/matrixDecryptionFailure';

type Mode = 'dev' | 'prototype';
type Trigger = 'pre-login' | 'initialize' | 'open' | 'refresh' | 'ask-card';

interface StartConfig {
	baseUrl: string;
	userLocalpart: string;
	password: string;
	mode: Mode;
	/** Rooms opened before the client was ready (a deep link). */
	preLoginRoomIds: string[];
}

const status = document.querySelector<HTMLElement>(
	'[data-testid="bench-status"]'
)!;
const startedAt = performance.now();
const now = () => Math.round(performance.now() - startedAt);

// ---- network ---------------------------------------------------------------
const network: Array<{
	t: number;
	method: string;
	path: string;
	bytes: number;
	messages: number;
}> = [];
const originalFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
	const url = new URL(
		typeof input === 'string' || input instanceof URL
			? input.toString()
			: input.url
	);
	const body = typeof init?.body === 'string' ? init.body : '';
	let messages = 0;
	let path = url.pathname.replace(/\/[^/]*$/, '/…');
	if (url.pathname.includes('/sendToDevice/')) {
		path = '/sendToDevice';
		try {
			const parsed = JSON.parse(body).messages || {};
			messages = Object.values(parsed).reduce<number>(
				(sum, byDevice) => sum + Object.keys(byDevice as object).length,
				0
			);
		} catch {
			messages = 0;
		}
	} else if (url.pathname.endsWith('/keys/claim')) {
		path = '/keys/claim';
		try {
			const parsed = JSON.parse(body).one_time_keys || {};
			messages = Object.values(parsed).reduce<number>(
				(sum, byDevice) => sum + Object.keys(byDevice as object).length,
				0
			);
		} catch {
			messages = 0;
		}
	} else if (url.pathname.endsWith('/keys/query')) {
		path = '/keys/query';
		try {
			messages = Object.keys(JSON.parse(body).device_keys || {}).length;
		} catch {
			messages = 0;
		}
	} else if (url.pathname.endsWith('/sync')) {
		path = '/sync';
	}
	network.push({
		t: now(),
		method: init?.method || 'GET',
		path,
		bytes: body.length,
		messages
	});
	return originalFetch(input, init);
};

// ---- history-key requests, attributed to the trigger that made them -------
const calls: Array<{
	t: number;
	trigger: Trigger;
	roomId: string;
	reasoned: boolean;
	result?: boolean;
	targetCount?: number;
	settledAt?: number;
}> = [];
const requested: Array<{ t: number; roomId: string; targetCount: number }> = [];
const diagnostics: Record<string, number> = {};
window.addEventListener(transfer.MATRIX_HISTORY_KEYS_DIAGNOSTIC_EVENT, (e) => {
	const stage = (e as CustomEvent).detail?.stage ?? 'unknown';
	diagnostics[stage] = (diagnostics[stage] || 0) + 1;
});
window.addEventListener(transfer.MATRIX_HISTORY_KEYS_REQUESTED_EVENT, (e) => {
	const detail = (e as CustomEvent).detail;
	requested.push({
		t: now(),
		roomId: detail.roomId,
		targetCount: detail.targetCount
	});
	// Credit the oldest open call for that room.
	const open = calls.find(
		(call) =>
			call.roomId === detail.roomId && call.targetCount === undefined
	);
	if (open) open.targetCount = detail.targetCount;
});

const service = new transfer.MatrixRoomHistoryKeyTransfer();
let currentTrigger: Trigger = 'pre-login';
const originalRequestKeys = service.requestKeys.bind(service);
(service as any).requestKeys = (roomId: string, options: any = {}) => {
	const call: (typeof calls)[number] = {
		t: now(),
		trigger: currentTrigger,
		roomId,
		reasoned: Boolean(options?.reason)
	};
	calls.push(call);
	return originalRequestKeys(roomId, options).then(
		(result: boolean) => {
			call.result = result;
			call.settledAt = now();
			if (!result) call.targetCount ??= 0;
			return result;
		},
		(error: unknown) => {
			call.result = false;
			call.targetCount ??= 0;
			throw error;
		}
	);
};
const withTrigger = <T>(trigger: Trigger, run: () => T): T => {
	const previous = currentTrigger;
	currentTrigger = trigger;
	try {
		return run();
	} finally {
		currentTrigger = previous;
	}
};

// ---- Olm machine calls (count and wall time, including awaits) ------------
const olmCalls: Record<string, { count: number; wallMs: number }> = {};
const instrumentOlmMachine = (client: MatrixClient) => {
	const machine = (client.getCrypto() as any)?.olmMachine;
	if (!machine) return;
	const proto = Object.getPrototypeOf(machine);
	[
		'getMissingSessions',
		'receiveSyncChanges',
		'outgoingRequests',
		'markRequestAsSent',
		'shareRoomKey',
		'encryptRoomEvent',
		'decryptRoomEvent',
		'getUserDevices',
		'getDevice',
		'updateTrackedUsers',
		'queryKeysForUsers'
	].forEach((name) => {
		const original = proto[name];
		if (typeof original !== 'function' || original.__benchWrapped) return;
		const wrapped = function (this: unknown, ...args: unknown[]) {
			const started = performance.now();
			const entry = (olmCalls[name] ??= { count: 0, wallMs: 0 });
			entry.count += 1;
			const result = original.apply(this, args);
			if (result && typeof result.then === 'function') {
				return result.finally(() => {
					entry.wallMs += performance.now() - started;
				});
			}
			entry.wallMs += performance.now() - started;
			return result;
		};
		(wrapped as any).__benchWrapped = true;
		proto[name] = wrapped;
	});
};

// ---- SessionStream mirror --------------------------------------------------
let client: MatrixClient | null = null;
let mode: Mode = 'dev';
let openRoomId: string | null = null;
let detachTimeline: (() => void) | null = null;
let refreshTimer: number | null = null;

const failedSessionsOf = (events: unknown[]): string[] | undefined => {
	const helper = (transfer as any).failedSessionKeys;
	return typeof helper === 'function' ? helper(events) : undefined;
};

/** SessionStream.fetchSessionMessages: ask when the timeline holds a failure. */
const refresh = () => {
	const roomId = openRoomId;
	const room = roomId ? client?.getRoom(roomId) : null;
	if (!roomId || !room) return;
	const events = room.getLiveTimeline().getEvents();
	if (!events.some(isUndecryptedRoomEvent)) return;
	withTrigger('refresh', () => {
		if (mode === 'dev') {
			void service.requestKeys(roomId).catch(() => undefined);
		} else {
			void service
				.requestKeys(roomId, {
					failedSessions: failedSessionsOf(events)
				} as any)
				.catch(() => undefined);
		}
	});
};

const scheduleRefresh = () => {
	if (refreshTimer !== null) return;
	// SessionStream's TIMELINE_REFRESH_WINDOW_MS.
	refreshTimer = window.setTimeout(() => {
		refreshTimer = null;
		refresh();
	}, 120);
};

const open = (roomId: string) => {
	detachTimeline?.();
	openRoomId = roomId;
	const room = client?.getRoom(roomId);
	if (!client || !room) return false;
	const onTimeline = (_event: unknown, eventRoom: unknown) => {
		if (eventRoom === room) scheduleRefresh();
	};
	client.on(RoomEvent.Timeline, onTimeline as any);
	detachTimeline = () => client?.off(RoomEvent.Timeline, onTimeline as any);
	// dev: SessionStream.tsx:1175 asks every watched room once it attaches.
	if (mode === 'dev') {
		withTrigger('open', () => {
			void service.requestKeys(roomId).catch(() => undefined);
		});
	}
	refresh();
	return true;
};

const askWithReason = (roomId: string, reason: string) =>
	withTrigger('ask-card', () => service.requestKeys(roomId, { reason }));

/** What Element Call asks the host to do for a media key (OrisoWidgetDriver). */
const sendCallKey = async (userId: string, deviceId: string) => {
	const crypto = client?.getCrypto();
	if (!client || !crypto) return -1;
	const started = performance.now();
	const batch = await crypto.encryptToDeviceMessages(
		'io.element.call.encryption_keys',
		[{ userId, deviceId }],
		{
			keys: [{ index: 0, key: 'bench' }],
			call_id: '',
			device_id: 'x'
		} as any
	);
	const encryptedAfter = performance.now() - started;
	if (batch.batch.length > 0) {
		const contentMap = new Map([
			[userId, new Map([[deviceId, batch.batch[0].payload]])]
		]);
		await client.sendToDevice(batch.eventType, contentMap as any);
	}
	return Math.round(encryptedAfter);
};

const sendChatMessage = async (roomId: string, body: string) => {
	const started = performance.now();
	await client?.sendTextMessage(roomId, body);
	return Math.round(performance.now() - started);
};

const login = async (config: StartConfig) => {
	const response = await originalFetch(
		`${config.baseUrl}/_matrix/client/v3/login`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				type: 'm.login.password',
				identifier: { type: 'm.id.user', user: config.userLocalpart },
				password: config.password,
				initial_device_display_name: `bench ${config.mode}`
			})
		}
	);
	if (!response.ok) throw new Error(`login failed: ${response.status}`);
	return response.json();
};

const start = async (config: StartConfig) => {
	mode = config.mode;
	config.preLoginRoomIds.forEach((roomId) =>
		withTrigger('pre-login', () => {
			if (mode === 'dev') {
				void service.requestKeys(roomId).catch(() => undefined);
			}
			// The prototype SessionStream asks only with a failure in hand, which
			// it cannot have before the client exists.
		})
	);
	const session = await login(config);
	client = createClient({
		baseUrl: config.baseUrl,
		accessToken: session.access_token,
		deviceId: session.device_id,
		userId: session.user_id
	});
	await client.initRustCrypto({
		useIndexedDB: true,
		cryptoDatabasePrefix: `bench-${session.device_id}`
	});
	instrumentOlmMachine(client);
	const prepared = new Promise<void>((resolve) => {
		const onSync = (state: string) => {
			if (state === 'PREPARED') {
				client?.off(ClientEvent.Sync, onSync as any);
				resolve();
			}
		};
		client!.on(ClientEvent.Sync, onSync as any);
	});
	await client.startClient({
		initialSyncLimit: 20,
		pollTimeout: 30000,
		lazyLoadMembers: true
	});
	await prepared;
	// matrixClientService.initializeDependentServices runs at PREPARED.
	withTrigger('initialize', () => service.initialize(client!));
	status.textContent = 'ready';
	return { deviceId: session.device_id, preparedAt: now() };
};

const stats = () => {
	const sum = (rows: typeof network, path: string) =>
		rows
			.filter((row) => row.path === path)
			.reduce(
				(acc, row) => ({
					requests: acc.requests + 1,
					messages: acc.messages + row.messages,
					bytes: acc.bytes + row.bytes
				}),
				{ requests: 0, messages: 0, bytes: 0 }
			);
	const byTrigger: Record<
		string,
		{ calls: number; sent: number; targets: number }
	> = {};
	const byRoom: Record<
		string,
		{ calls: number; sent: number; targets: number }
	> = {};
	calls.forEach((call) => {
		const trigger = (byTrigger[call.trigger] ??= {
			calls: 0,
			sent: 0,
			targets: 0
		});
		const room = (byRoom[call.roomId] ??= {
			calls: 0,
			sent: 0,
			targets: 0
		});
		[trigger, room].forEach((entry) => {
			entry.calls += 1;
			if (call.result) entry.sent += 1;
			entry.targets += call.targetCount || 0;
		});
	});
	const toDevice = network.filter((row) => row.path === '/sendToDevice');
	return {
		elapsedMs: now(),
		sendToDevice: sum(network, '/sendToDevice'),
		keysClaim: sum(network, '/keys/claim'),
		keysQuery: sum(network, '/keys/query'),
		firstToDeviceAt: toDevice[0]?.t ?? null,
		lastToDeviceAt: toDevice[toDevice.length - 1]?.t ?? null,
		requestedEvents: requested.length,
		byTrigger,
		byRoom,
		diagnostics,
		olmCalls,
		toDeviceTimeline: toDevice.map((row) => [row.t, row.messages])
	};
};

(window as any).bench = {
	start,
	open,
	askWithReason,
	sendCallKey,
	sendChatMessage,
	stats,
	pendingQueue: () => (service as any).automaticQueue?.length ?? null
};
status.textContent = 'loaded';
