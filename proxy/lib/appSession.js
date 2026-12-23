const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { CompactEncrypt, compactDecrypt } = require('jose');
const express = require('express');
const { createProvider, InvalidSession } = require('./sessionProvider');
const { connectStore } = require('./sessionStore');

const absoluteLimit = 8 * 60 * 60 * 1000;
const cookieOptions = {
	httpOnly: true,
	secure: true,
	sameSite: 'strict',
	path: '/'
};
const cookieName = (id) => '__Host-oriso-' + id;

function sessionSettings(env) {
	const mode = env.APP_SESSION_MODE || 'off';
	if (mode === 'off') return { mode };
	if (!['active', 'drain'].includes(mode))
		throw new Error('Invalid session mode');
	const origin = env.APP_SESSION_ORIGIN;
	if (new URL(origin).origin !== origin || !origin.startsWith('https://')) {
		throw new Error('Invalid session origin');
	}
	const provider = createProvider({ issuer: env.APP_SESSION_ISSUER });
	return {
		mode,
		origin,
		provider,
		store: connectStore(env.APP_SESSION_REDIS_URL)
	};
}

function readKey(req, id) {
	const prefix = cookieName(id) + '=';
	const values = (req.headers.cookie || '')
		.split(';')
		.map((c) => c.trim())
		.filter((c) => c.startsWith(prefix));
	if (values.length !== 1) throw new InvalidSession();
	const encoded = values[0].slice(prefix.length);
	const key = Buffer.from(encoded, 'base64url');
	if (key.length !== 32 || key.toString('base64url') !== encoded)
		throw new InvalidSession();
	return key;
}

// The opaque HttpOnly value is generated per login. It never enters the
// store in the clear or the response body. The separate public id only selects a record.
async function seal(value, key) {
	return new CompactEncrypt(Buffer.from(JSON.stringify(value)))
		.setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
		.encrypt(key);
}

async function open(value, key, origin, id) {
	let record;
	try {
		const { plaintext } = await compactDecrypt(value, key, {
			keyManagementAlgorithms: ['dir'],
			contentEncryptionAlgorithms: ['A256GCM']
		});
		record = JSON.parse(Buffer.from(plaintext).toString('utf8'));
	} catch {
		throw new InvalidSession();
	}
	if (
		record.id !== id ||
		record.origin !== origin ||
		!(record.refreshUntil > Date.now())
	) {
		throw new InvalidSession();
	}
	return record;
}

async function pack(record, key, ticket = null) {
	return JSON.stringify({ session: await seal(record, key), ticket });
}

async function stored(store, id) {
	const value = await store.read(id);
	if (!value) throw new InvalidSession();
	try {
		const { session, ticket } = JSON.parse(value);
		return { value, session, ticket };
	} catch {
		throw new InvalidSession();
	}
}

async function readSession(store, origin, id, key) {
	const { value, session, ticket } = await stored(store, id);
	return { value, ticket, record: await open(session, key, origin, id) };
}

// An open tab may still end the session and withdraw its enquiry during
// the two-minute sign-out grace. It cannot renew or return after inactivity.
function requireActive(record) {
	if (record.guestUntil && record.guestUntil <= Date.now())
		throw new InvalidSession();
}
function retention(record) {
	return Math.max(
		1,
		Math.min(
			record.refreshUntil,
			record.guestUntil ? record.guestUntil + 120000 : Infinity
		) - Date.now()
	);
}

function visible({ id, access, accessUntil, refreshUntil }) {
	return { id, access, accessUntil, refreshUntil };
}

function session(grant, id, origin, limit) {
	const refreshUntil = Math.min(grant.refreshUntil, limit);
	// Some realms issue an access token that outlives the idle window.
	// Keep room for background timer throttling and one transient outage.
	// This only schedules a provider check. The signed expiry is unchanged.
	const renewBy =
		grant.accessUntil >= grant.refreshUntil &&
		grant.refreshUntil < limit &&
		grant.refreshUntil - Date.now() > 180000
			? grant.refreshUntil - 90000
			: grant.refreshUntil;
	const accessUntil = Math.min(grant.accessUntil, renewBy, refreshUntil);
	if (!(accessUntil > Date.now())) throw new InvalidSession();
	return { ...grant, id, origin, limit, accessUntil, refreshUntil };
}

async function begin({ provider, store, origin }, payload, res) {
	const grant = await provider.begin(payload.access, payload.refresh);
	const id = randomBytes(24).toString('base64url');
	const key = randomBytes(32);
	const record = session(grant, id, origin, Date.now() + absoluteLimit);
	const value = await pack(record, key);
	if (
		!(await store.swap(id, null, value, record.refreshUntil - Date.now()))
	) {
		throw new Error('Session unavailable');
	}
	res.cookie(cookieName(id), key.toString('base64url'), cookieOptions);
	res.status(200).json(visible(record));
}

