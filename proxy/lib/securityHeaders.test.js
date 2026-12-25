const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { once } = require('events');

const SERVER = path.join(__dirname, '..', 'server.js');
const ADMIN = 'https://admin.example.org';

const freePort = async () => {
	const probe = http.createServer().listen(0, '127.0.0.1');
	await once(probe, 'listening');
	const { port } = probe.address();
	probe.close();
	await once(probe, 'close');
	return port;
};

// Starts the real server.js, so a middleware that is not wired in fails here.
const startServer = async (t, setting) => {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'oriso-headers-'));
	fs.mkdirSync(path.join(cwd, 'build', 'static'), { recursive: true });
	fs.writeFileSync(path.join(cwd, 'build', 'beratung-hilfe.html'), 'shell');
	fs.writeFileSync(path.join(cwd, 'build', 'config.js'), '');
	fs.writeFileSync(path.join(cwd, 'build', 'static', 'a.js'), '');
	const port = await freePort();
	const env = { ...process.env, PORT: String(port), CI: 'true' };
	delete env.FRONTEND_THEME_PREVIEW_ORIGINS;
	if (setting !== undefined) {
		env.FRONTEND_THEME_PREVIEW_ORIGINS = setting;
	}
	const child = spawn(process.execPath, [SERVER], { cwd, env });
	t.after(async () => {
		if (child.exitCode === null && child.signalCode === null) {
			child.kill('SIGKILL');
			await once(child, 'exit');
		}
		fs.rmSync(cwd, { recursive: true, force: true });
	});
	let log = '';
	await new Promise((resolve, reject) => {
		const onData = (data) => {
			log += data;
			if (log.includes('Starting the server')) resolve();
		};
		child.stdout.on('data', onData);
		child.stderr.on('data', onData);
		child.once('exit', () => reject(new Error(log)));
	});
	return {
		log: () => log,
		// http.request sends the path as written; fetch would normalise it.
		send: (url, { body, ...options } = {}) =>
			new Promise((resolve, reject) => {
				const request = http.request(
					{ host: '127.0.0.1', port, path: url, ...options },
					(response) => {
						response.resume();
						response.on('end', () => resolve(response));
					}
				);
				request.on('error', reject);
				request.end(body);
			})
	};
};

const assertCommon = ({ headers }, label) => {
	assert.equal(headers['x-content-type-options'], 'nosniff', label);
	assert.equal(headers['referrer-policy'], 'same-origin', label);
};

const assertSameOriginOnly = (response, label) => {
	assert.equal(
		response.headers['content-security-policy'],
		"base-uri 'self'; object-src 'none'; script-src-attr 'none'; frame-ancestors 'self'",
		label
	);
	assert.equal(response.headers['x-frame-options'], 'SAMEORIGIN', label);
	assertCommon(response, label);
};

test('pages, assets and API replies are same-origin only', async (t) => {
	const server = await startServer(t);
	for (const [url, status, method] of [
		['/', 200],
		['/login', 200],
		['/login', 200, 'HEAD'],
		['/?gcid=42', 200, 'HEAD'],
		['/theme-demo', 200],
		['/config.js', 200],
		['/static/a.js', 200],
		['/static/missing.js', 404],
		['/api/livekit/token?roomName=x', 401]
	]) {
		const response = await server.send(url, { method });
		assert.equal(response.statusCode, status, url);
		assertSameOriginOnly(response, url);
	}
	const { headers } = await server.send('/login');
	assert.equal(headers['cache-control'], 'no-cache');
});

test('a request rejected before the routes keeps the headers', async (t) => {
	const server = await startServer(t);
	const response = await server.send('/api/livekit/token', {
		method: 'POST',
		body: '{',
		headers: { 'content-type': 'application/json' }
	});
	assert.equal(response.statusCode, 400);
	// Express replaces the CSP on its own error page with "default-src 'none'".
	assert.equal(response.headers['x-frame-options'], 'SAMEORIGIN');
	assertCommon(response);
});

test('only the theme preview accepts the configured origins', async (t) => {
	const server = await startServer(t, `${ADMIN}, http://localhost:9000`);
	for (const url of ['/theme-demo', '/theme-demo/', '/theme-demo?a=/login']) {
		const response = await server.send(url);
		assert.equal(
			response.headers['content-security-policy'],
			`base-uri 'self'; object-src 'none'; script-src-attr 'none'; frame-ancestors 'self' ${ADMIN} http://localhost:9000`,
			url
		);
		assert.equal(response.headers['x-frame-options'], undefined, url);
		assertCommon(response, url);
	}
	for (const url of [
		'/',
		'/login',
		'/login?x=/theme-demo',
		'/theme-demo-fake',
		'/theme-demo/login',
		'/theme-demo/../login',
		'/theme-demo%2f..%2flogin',
		'/THEME-DEMO',
		'/x/theme-demo'
	]) {
		const { headers } = await server.send(url);
		// Express may answer an odd path with its own, stricter error page.
		assert.match(
			headers['content-security-policy'],
			/^(base-uri 'self'; object-src 'none'; script-src-attr 'none'; frame-ancestors 'self'|default-src 'none')$/,
			url
		);
		assert.equal(headers['x-frame-options'], 'SAMEORIGIN', url);
	}
});

for (const setting of [
	'',
	'*',
	'https://*.example.org',
	`${ADMIN}/`,
	`${ADMIN}/path`,
	`${ADMIN};script-src`,
	`${ADMIN}'`,
	`x${ADMIN}`,
	'https://user@admin.example.org',
	'admin.example.org',
	"'none'",
	'null',
	'data:'
]) {
	test(`the setting ${JSON.stringify(setting)} allows nobody`, async (t) => {
		const server = await startServer(t, setting);
		assertSameOriginOnly(await server.send('/theme-demo'), setting);
		assert.equal(server.log().includes('ignored 1 value'), setting !== '');
	});
}

test('one bad value does not remove the good ones', async (t) => {
	const server = await startServer(t, `* ${ADMIN}`);
	const { headers } = await server.send('/theme-demo');
	assert.equal(
		headers['content-security-policy'],
		`base-uri 'self'; object-src 'none'; script-src-attr 'none'; frame-ancestors 'self' ${ADMIN}`
	);
});
