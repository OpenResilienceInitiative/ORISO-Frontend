const { createClient } = require('@redis/client');

// One key per login. A rotation must still own its reservation to commit.
// Expiry and value change together, including during an overlapping rollout.
const change = [
	"local old = redis.call('GET', KEYS[1]) or ''",
	'if old ~= ARGV[1] then return 0 end',
	"if ARGV[2] == '' then redis.call('DEL', KEYS[1])",
	"else redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3]) end",
	'return 1'
].join('\n');

function sharedStore(client) {
	const prefix = 'oriso:app-session:v1:';
	const current = () =>
		client.withCommandOptions({ timeout: 1500, rejectInFlight: true });
	return {
		read: (id) => current().get(prefix + id),
		async swap(id, old, next, ttl = 1) {
			const result = await current().eval(change, {
				keys: [prefix + id],
				arguments: [old ?? '', next ?? '', String(ttl)]
			});
			return result === 1;
		}
	};
}

function connectStore(url) {
	if (new URL(url).protocol !== 'rediss:') {
		throw new Error('Session storage requires a TLS connection');
	}
	const client = createClient({
		url,
		disableOfflineQueue: true,
		commandsQueueMaxLength: 128,
		socket: { connectTimeout: 2500 }
	});
	// Never log the connection URL or driver error. A disconnected store
	// fails closed at the session route while unrelated app pages stay up.
	client.on('error', () => {});
	client.connect().catch(() => undefined);
	return sharedStore(client);
}

module.exports = { connectStore, sharedStore };