async function rotate({ provider, store, origin }, id, key, expectedTicket) {
	// A second pod may be handling a refresh. It commits with compare-and-set
	// or drops its reservation. Contention never starts a second grant.
	for (let attempt = 0; attempt < 15; attempt++) {
		const { value, record, ticket } = await readSession(
			store,
			origin,
			id,
			key
		);
		requireActive(record);
		if (expectedTicket && ticket !== expectedTicket)
			throw new InvalidSession();
		if (record.pending) {
			await delay(100);
			continue;
		}
		if (record.accessUntil > Date.now() + 15000) return record;
		const pending = await pack({ ...record, pending: true }, key, ticket);
		if (
			!(await store.swap(
				id,
				value,
				pending,
				Math.min(15000, record.refreshUntil - Date.now())
			))
		)
			continue;
		let next;
		try {
			const renewed = await provider.renew(
				record.identity,
				record.refresh
			);
			next = session(renewed, id, origin, record.limit);
			next.guestUntil = record.guestUntil;
			requireActive(next);
		} catch (error) {
			const remaining = record.refreshUntil - Date.now();
			if (error instanceof InvalidSession || remaining <= 0) {
				await store.swap(id, pending, null);
			} else {
				await store.swap(id, pending, value, retention(record));
			}
			throw error;
		}
		if (
			!(await store.swap(
				id,
				pending,
				await pack(next, key, ticket),
				retention(next)
			))
		) {
			// A concurrent logout owned the session while Keycloak replied.
			await provider.end(next.refresh).catch(() => undefined);
			throw new InvalidSession();
		}
		return next;
	}
	throw new Error('Session busy');
}

// The return ticket and the session live in one Redis value. Closing,
// renewal and logout all compete on that value, including across replicas.
const returnId = (id) => 'return-' + id;
async function guestWindow(settings, id, key, remainingMs, res, fail) {
	const { store, origin, provider } = settings;
	const now = Date.now();
	if (
		!Number.isSafeInteger(remainingMs) ||
		remainingMs < 0 ||
		remainingMs > 15 * 60 * 1000
	)
		return fail(400);
	const { value, record } = await readSession(store, origin, id, key);
	requireActive(record);
	if (record.pending) return fail(503);
	const name = returnId(id);
	const update = async (next, ticket) =>
		store.swap(id, value, await pack(next, key, ticket), retention(next));
	if (!remainingMs) {
		if (!(await update({ ...record, guestUntil: null }, null)))
			return fail(503);
		res.clearCookie(cookieName(name), cookieOptions);
		return res.status(204).end();
	}
	if (record.accessUntil <= now) return fail(503);
	if (!(await provider.guest(origin, record))) {
		res.clearCookie(cookieName(name), cookieOptions);
		if (!(await update(record, null))) return fail(503);
		return fail(403);
	}
	const expires = Math.min(now + remainingMs, record.refreshUntil);
	const ticketKey = randomBytes(32);
	const ticket = await seal(
		{
			id: name,
			origin,
			refreshUntil: expires,
			key: key.toString('base64url')
		},
		ticketKey
	);
	requireActive(record);
	if (
		expires <= Date.now() ||
		!(await update({ ...record, guestUntil: expires }, ticket))
	)
		return fail(503);
	res.cookie(cookieName(name), ticketKey.toString('base64url'), {
		...cookieOptions,
		expires: new Date(expires)
	});
	return res.json({ remainingMs: expires - now });
}

async function returnAsGuest(settings, id, ticketKey, res) {
	const { store, origin, provider } = settings;
	const { ticket } = await stored(store, id);
	if (!ticket) throw new InvalidSession();
	const guest = await open(ticket, ticketKey, origin, returnId(id));
	const key = Buffer.from(guest.key, 'base64url');
	const record = await rotate(settings, id, key, ticket);
	// Conversion, sign-out or a concurrent close may have happened since
	// the browser shut. A ticket never restores a permanent account.
	const allowed = await provider.guest(origin, record);
	const latest = await readSession(store, origin, id, key);
	if (ticket !== latest.ticket || Date.now() >= guest.refreshUntil)
		throw new InvalidSession();
	if (!allowed) {
		if (!latest.record.pending)
			await store.swap(
				id,
				latest.value,
				await pack(latest.record, key),
				retention(latest.record)
			);
		throw new InvalidSession();
	}
	if (latest.record.pending || latest.record.access !== record.access)
		throw new Error('Session busy');
	res.cookie(cookieName(id), guest.key, cookieOptions);
	return res.json(visible(record));
}

