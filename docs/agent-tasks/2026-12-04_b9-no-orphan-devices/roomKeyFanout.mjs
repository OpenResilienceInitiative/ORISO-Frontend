// B9: one Megolm room-key share from Alice to Bob, Bob with N devices.
// Counts the /keys/claim targets and sendToDevice messages the rust crypto
// stack (the one ORISO ships, @matrix-org/matrix-sdk-crypto-wasm) produces,
// and what Synapse is left holding for Bob's devices afterwards.
// Local throwaway Synapse only (see README.md):
//   node docs/agent-tasks/2026-12-04_b9-no-orphan-devices/roomKeyFanout.mjs <N> [label]
// Env: B9_SYNAPSE_URL, B9_ADMIN, B9_ADMIN_PASSWORD, B9_SERVER_NAME,
//      B9_SYNAPSE_DB (optional sqlite path, for the queued to-device count).
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(
	new URL('../../../package.json', import.meta.url)
);
const loaded = await import(
	require.resolve('@matrix-org/matrix-sdk-crypto-wasm')
);
const sdk = loaded.OlmMachine ? loaded : loaded.default;
await sdk.initAsync();
const {
	OlmMachine,
	UserId,
	DeviceId,
	RoomId,
	RequestType,
	EncryptionSettings
} = sdk;

const HS = process.env.B9_SYNAPSE_URL ?? 'http://127.0.0.1:8008';
const SERVER = process.env.B9_SERVER_NAME ?? 'b9.local';
const N = Number(process.argv[2] ?? 1);
const LABEL = process.argv[3] ?? `${N} devices`;

const api = async (method, path, token, body) => {
	const response = await fetch(`${HS}${path}`, {
		method,
		headers: {
			'Content-Type': 'application/json',
			...(token ? { Authorization: `Bearer ${token}` } : {})
		},
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	const text = await response.text();
	if (!response.ok)
		throw new Error(`${method} ${path} ${response.status} ${text}`);
	return text;
};

const admin = JSON.parse(
	await api('POST', '/_matrix/client/v3/login', null, {
		type: 'm.login.password',
		identifier: { type: 'm.id.user', user: process.env.B9_ADMIN },
		password: process.env.B9_ADMIN_PASSWORD
	})
);
const run = Date.now().toString(36);
const password = `pw-${run}-${Math.random().toString(36).slice(2)}`;
const createUser = async (local) => {
	const userId = `@${local}:${SERVER}`;
	await api(
		'PUT',
		`/_synapse/admin/v2/users/${encodeURIComponent(userId)}`,
		admin.access_token,
		{
			password,
			logout_devices: false
		}
	);
	return userId;
};

const sendOutgoing = async (machine, token, only) => {
	for (const request of await machine.outgoingRequests()) {
		if (only !== undefined && request.type !== only) continue;
		const path = {
			[RequestType.KeysUpload]: '/_matrix/client/v3/keys/upload',
			[RequestType.KeysQuery]: '/_matrix/client/v3/keys/query'
		}[request.type];
		if (!path) continue;
		const response = await api(
			'POST',
			path,
			token,
			JSON.parse(request.body)
		);
		await machine.markRequestAsSent(request.id, request.type, response);
	}
};

const newDevice = async (userId, deviceId) => {
	const login = JSON.parse(
		await api('POST', '/_matrix/client/v3/login', null, {
			type: 'm.login.password',
			identifier: { type: 'm.id.user', user: userId },
			password,
			device_id: deviceId
		})
	);
	const machine = await OlmMachine.initialize(
		new UserId(userId),
		new DeviceId(deviceId)
	);
	await sendOutgoing(machine, login.access_token, RequestType.KeysUpload);
	return { machine, token: login.access_token };
};

const alice = await createUser(`alice_${run}`);
const bob = await createUser(`bob${N}_${run}`);
const sender = await newDevice(alice, 'ALICE_WEB');
for (let i = 0; i < N; i += 1)
	await newDevice(bob, `ORISO_WEB_BOB${String(i).padStart(2, '0')}`);

// Alice learns Bob's devices (what the SDK does when Bob is a room member).
await sender.machine.updateTrackedUsers([new UserId(bob)]);
let started = performance.now();
await sendOutgoing(sender.machine, sender.token, RequestType.KeysQuery);
const queryMs = performance.now() - started;

// First message to Bob: claim a one-time key per device without an Olm session.
started = performance.now();
const claim = await sender.machine.getMissingSessions([new UserId(bob)]);
const claimTargets = claim
	? Object.keys(JSON.parse(claim.body).one_time_keys[bob] ?? {}).length
	: 0;
if (claim) {
	const response = await api(
		'POST',
		'/_matrix/client/v3/keys/claim',
		sender.token,
		JSON.parse(claim.body)
	);
	await sender.machine.markRequestAsSent(claim.id, claim.type, response);
}
const claimMs = performance.now() - started;

// Share the room key: one encrypted to-device message per Bob device.
started = performance.now();
const toDevice = await sender.machine.shareRoomKey(
	new RoomId(`!b9_${run}:${SERVER}`),
	[new UserId(bob)],
	new EncryptionSettings()
);
let messages = 0;
let bytes = 0;
for (const request of toDevice) {
	const body = JSON.parse(request.body);
	for (const perUser of Object.values(body.messages))
		messages += Object.keys(perUser).length;
	bytes += request.body.length;
	await api(
		'PUT',
		`/_matrix/client/v3/sendToDevice/${encodeURIComponent(request.event_type)}/${encodeURIComponent(request.txn_id)}`,
		sender.token,
		body
	);
	await sender.machine.markRequestAsSent(request.id, request.type, '{}');
}
const shareMs = performance.now() - started;

const queued = process.env.B9_SYNAPSE_DB
	? execFileSync('python3', [
			'-c',
			'import sqlite3,sys;c=sqlite3.connect(f"file:{sys.argv[1]}?mode=ro",uri=True);print(c.execute("select count(*) from device_inbox where user_id=?",(sys.argv[2],)).fetchone()[0])',
			process.env.B9_SYNAPSE_DB,
			bob
		])
			.toString()
			.trim()
	: 'n/a';

console.log(
	JSON.stringify({
		label: LABEL,
		bobDevices: N,
		keysQueryMs: Math.round(queryMs),
		keysClaimTargets: claimTargets,
		keysClaimMs: Math.round(claimMs),
		toDeviceRequests: toDevice.length,
		toDeviceMessages: messages,
		toDeviceBytes: bytes,
		shareAndSendMs: Math.round(shareMs),
		queuedOnSynapseForBob: queued
	})
);
