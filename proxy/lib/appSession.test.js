const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { generateKeyPair, SignJWT } = require('jose');
const { randomBytes } = require('node:crypto');
const { registerAppSession } = require('./appSession');
const { createProvider } = require('./sessionProvider');
const { sessionSettings } = require('./appSession');
const { connectStore, storeOptions } = require('./sessionStore');
const { testSharedStore } = require('../test/sessionRedis');

const origin = 'https://app.example.test';
const issuer = origin + '/auth/realms/test';
const pair = generateKeyPair('RS256');

async function grant(claims = {}, lifespan = '5m') {
	const { privateKey } = await pair;
	return new SignJWT({
		azp: 'app',
		sid: 'session',
		sub: 'synthetic',
		typ: 'Bearer',
		tenantId: 7,
		...claims
	})
		.setProtectedHeader({ alg: 'RS256' })
		.setIssuer(issuer)
		.setIssuedAt()
		.setExpirationTime(lifespan)
		.sign(privateKey);
}

function fixtureStore() {
	const data = new Map();
	return {
		data,
		read: async (id) => data.get(id) ?? null,
		async swap(id, old, next, ttl) {
			if ((data.get(id) ?? null) !== old) return false;
			if (next === null) data.delete(id);
			else {
				assert.ok(ttl > 0 && ttl <= 8 * 60 * 60 * 1000);
				data.set(id, next);
			}
			return true;
		}
	};
}

const body = async () => ({
	access: await grant(),
	refresh: randomBytes(32).toString('base64url')
});
const post = (app, path, selector = 'begin') =>
	request(app)
		.post('/app-session/' + path)
		.set('Host', 'app.example.test')
		.set('Origin', origin)
		.set('Sec-Fetch-Site', 'same-origin')
		.set('X-Oriso-Session', selector);

function application(options = {}) {
	const app = express();
	registerAppSession(app, options);
	app.use((_req, res) => res.status(200).send('SPA'));
	return app;
}

async function setup(store = fixtureStore(), options = {}) {
	const { publicKey } = await pair;
	const fresh = await grant();
	const rotated = randomBytes(32).toString('base64url');
	const calls = [];
	const upstream = async (url, init) => {
		calls.push({ url: String(url), init });
		if (String(url).endsWith('/logout'))
			return new Response(null, { status: 204 });
		if (String(url).endsWith('/conversion')) return options.guest();
		if (options.respond) return options.respond(calls.length);
		return Response.json({
			access_token: fresh,
			refresh_token: rotated,
			expires_in: 300,
			refresh_expires_in: 600,
			harmless: 'extra'
		});
	};
	const provider = createProvider({
		issuer,
		fetchImpl: upstream,
		jwks: publicKey
	});
	const config = { mode: 'active', origin, provider, store, ...options };
	return { app: application(config), config, calls, store, rotated, fresh };
}

test('disabled namespace never returns a shell, accepts data or caches errors', async () => {
	const app = application({ mode: 'off' });
	for (const req of [
		post(app, 'begin'),
		request(app).get('/app-session/resume')
	]) {
		await req
			.expect(404)
			.expect('Cache-Control', /no-store/)
			.expect('Content-Type', /json/);
	}
	await request(app).get('/login').expect(200, 'SPA');
});

test('same origin, host, explicit header and strict body are required before any grant', async () => {
	const { app, calls } = await setup();
	const payload = await body();
	const begin = () => post(app, 'begin');
	for (const req of [
		begin().unset('Origin'),
		begin().set('Origin', 'https://other.example.test'),
		begin().set('Sec-Fetch-Site', 'cross-site'),
		begin().set('Host', 'another.example.test'),
		begin().unset('X-Oriso-Session')
	])
		await req.send(payload).expect(403);
	await request(app).get('/app-session/begin').expect(405);
	await begin().type('form').send(payload).expect(415);
	await begin()
		.send({ ...payload, url: origin })
		.expect(400);
	await begin().type('json').send('{').expect(400);
	await begin()
		.send({ ...payload, access: 'x'.repeat(70000) })
		.expect(413);
	await post(app, 'begin?data=x').send(payload).expect(400);
	await post(app, 'start').send({}).expect(404);
	assert.equal(calls.length, 0);
});