async function end({ provider, store, origin }, id, key, res) {
	// Clear this login only. A late logout must never clear a newer cookie.
	res.clearCookie(cookieName(id), cookieOptions);
	for (let attempt = 0; attempt < 3; attempt++) {
		const { value, record } = await readSession(store, origin, id, key);
		if (!(await store.swap(id, value, null))) continue;
		res.clearCookie(cookieName(returnId(id)), cookieOptions);
		await provider.end(record.refresh);
		return res.status(204).end();
	}
	throw new Error('Session busy');
}

function registerAppSession(app, settings = sessionSettings(process.env)) {
	const parse = express.json({ limit: '64kb', inflate: false, strict: true });
	let active = 0;
	app.use('/app-session', (req, res) => {
		res.set({
			'Cache-Control': 'no-store',
			'Referrer-Policy': 'no-referrer'
		});
		const fail = (status) =>
			res.status(status).json({ error: 'session_unavailable' });
		// Older browsers may omit fetch metadata. Still require the exact
		// origin and custom header in every mode, even after a drain.
		const site = req.get('Sec-Fetch-Site');
		const sameSiteRequest = site === undefined || site === 'same-origin';
		if (settings.mode === 'off') {
			// A completed drain may leave a selector in a dormant browser.
			// A generic 404 or a temporarily missing pod is never a logout.
			const id = req.get('X-Oriso-Session');
			if (
				req.method === 'POST' &&
				['/resume', '/return'].includes(req.url) &&
				req.is('application/json') &&
				req.get('Origin') === 'https://' + req.get('Host') &&
				sameSiteRequest &&
				/^[a-zA-Z0-9_-]{32}$/.test(id ?? '')
			) {
				res.clearCookie(cookieName(id), cookieOptions);
				res.clearCookie(cookieName(returnId(id)), cookieOptions);
				res.set('X-Oriso-Session-Mode', 'off');
				return fail(410);
			}
			return fail(404);
		}
		if (
			!['/begin', '/resume', '/end', '/window', '/return'].includes(
				req.path
			)
		)
			return fail(404);
		if (req.method !== 'POST') return fail(405);
		if (req.url !== req.path) return fail(400);
		const id = req.get('X-Oriso-Session');
		const starting = req.path === '/begin';
		if (
			req.get('Origin') !== settings.origin ||
			req.get('Host') !== new URL(settings.origin).host ||
			!sameSiteRequest ||
			(starting ? id !== 'begin' : !/^[a-zA-Z0-9_-]{32}$/.test(id ?? ''))
		)
			return fail(403);
		if (starting && settings.mode !== 'active') return fail(503);
		if (!req.is('application/json')) return fail(415);
		if (active >= 64) return fail(503);
		active++;
		parse(req, res, async (error) => {
			try {
				if (error) return fail(error.status === 413 ? 413 : 400);
				const payload = req.body;
				if (
					!payload ||
					typeof payload !== 'object' ||
					Array.isArray(payload)
				)
					return fail(400);
				if (starting) {
					if (
						Object.keys(payload).length !== 2 ||
						![payload.access, payload.refresh].every(
							(t) =>
								typeof t === 'string' && t && t.length <= 32768
						)
					)
						return fail(400);
					return await begin(settings, payload, res);
				}
				if (req.path === '/window') {
					if (
						Object.keys(payload).length !== 1 ||
						!Object.hasOwn(payload, 'remainingMs')
					)
						return fail(400);
					return await guestWindow(
						settings,
						id,
						readKey(req, id),
						payload.remainingMs,
						res,
						fail
					);
				}
				if (Object.keys(payload).length) return fail(400);
				if (req.path === '/return')
					return await returnAsGuest(
						settings,
						id,
						readKey(req, returnId(id)),
						res
					);
				const key = readKey(req, id);
				if (req.path === '/end')
					return await end(settings, id, key, res);
				return res.json(visible(await rotate(settings, id, key)));
			} catch (err) {
				if (
					err instanceof InvalidSession &&
					['/resume', '/return'].includes(req.path) &&
					!res.headersSent
				) {
					res.clearCookie(
						cookieName(req.path === '/return' ? returnId(id) : id),
						cookieOptions
					);
				}
				if (!res.headersSent)
					return fail(err instanceof InvalidSession ? 401 : 503);
			} finally {
				active--;
			}
		});
	});
}

module.exports = { registerAppSession, sessionSettings };
