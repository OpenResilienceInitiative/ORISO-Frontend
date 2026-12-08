// Shared helpers for the local-only history-key fan-out benchmark.
import * as Rust from '@matrix-org/matrix-sdk-crypto-wasm';

export const assertLocal = (baseUrl) => {
	const host = new URL(baseUrl).hostname;
	if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
		throw new Error('The benchmark only runs against a local Synapse.');
	}
};

export const createBenchApi = (baseUrl) => {
	assertLocal(baseUrl);
	const api = async (method, path, body, token) => {
		const response = await fetch(`${baseUrl}${path}`, {
			method,
			headers: {
				'Content-Type': 'application/json',
				...(token ? { Authorization: `Bearer ${token}` } : {})
			},
			body: body === undefined ? undefined : JSON.stringify(body)
		});
		const text = await response.text();
		if (!response.ok) {
			throw new Error(`${method} ${path} -> ${response.status} ${text}`);
		}
		return text ? JSON.parse(text) : {};
	};

	const password = (localpart) => `bench-only-${localpart}`;

	const login = (localpart, displayName) =>
		api('POST', '/_matrix/client/v3/login', {
			type: 'm.login.password',
			identifier: { type: 'm.id.user', user: localpart },
			password: password(localpart),
			initial_device_display_name: displayName
		});

	/** A device that uploaded keys once and never came back. */
	const createKeyedDevice = async (localpart, index) => {
		const session = await login(localpart, `bench ${localpart} #${index}`);
		const machine = await Rust.OlmMachine.initialize(
			new Rust.UserId(session.user_id),
			new Rust.DeviceId(session.device_id)
		);
		try {
			for (const request of await machine.outgoingRequests()) {
				if (request.type !== Rust.RequestType.KeysUpload) continue;
				const response = await api(
					'POST',
					'/_matrix/client/v3/keys/upload',
					JSON.parse(request.body),
					session.access_token
				);
				await machine.markRequestAsSent(
					request.id,
					request.type,
					JSON.stringify(response)
				);
			}
			return {
				deviceId: session.device_id,
				accessToken: session.access_token,
				curveKey: machine.identityKeys.curve25519.toBase64()
			};
		} finally {
			machine.close();
		}
	};
	return { api, password, login, createKeyedDevice };
};

/**
 * A real Megolm message from a session nobody else ever receives, so the
 * reader's SDK reports MEGOLM_UNKNOWN_INBOUND_SESSION_ID. Posted at the start
 * of every run, so the newest event of an unreadable room is unreadable even
 * after earlier runs added messages.
 */
export const postUnreadable = async (api, roomId, sender) => {
	const machine = await Rust.OlmMachine.initialize(
		new Rust.UserId(sender.userId),
		new Rust.DeviceId(`BENCHSENDER${Date.now()}`)
	);
	try {
		const rustRoom = new Rust.RoomId(roomId);
		await machine.shareRoomKey(rustRoom, [], new Rust.EncryptionSettings());
		const content = JSON.parse(
			await machine.encryptRoomEvent(
				rustRoom,
				'm.room.message',
				JSON.stringify({ msgtype: 'm.text', body: 'written before you joined' })
			)
		);
		await api(
			'PUT',
			`/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.encrypted/unreadable-${Date.now()}`,
			content,
			sender.accessToken
		);
	} finally {
		machine.close();
	}
};