test('long access grants leave time to renew before the shorter provider idle limit', async () => {
	const access = await grant({}, '5h');
	const { app } = await setup(fixtureStore(), {
		respond: () =>
			Response.json({
				access_token: access,
				refresh_token: randomBytes(32).toString('base64url'),
				expires_in: 18000,
				refresh_expires_in: 1800
			})
	});
	const start = Date.now();
	const { body: accepted } = await post(app, 'begin')
		.send(await body())
		.expect(200);
	assert.equal(accepted.access, access);
	assert.ok(accepted.refreshUntil >= start + 1800000);
	assert.ok(accepted.accessUntil >= start + 1500000);
	assert.ok(accepted.accessUntil <= accepted.refreshUntil - 90000);
});

test('only the access token reaches the SPA, and only the HttpOnly cookie opens the record', async () => {
	const { app, config, calls, store, fresh, rotated } = await setup();
	const credentials = await body();
	const result = await post(app, 'begin')
		.send(credentials)
		.expect(200)
		.expect('Cache-Control', /no-store/);
	const { id, access, accessUntil, refreshUntil } = result.body;
	assert.deepEqual(Object.keys(result.body).sort(), [
		'access',
		'accessUntil',
		'id',
		'refreshUntil'
	]);
	assert.equal(access, fresh);
	assert.ok(accessUntil > Date.now() && accessUntil < refreshUntil);
	assert.match(id, /^[a-zA-Z0-9_-]{32}$/);
	const [set] = result.headers['set-cookie'];
	const cookie = set.split(';')[0];
	assert.ok(cookie.startsWith('__Host-oriso-' + id + '='));
	for (const flag of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Strict'])
		assert.ok(set.split('; ').includes(flag));
	assert.doesNotMatch(set, /Domain|Max-Age|Expires/);
	const persisted = store.data.get(id);
	assert.ok(persisted);
	for (const value of [
		fresh,
		rotated,
		credentials.refresh,
		cookie.split('=')[1]
	]) {
		assert.ok(!persisted.includes(value));
	}
	for (const value of [rotated, credentials.refresh, cookie.split('=')[1]])
		assert.ok(!result.text.includes(value));
	assert.equal(calls.length, 1);
	assert.equal(calls[0].init.redirect, 'error');
	assert.equal(calls[0].url, issuer + '/protocol/openid-connect/token');
	assert.equal(calls[0].init.body.get('client_id'), 'app');
	assert.equal(calls[0].init.body.get('refresh_token'), credentials.refresh);
	const peer = application(config);
	const resume = () => post(peer, 'resume', id);
	await resume().send({}).expect(401);
	await resume()
		.set('Cookie', cookie + '; ' + cookie)
		.send({})
		.expect(401);
	await resume()
		.set(
			'Cookie',
			cookie.split('=')[0] + '=' + randomBytes(32).toString('base64url')
		)
		.send({})
		.expect(401);
	const again = await resume().set('Cookie', cookie).send({}).expect(200);
	assert.deepEqual(again.body, result.body);
	assert.equal(again.headers['set-cookie'], undefined);
	assert.equal(calls.length, 1);
	const closed = await post(peer, 'end', id)
		.set('Cookie', cookie)
		.send({})
		.expect(204);
	assert.match(
		closed.headers['set-cookie'][0],
		/Max-Age=0|Expires=Thu, 01 Jan 1970/
	);
	assert.equal(store.data.size, 0);
	assert.equal(calls[1].url, issuer + '/protocol/openid-connect/logout');
	assert.equal(calls[1].init.body.get('refresh_token'), rotated);
	await resume().set('Cookie', cookie).send({}).expect(401);
});

test('a retired route expires only the matching cookie on a same-origin resume', async () => {
	const { config } = await setup();
	const { id, call } = await loggedIn(config);
	const retired = application({ mode: 'off' });
	const response = await call('resume', retired).expect(410);
	assert.equal(response.headers['x-oriso-session-mode'], 'off');
	assert.ok(
		response.headers['set-cookie'][0].startsWith(
			'__Host-oriso-' + id + '=;'
		)
	);
	await post(retired, 'resume', id)
		.set('Origin', 'https://other.example.test')
		.send({})
		.expect(404);
});

test('a same-origin browser without fetch metadata can retire after drain', async () => {
	const { config } = await setup();
	const { id, call } = await loggedIn(config);
	const draining = application({ ...config, mode: 'drain' });
	const retired = application({ mode: 'off' });
	for (const server of [application(config), draining]) {
		await call('resume', server).unset('Sec-Fetch-Site').expect(200);
	}
	for (const route of ['resume', 'return']) {
		await post(retired, route, id)
			.unset('Sec-Fetch-Site')
			.send({})
			.expect('X-Oriso-Session-Mode', 'off')
			.expect(410);
		await post(retired, route, id)
			.unset('Origin')
			.unset('Sec-Fetch-Site')
			.send({})
			.expect(404);
		await post(retired, route, id)
			.set('Sec-Fetch-Site', 'same-site')
			.send({})
			.expect(404);
	}
});

test('an invalid access token never triggers a provider request', async () => {
	const { app, calls } = await setup();
	for (const access of [
		'untrusted',
		await grant({ azp: 'other' }),
		await grant({ typ: 'Refresh' }),
		await grant({ sid: '' })
	]) {
		await post(app, 'begin')
			.send({ ...(await body()), access })
			.expect(401);
	}
	assert.equal(calls.length, 0);
});

test('a provider response must retain the verified subject, session and tenant', async () => {
	for (const change of [
		{ sub: 'other' },
		{ tenantId: 3 },
		{ sid: 'changed' },
		{ azp: 'other' },
		{ realm_access: { roles: ['consultant'] } },
		{ realm_access: { roles: 'consultant' } }
	]) {
		const { app, store } = await setup(undefined, {
			respond: async () =>
				Response.json({
					access_token: await grant(change),
					refresh_token: 'synthetic',
					expires_in: 300,
					refresh_expires_in: 600
				})
		});
		const r = await post(app, 'begin')
			.send(await body())
			.expect(401);
		assert.equal(r.headers['set-cookie'], undefined);
		assert.equal(store.data.size, 0);
	}
});

test('no provider body is reflected and a transient failure does not issue a cookie', async () => {
	for (const code of [400, 429, 500]) {
		const { app } = await setup(undefined, {
			respond: async () =>
				Response.json(
					{ error: 'invalid_grant', description: 'private-fixture' },
					{ status: code }
				)
		});
		const r = await post(app, 'begin')
			.send(await body())
			.expect(code === 400 ? 401 : 503);
		assert.ok(!r.text.includes('private-fixture'));
		assert.equal(r.headers['set-cookie'], undefined);
	}
});

test('enabling or draining requires explicit HTTPS settings and dedicated TLS storage', () => {
	assert.deepEqual(sessionSettings({}), { mode: 'off' });
	assert.throws(() => sessionSettings({ APP_SESSION_MODE: 'yes' }));
	for (const bad of [
		'http://app.example.test',
		origin + '/',
		origin + '/other',
		origin + '?x'
	]) {
		assert.throws(() =>
			sessionSettings({
				APP_SESSION_MODE: 'active',
				APP_SESSION_ORIGIN: bad
			})
		);
	}
	for (const bad of [
		'http://key.example.test/realms/name',
		issuer + '?extra=1',
		origin + '/not-a-realm'
	]) {
		assert.throws(() => createProvider({ issuer: bad }));
	}
	assert.throws(() => connectStore('redis://example.test'));
});

test('the store requires a dedicated TLS identity and never reflects configuration', () => {
	const name = 'session-server';
	const value = randomBytes(27).toString('base64url');
	const endpoint =
		'rediss://' + name + ':' + value + '@cache.example.test:6380';
	const options = storeOptions(endpoint);
	assert.equal(options.socket.tls, true);
	assert.equal(options.socket.host, 'cache.example.test');
	assert.equal(options.socket.port, 6380);
	assert.equal(options.username, name);
	assert.equal(options.password, value);
	for (const invalid of [
		null,
		'rediss://cache.example.test',
		'rediss://' + name + '@cache.example.test',
		endpoint.replace(name, 'default'),
		endpoint.replace(name, ''),
		endpoint.replace('rediss:', 'redis:'),
		endpoint + '?option=test',
		endpoint + '#fragment',
		endpoint.replace('6380', 'invalid'),
		endpoint + '/invalid',
		endpoint.replace(value, '%zz')
	]) {
		assert.throws(
			() => storeOptions(invalid),
			(error) =>
				error.message === 'Invalid session store settings' &&
				!JSON.stringify(error).includes(value)
		);
	}
});

async function loggedIn(config) {
	const app = application(config);
	const opened = await post(app, 'begin')
		.send(await body())
		.expect(200);
	const cookie = opened.headers['set-cookie'][0].split(';')[0];
	const { id } = opened.body;
	return {
		app,
		id,
		opened,
		cookie,
		call: (path, other = app) =>
			post(other, path, id).set('Cookie', cookie).send({})
	};
}

// The normal cookie always ends with the browser. Only the server can
// confirm that this session may additionally resume as a live chat guest.
async function guestFixture(state = 'ELIGIBLE') {
	const { config, store, calls } = await setup(undefined, {
		guest: () =>
			Response.json({
				userId: 'synthetic',
				state,
				finishedOrigin: false
			})
	});
	const login = await loggedIn(config);
	const start = (remainingMs) =>
		post(login.app, 'window', login.id)
			.set('Cookie', login.cookie)
			.send({ remainingMs });
	const reopen = (ticket) =>
		post(application(config), 'return', login.id)
			.set('Cookie', ticket)
			.send({});
	const setState = (value) => {
		state = value;
	};
	return { ...login, store, calls, start, reopen, setState };
}

test('returning as a guest requires a live, same-user, time-limited ticket', async (t) => {
	t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
	const { id, store, calls, cookie, start, reopen, setState } =
		await guestFixture();
	const until = Date.now() + 45_000;
	const issued = await start(45_000).expect(200);
	assert.deepEqual(issued.body, { remainingMs: 45000 });
	assert.equal(
		calls[1].url,
		origin + '/service/users/live-chat-account/conversion'
	);
	assert.equal(calls[1].init.redirect, 'error');
	assert.equal(calls[1].init.credentials, 'omit');
	const [set] = issued.headers['set-cookie'];
	assert.ok(set.startsWith('__Host-oriso-return-' + id + '='));
	for (const flag of [
		'Path=/',
		'HttpOnly',
		'Secure',
		'SameSite=Strict',
		'Expires=' + new Date(until).toUTCString()
	])
		assert.ok(set.split('; ').includes(flag));
	const ticket = set.split(';')[0];
	assert.notEqual(ticket.split('=')[1], cookie.split('=')[1]);
	for (const val of store.data.values()) {
		assert.ok(
			!val.includes(cookie.split('=')[1]) &&
				!val.includes(ticket.split('=')[1])
		);
	}
	await reopen(cookie).expect(401);
	const resumed = await reopen(ticket).expect(200);
	assert.equal(resumed.body.id, id);
	assert.equal(resumed.body.refresh, undefined);
	assert.doesNotMatch(resumed.headers['set-cookie'][0], /Max-Age|Expires/);
	setState('PROMOTED');
	await reopen(ticket).expect(401);
	setState('ELIGIBLE');
	await reopen(ticket).expect(401);
});

test('a guest return expires on the original deadline, also on reload', async (t) => {
	t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
	const { start, reopen, call } = await guestFixture();
	const until = Date.now() + 5000;
	const first = await start(5000).expect(200);
	const ticket = first.headers['set-cookie'][0].split(';')[0];
	t.mock.timers.tick(1000);
	const again = await start(until - Date.now()).expect(200);
	assert.equal(again.body.remainingMs, 4000);
	t.mock.timers.tick(4001);
	await reopen(ticket).expect(401);
	await reopen(again.headers['set-cookie'][0].split(';')[0]).expect(401);
	// Even a browser that restores session cookies cannot outlive this deadline.
	await call('resume').expect(401);
	await start(30000).expect(401);
	// The open tab still owns the original session for the sign-out handlers.
	await call('end').expect(204);
});

test('guest windows never extend a lasting account, a staff account or a different user', async () => {
	for (const state of [
		'PROMOTED',
		'ALREADY_REGISTERED',
		'NOT_ELIGIBLE',
		'ANONYMOUS_FINISHED',
		'unknown'
	]) {
		const { start, call } = await guestFixture(state);
		await start(45000).expect(403);
		await call('resume').expect(200);
	}
	const { config } = await setup(undefined, {
		guest: () =>
			Response.json({
				userId: 'other',
				state: 'ELIGIBLE',
				finishedOrigin: false
			})
	});
	const { app, id, cookie } = await loggedIn(config);
	await post(app, 'window', id)
		.set('Cookie', cookie)
		.send({ remainingMs: 10_000 })
		.expect(403);
});

test('return is unavailable after logout, explicit closure or a bad deadline', async () => {
	for (const close of [true, false]) {
		const { start, reopen, call, store } = await guestFixture();
		for (const value of [-1, 0.1, 901000, 'later'])
			await start(value).expect(400);
		const first = await start(40_000).expect(200);
		const cookie = first.headers['set-cookie'][0].split(';')[0];
		if (close) await start(0).expect(204);
		else await call('end').expect(204);
		await reopen(cookie).expect(401);
		assert.equal(store.data.size, close ? 1 : 0);
	}
});

test('closing a window fences an earlier approval still in flight', async () => {
	const checked = Promise.withResolvers();
	const response = Promise.withResolvers();
	const { config } = await setup(undefined, {
		guest: () => {
			checked.resolve();
			return response.promise;
		}
	});
	const { app, id, cookie } = await loggedIn(config);
	const window = (remainingMs) =>
		post(app, 'window', id).set('Cookie', cookie).send({ remainingMs });
	const opening = window(45000).then((r) => r);
	await checked.promise;
	await window(0).expect(204);
	response.resolve(
		Response.json({
			userId: 'synthetic',
			state: 'ELIGIBLE',
			finishedOrigin: false
		})
	);
	const late = await opening;
	assert.equal(late.status, 503);
	assert.equal(late.headers['set-cookie'], undefined);
});

test('draining stops admission without interrupting existing sessions', async () => {
	const { config } = await setup();
	const { call } = await loggedIn(config);
	const drain = application({ ...config, mode: 'drain' });
	await post(drain, 'begin')
		.send(await body())
		.expect(503);
	await call('resume', drain).expect(200);
	await call('end', drain).expect(204);
});

test('storage outage never returns a grant or an accepted login', async () => {
	const { app } = await setup({
		swap: async () => {
			throw new Error('test-store-failure');
		}
	});
	const r = await post(app, 'begin')
		.send(await body())
		.expect(503);
	assert.equal(r.headers['set-cookie'], undefined);
	assert.ok(!r.text.includes('test-store-failure'));
});

function rotationTest(name, check) {
	for (const backend of ['fixture', 'redis']) {
		test(
			name + ' / ' + backend,
			{ skip: backend === 'redis' && !process.env.ORISO_TEST_REDIS },
			async (t) => {
				const store =
					backend === 'redis'
						? await testSharedStore(t)
						: fixtureStore();
				const fresh = await grant();
				const reply = (ttl = 300) =>
					Response.json({
						access_token: fresh,
						refresh_token: randomBytes(32).toString('base64url'),
						expires_in: ttl,
						refresh_expires_in: 900
					});
				let renewal;
				const { config, calls } = await setup(store, {
					respond: async (n) => (n === 1 ? reply(5) : renewal())
				});
				const current = await loggedIn(config);
				const peer = application(config);
				await check({
					calls,
					...current,
					peer,
					reply,
					store,
					renew: (fn) => {
						renewal = fn;
					}
				});
			}
		);
	}
}

rotationTest(
	'two tabs on different pods renew once',
	async ({ calls, call, peer, reply, renew }) => {
		renew(async () => {
			await new Promise((r) => setTimeout(r, 80));
			return reply();
		});
		const [a, b] = await Promise.all([
			call('resume').expect(200),
			call('resume', peer).expect(200)
		]);
		assert.deepEqual(a.body, b.body);
		assert.equal(calls.length, 2);
		assert.equal(a.headers['set-cookie'], undefined);
		assert.equal(b.headers['set-cookie'], undefined);
	}
);

rotationTest(
	'logout invalidates an in-flight rotation',
	async ({ id, store, call, peer, reply, renew }) => {
		const ready = Promise.withResolvers();
		const pending = Promise.withResolvers();
		renew(async () => {
			ready.resolve();
			return pending.promise;
		});
		const finishing = call('resume')
			.expect(401)
			.then((r) => r);
		await ready.promise;
		await call('end', peer).expect(204);
		pending.resolve(reply());
		const result = await finishing;
		const cleared = result.headers['set-cookie'];
		assert.equal(cleared?.length, 1);
		assert.ok(cleared[0].startsWith('__Host-oriso-' + id + '=;'));
		assert.match(cleared[0], /Max-Age=0|Expires=Thu, 01 Jan 1970/);
		assert.equal(await store.read(id), null);
		await call('resume').expect(401);
	}
);

rotationTest(
	'a transient outage is recoverable and a revoked session is terminal',
	async ({ id, store, call, peer, reply, renew }) => {
		renew(async () => new Response(null, { status: 503 }));
		await call('resume').expect(503);
		assert.ok(await store.read(id));
		renew(async () => reply(5));
		await call('resume', peer).expect(200);
		renew(async () =>
			Response.json({ error: 'invalid_grant' }, { status: 400 })
		);
		await call('resume').expect(401);
		assert.equal(await store.read(id), null);
		await call('resume', peer).expect(401);
	}
);
