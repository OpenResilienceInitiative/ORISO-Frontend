// Builds a synthetic dataset for the history-key fan-out benchmark on a
// LOCAL Synapse. It never talks to Dev: any base URL that is not localhost is
// refused. Nothing here is an ORISO account.
//
// One counsellor ("me"), one colleague and one advice seeker per room. Every
// peer gets N devices with uploaded device and one-time keys, like the
// orphaned browser sessions an account collects on Dev. Rooms are encrypted;
// the first few hold an encrypted message whose Megolm key "me" never gets.
//
//   BENCH_REGISTRATION_SECRET=<local secret> BENCH_PREFIX=d20 BENCH_DEVICES=20 \
//   BENCH_OUT=/tmp/bench-d20.json node scripts/historyKeyFanoutBench/setup.mjs
import { createHmac, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { assertLocal, createBenchApi } from './lib.mjs';

const baseUrl = process.env.BENCH_MATRIX_URL ?? 'http://127.0.0.1:8008';
const secret = process.env.BENCH_REGISTRATION_SECRET;
const prefix = process.env.BENCH_PREFIX ?? 'd20';
const devicesPerPeer = Number(process.env.BENCH_DEVICES ?? 20);
const roomCount = Number(process.env.BENCH_ROOMS ?? 20);
const undecryptableRooms = Number(process.env.BENCH_UNDECRYPTABLE ?? 3);
const outFile = process.env.BENCH_OUT;

assertLocal(baseUrl);
if (!secret || !outFile) {
	throw new Error('Set BENCH_REGISTRATION_SECRET and BENCH_OUT.');
}

const { api, password, login, createKeyedDevice } = createBenchApi(baseUrl);

const register = async (localpart) => {
	const { nonce } = await api('GET', '/_synapse/admin/v1/register');
	const mac = createHmac('sha1', secret)
		.update(`${nonce}\0${localpart}\0${password(localpart)}\0notadmin`)
		.digest('hex');
	try {
		await api('POST', '/_synapse/admin/v1/register', {
			nonce,
			username: localpart,
			password: password(localpart),
			admin: false,
			mac
		});
	} catch (error) {
		if (!String(error).includes('M_USER_IN_USE')) throw error;
	}
	return `@${localpart}:localhost`;
};

const createPeer = async (localpart) => {
	const userId = await register(localpart);
	const devices = [];
	for (let index = 0; index < devicesPerPeer; index += 1) {
		devices.push(await createKeyedDevice(localpart, index));
	}
	return { userId, localpart, devices };
};

const unpaddedBase64 = (bytes) =>
	Buffer.from(bytes).toString('base64').replace(/=+$/, '');

const main = async () => {
	const meLocalpart = `${prefix}-me`;
	const meUserId = await register(meLocalpart);
	const meSetup = await login(meLocalpart, 'bench setup');
	const colleague = await createPeer(`${prefix}-colleague`);
	const rooms = [];
	for (let index = 1; index <= roomCount; index += 1) {
		const asker = await createPeer(
			`${prefix}-asker${String(index).padStart(2, '0')}`
		);
		const { room_id: roomId } = await api(
			'POST',
			'/_matrix/client/v3/createRoom',
			{
				preset: 'private_chat',
				name: `${prefix} case ${index}`,
				invite: [meUserId, asker.userId],
				initial_state: [
					{
						type: 'm.room.encryption',
						state_key: '',
						content: { algorithm: 'm.megolm.v1.aes-sha2' }
					},
					{
						type: 'm.room.history_visibility',
						state_key: '',
						content: { history_visibility: 'shared' }
					}
				]
			},
			colleague.devices[0].accessToken
		);
		await api(
			'POST',
			`/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/join`,
			{},
			meSetup.access_token
		);
		await api(
			'POST',
			`/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/join`,
			{},
			asker.devices[0].accessToken
		);
		const undecryptable = index <= undecryptableRooms;
		const sender = asker.devices[0];
		const txn = `setup-${Date.now()}-${index}`;
		if (undecryptable) {
			// A Megolm message from a session "me" never received: the SDK
			// reports MEGOLM_UNKNOWN_INBOUND_SESSION_ID for it.
			await api(
				'PUT',
				`/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.encrypted/${txn}`,
				{
					algorithm: 'm.megolm.v1.aes-sha2',
					sender_key: sender.curveKey,
					device_id: sender.deviceId,
					session_id: unpaddedBase64(randomBytes(32)),
					ciphertext: unpaddedBase64(randomBytes(160))
				},
				sender.accessToken
			);
		} else {
			await api(
				'PUT',
				`/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${txn}`,
				{ msgtype: 'm.text', body: `readable message ${index}` },
				sender.accessToken
			);
		}
		rooms.push({
			roomId,
			index,
			undecryptable,
			asker: {
				userId: asker.userId,
				accessToken: asker.devices[0].accessToken
			}
		});
		process.stdout.write(`room ${index}/${roomCount}\n`);
	}
	writeFileSync(
		outFile,
		JSON.stringify(
			{
				baseUrl,
				prefix,
				devicesPerPeer,
				me: { userId: meUserId, localpart: meLocalpart },
				colleague: {
					userId: colleague.userId,
					accessToken: colleague.devices[0].accessToken
				},
				rooms
			},
			null,
			1
		)
	);
	process.stdout.write(`dataset written for ${prefix}\n`);
};

await main();
