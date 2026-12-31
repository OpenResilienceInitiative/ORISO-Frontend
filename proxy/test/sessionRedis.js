const { spawn } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { once } = require('node:events');
const { createClient } = require('@redis/client');
const { sharedStore } = require('../lib/sessionStore');

// This test never connects to a configured store. Give each run its own
// Unix socket, no TCP listener and no persistence.
async function testSharedStore(t) {
	const root = await mkdtemp(join(tmpdir(), 'oriso-session-'));
	const path = join(root, 'test.sock');
	const child = spawn(
		'redis-server',
		[
			'--port',
			'0',
			'--dir',
			root,
			'--unixsocket',
			path,
			'--unixsocketperm',
			'700',
			'--save',
			'',
			'--appendonly',
			'no'
		],
		{ stdio: 'ignore' }
	);
	const client = createClient({
		socket: { path, reconnectStrategy: (n) => (n > 20 ? false : 25) }
	});
	client.on('error', () => {});
	const exited = once(child, 'exit').catch(() => undefined);
	t.after(async () => {
		if (client.isOpen) client.destroy();
		child.kill();
		await exited;
		await rm(root, { force: true, recursive: true });
	});
	await client.connect();
	return sharedStore(client);
}

module.exports = { testSharedStore };
