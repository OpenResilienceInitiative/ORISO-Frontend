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
	const provider = createProvider({ issuer: env.KEYCLOAK_REALM_URL });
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
// record or the response body. The separate public id only selects a record.
async function seal(value, key) {
	return new CompactEncrypt(Buffer.from(JSON.stringify(value)))
		.setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
		.encrypt(key);
}

async function readSession(store, origin, id, key) {
	const value = await store.read(id);
	if (!value) throw new InvalidSession();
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
	return { value, record };
}

function visible({ id, access, accessUntil, refreshUntil }) {
	return { id, access, accessUntil, refreshUntil };
}

function session(grant, id, origin, limit) {
	const refreshUntil = Math.min(grant.refreshUntil, limit);
	const accessUntil = Math.min(grant.accessUntil, refreshUntil);
	if (!(accessUntil > Date.now())) throw new InvalidSession();
	return { ...grant, id, origin, limit, accessUntil, refreshUntil };
}

async function begin({ provider, store, origin }, payload, res) {
	const grant = await provider.begin(payload.access, payload.refresh);
	const id = randomBytes(24).toString('base64url');
	const key = randomBytes(32);
	const record = session(grant, id, origin, Date.now() + absoluteLimit);
	const value = await seal(record, key);
	if (
		!(await store.swap(id, null, value, record.refreshUntil - Date.now()))
	) {
		throw new Error('Session unavailable');
	}
	res.cookie(cookieName(id), key.toString('base64url'), cookieOptions);
	res.status(200).json(visible(record));
}

async function rotate({ provider, store, origin }, id, key, res) {
	// A second pod may be handling a refresh. It commits with compare-and-set
	// or drops its reservation. Contention never starts a second grant.
	for (let attempt = 0; attempt < 15; attempt++) {
		const { value, record } = await readSession(store, origin, id, key);
		if (record.pending) {
			await delay(100);
			continue;
		}
		if (record.accessUntil > Date.now() + 15000)
			return res.json(visible(record));
		const pending = await seal({ ...record, pending: true }, key);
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
		} catch (error) {
			const remaining = record.refreshUntil - Date.now();
			if (error instanceof InvalidSession || remaining <= 0) {
				await store.swap(id, pending, null);
			} else {
				await store.swap(id, pending, value, remaining);
			}
			throw error;
		}
		if (
			!(await store.swap(
				id,
				pending,
				await seal(next, key),
				next.refreshUntil - Date.now()
			))
		) {
			// A concurrent logout owned the session while Keycloak replied.
			await provider.end(next.refresh).catch(() => undefined);
			throw new InvalidSession();
		}
		return res.json(visible(next));
	}
	throw new Error('Session busy');
}

async function end({ provider, store, origin }, id, key, res) {
	// Clear this login only. A late logout must never clear a newer cookie.
	res.clearCookie(cookieName(id), cookieOptions);
	for (let attempt = 0; attempt < 3; attempt++) {
		const { value, record } = await readSession(store, origin, id, key);
		if (!(await store.swap(id, value, null))) continue;
		await provider.end(record.refresh);
		return res.status(204).end();
	}
	throw new Error('Session busy');
}

function registerAppSession(app, settings = sessionSettings(process.env)) {
	const parse = express.json({ limit: '64kb', inflate: false, strict: true });
	let active = 0;
	app.use('/app-session', (req, res, next) => {
		res.set({
			'Cache-Control': 'no-store',
			'Referrer-Policy': 'no-referrer'
		});
		const fail = (status) =>
			res.status(status).json({ error: 'session_unavailable' });
		if (
			settings.mode === 'off' ||
			!['/begin', '/resume', '/end'].includes(req.path)
		)
			return fail(404);
		if (req.method !== 'POST') return fail(405);
		if (req.url !== req.path) return fail(400);
		const id = req.get('X-Oriso-Session');
		const starting = req.path === '/begin';
		if (
			req.get('Origin') !== settings.origin ||
			req.get('Host') !== new URL(settings.origin).host ||
			(req.get('Sec-Fetch-Site') &&
				req.get('Sec-Fetch-Site') !== 'same-origin') ||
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
				if (Object.keys(payload).length) return fail(400);
				const key = readKey(req, id);
				if (req.path === '/end')
					return await end(settings, id, key, res);
				return await rotate(settings, id, key, res);
			} catch (err) {
				if (!res.headersSent)
					return fail(err instanceof InvalidSession ? 401 : 503);
			} finally {
				active--;
			}
		});
	});
}

module.exports = { registerAppSession, sessionSettings };
