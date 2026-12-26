import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { fixture } from '../playwright/product-vite/dev-fixture.mjs';
import { serveBundledProduct } from '../config/vite-product-bundled.mjs';
import { loadProductEnvironment } from '../config/vite-product-config.mjs';
import { browserHost } from '../config/vite-product-dev-middleware.mjs';

const options = { timeout: 30000 };
const originalEnv = { ...process.env };
afterEach(() => {
	Object.keys(process.env).forEach((key) => delete process.env[key]);
	Object.assign(process.env, originalEnv);
});

const request = (url, { headers = {}, method = 'GET' } = {}) =>
	new Promise((resolve, reject) => {
		const outgoing = http.request(url, { method, headers }, (response) => {
			let body = '';
			response.on('data', (chunk) => (body += chunk));
			response.on('end', () =>
				resolve({
					status: response.statusCode,
					headers: response.headers,
					body
				})
			);
		});
		outgoing.setTimeout(5000, () =>
			outgoing.destroy(new Error('HTTP deadline'))
		);
		outgoing.on('error', reject);
		outgoing.end();
	});

/** Resolves with the open socket, or with the refusal's status. */
const upgrade = (url, headers = {}) =>
	new Promise((resolve, reject) => {
		const outgoing = http.request(url, {
			headers: { Connection: 'Upgrade', Upgrade: 'websocket', ...headers }
		});
		outgoing.setTimeout(5000, () =>
			outgoing.destroy(new Error('Upgrade deadline'))
		);
		outgoing.on('upgrade', (response, socket) =>
			resolve({ status: response.statusCode, socket })
		);
		outgoing.on('response', (response) => {
			response.resume();
			resolve({ status: response.statusCode });
		});
		outgoing.on('error', reject);
		outgoing.end();
	});

const backend = async (t) => {
	const upgrades = [];
	const sockets = [];
	const server = http.createServer((req, res) =>
		res.end(`backend ${req.url}`)
	);
	server.on('upgrade', (req, socket) => {
		upgrades.push(req.url);
		sockets.push(socket);
		socket.on('error', () => undefined);
		socket.write(
			'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'
		);
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	t.after(() => {
		sockets.forEach((socket) => socket.destroy());
		server.closeAllConnections();
		server.close();
	});
	return { url: `http://127.0.0.1:${server.address().port}`, upgrades };
};

const serve = async (t, { proxy, publicUrl = '/' } = {}) => {
	const value = fixture();
	t.after(() => value.cleanup());
	Object.assign(process.env, {
		PUBLIC_URL: publicUrl,
		REACT_APP_DEV_REMOTE_API_URL: 'http://127.0.0.1:9'
	});
	if (proxy) {
		const file = path.join(value.root, 'package.json');
		const pkg = JSON.parse(readFileSync(file, 'utf8'));
		writeFileSync(file, JSON.stringify({ ...pkg, proxy }));
	}
	const outDir = path.join(value.root, 'bundle');
	mkdirSync(path.join(outDir, 'static/js'), { recursive: true });
	writeFileSync(path.join(outDir, 'static/js/app-hash.js'), 'local bundle');
	writeFileSync(path.join(outDir, 'config.js'), 'local config');
	writeFileSync(path.join(outDir, 'beratung-hilfe.html'), 'app shell');
	const server = await serveBundledProduct(
		loadProductEnvironment({ root: value.root, mode: 'development' }),
		{ outDir, host: '127.0.0.1', port: 0 }
	);
	let closed;
	const close = () => (closed ??= server.close());
	t.after(close);
	return { url: server.url, close };
};

test(
	'serves the bundle itself when a package proxy is set',
	options,
	async (t) => {
		const { url: proxy } = await backend(t);
		const { url } = await serve(t, { proxy });
		const headers = { Accept: '*/*' };
		const script = await request(`${url}/static/js/app-hash.js`, {
			headers
		});
		assert.equal(script.body, 'local bundle');
		const other = await request(`${url}/other`, { headers });
		assert.equal(other.body, 'backend /other');
	}
);

test('serves files and pages under a PUBLIC_URL prefix', options, async (t) => {
	const { url } = await serve(t, { publicUrl: '/brand' });
	assert.match(url, /\/brand$/);
	assert.equal((await request(`${url}/config.js`)).body, 'local config');
	assert.equal(
		(await request(`${url}/static/js/app-hash.js`)).body,
		'local bundle'
	);
	assert.equal((await request(`${url}/login`)).body, 'app shell');
	assert.equal((await request(`${url}/static/js/gone.js`)).status, 404);
	const outside = await request(new URL('/login', url));
	assert.equal(outside.status, 302);
	assert.equal(outside.headers.location, '/brand/login');
});

test(
	'answers 404 for a missing file and the app for any page address',
	options,
	async (t) => {
		const { url } = await serve(t);
		for (const missing of ['/gone.css', '/gone.png', '/static/js/gone.js'])
			assert.equal((await request(url + missing)).status, 404, missing);
		for (const page of ['/', '/login', '/sessions/room.name'])
			assert.equal((await request(url + page)).body, 'app shell', page);
		assert.equal(
			(await request(url + '/login', { method: 'POST' })).status,
			404
		);
	}
);

test(
	'refuses WebSocket upgrades from a foreign host or origin',
	options,
	async (t) => {
		const { url: proxy, upgrades } = await backend(t);
		const { url } = await serve(t, { proxy });
		const headers = { Accept: 'application/json', Origin: url };
		// The proxy listens for upgrades from its first request on.
		await request(`${url}/other`, { headers });
		for (const foreign of [
			{ Host: 'evil.example' },
			{ Origin: 'https://evil.example' }
		])
			assert.equal(
				(await upgrade(`${url}/socket`, { ...headers, ...foreign }))
					.status,
				403
			);
		assert.deepEqual(upgrades, []);
		const { status, socket } = await upgrade(`${url}/socket`, headers);
		socket.destroy();
		assert.equal(status, 101);
		assert.deepEqual(upgrades, ['/socket']);
	}
);

test('closes while a proxied WebSocket is still open', options, async (t) => {
	const { url: proxy } = await backend(t);
	const { url, close } = await serve(t, { proxy });
	const headers = { Accept: 'application/json', Origin: url };
	await request(`${url}/other`, { headers });
	const { socket } = await upgrade(`${url}/socket`, headers);
	socket.on('error', () => undefined);
	const ended = new Promise((resolve) => socket.once('close', resolve));
	socket.resume();
	await close();
	await ended;
});

test('prints an address a browser can open', () => {
	assert.equal(browserHost('::1'), '[::1]');
	assert.equal(browserHost('::'), 'localhost');
	assert.equal(browserHost('0.0.0.0'), 'localhost');
	assert.equal(browserHost('127.0.0.1'), '127.0.0.1');
	assert.equal(browserHost('dev.example'), 'dev.example');
});
