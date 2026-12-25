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

function storeOptions(url) {
	// Parse before handing anything to the driver. Its URL errors may contain
	// credentials. A dedicated ACL user is mandatory, including on rollback.
	try {
		const parsed = new URL(url);
		const username = decodeURIComponent(parsed.username);
		const password = decodeURIComponent(parsed.password);
		const port = parsed.port ? Number(parsed.port) : 6379;
		if (
			parsed.protocol === 'rediss:' &&
			parsed.hostname &&
			port > 0 &&
			username.trim() &&
			username !== 'default' &&
			password &&
			!parsed.search &&
			!parsed.hash &&
			['', '/', '/0'].includes(parsed.pathname)
		) {
			return {
				username,
				password,
				socket: {
					host: parsed.hostname.replace(/^\[(.*)\]$/, '$1'),
					port,
					tls: true,
					connectTimeout: 2500
				}
			};
		}
	} catch {
		/* Report only the setting name. */
	}
	throw new Error('Invalid session store settings');
}

function connectStore(url) {
	const client = createClient({
		...storeOptions(url),
		disableOfflineQueue: true,
		commandsQueueMaxLength: 128
	});
	// Never log the connection URL or driver error. A disconnected store
	// fails closed at the session route while unrelated app pages stay up.
	client.on('error', () => {});
	client.connect().catch(() => undefined);
	return sharedStore(client);
}

module.exports = { connectStore, sharedStore, storeOptions };
