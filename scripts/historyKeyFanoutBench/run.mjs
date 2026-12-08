// Drives one benchmark run in Chromium against a LOCAL Synapse.
//
//   node scripts/historyKeyFanoutBench/run.mjs <dataset.json> <dev|prototype> \
//     <browse|stay|call> <seconds> <out.json> [profile.cpuprofile]
//
// browse: a counsellor clicks through all conversations, 15 s each.
// stay:   a counsellor stays in one unreadable conversation.
// call:   stay, plus what a running call adds (media keys every 20 s, a new
//         device of the advice seeker every 30 s, one own chat message), with
//         4x CPU slowdown and a CPU profile.
// The page is served by `vite --config vite.matrix-smoke.config.ts` on
// BENCH_PAGE_URL (default http://127.0.0.1:9011).
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createBenchApi, postUnreadable } from './lib.mjs';

const [datasetFile, mode, scenario, secondsArg, outFile, profileFile] =
	process.argv.slice(2);
const seconds = Number(secondsArg);
const dataset = JSON.parse(readFileSync(datasetFile, 'utf8'));
const pageUrl = process.env.BENCH_PAGE_URL ?? 'http://127.0.0.1:9011';
const { api, password, createKeyedDevice } = createBenchApi(dataset.baseUrl);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const postAsAsker = (room, body) =>
	api(
		'PUT',
		`/_matrix/client/v3/rooms/${encodeURIComponent(room.roomId)}/send/m.room.message/bench-${Date.now()}-${Math.random()}`,
		{ msgtype: 'm.text', body },
		room.asker.accessToken
	);

// The project pins its own Playwright; use the preinstalled Chromium if set.
/** Removes the devices earlier runs left on "me", so every run starts equal. */
const removeOwnDevices = async () => {
	const localpart = dataset.me.localpart;
	const session = await api('POST', '/_matrix/client/v3/login', {
		type: 'm.login.password',
		identifier: { type: 'm.id.user', user: localpart },
		password: password(localpart)
	});
	const { devices } = await api(
		'GET',
		'/_matrix/client/v3/devices',
		undefined,
		session.access_token
	);
	const stale = devices
		.map((device) => device.device_id)
		.filter((id) => id !== session.device_id);
	if (stale.length > 0) {
		const body = { devices: stale };
		const auth = {
			type: 'm.login.password',
			identifier: { type: 'm.id.user', user: localpart },
			password: password(localpart)
		};
		try {
			await api(
				'POST',
				'/_matrix/client/v3/delete_devices',
				body,
				session.access_token
			);
		} catch (error) {
			const uia = JSON.parse(String(error).replace(/^[^{]*/, ''));
			await api(
				'POST',
				'/_matrix/client/v3/delete_devices',
				{ ...body, auth: { ...auth, session: uia.session } },
				session.access_token
			);
		}
	}
	await api('POST', '/_matrix/client/v3/logout', {}, session.access_token);
	return stale.length;
};
const removedOwnDevices = await removeOwnDevices();
for (const room of dataset.rooms.filter((entry) => entry.undecryptable))
	await postUnreadable(api, room.roomId, room.asker);

const browser = await chromium.launch(
	process.env.BENCH_CHROMIUM
		? { executablePath: process.env.BENCH_CHROMIUM }
		: {}
);
const context = await browser.newContext();
const page = await context.newPage();
page.on('pageerror', (error) => console.error('[page]', error.message));
const cdp = await context.newCDPSession(page);
await page.goto(`${pageUrl}/scripts/historyKeyFanoutBench/harness.html`);
await page.waitForFunction(
	() =>
		document.querySelector('[data-testid="bench-status"]')?.textContent ===
		'loaded',
	undefined,
	{ timeout: 120_000 }
);

const first = dataset.rooms[0];
const started = await page.evaluate((config) => window.bench.start(config), {
	baseUrl: dataset.baseUrl,
	userLocalpart: dataset.me.localpart,
	password: password(dataset.me.localpart),
	mode,
	preLoginRoomIds: [first.roomId]
});
const readyAt = Date.now();
const elapsed = () => (Date.now() - readyAt) / 1000;
const open = (room) =>
	page.evaluate((roomId) => window.bench.open(roomId), room.roomId);

const callLatencies = [];
// Devices added during the run; logged out at the end so the dataset stays
// the same for the next run.
const churnDevices = [];
const chatLatencies = [];
let profile = null;

const probeLatencies = [];
if (scenario === 'probe') {
	// A media key (1 user, 1 device, as OrisoWidgetDriver sends it) while the
	// counsellor opens six conversations right after login, one per second.
	// The key's encryptToDeviceMessages waits on the same Olm-session lock as
	// the history-key requests, so its latency shows that wait.
	const askerDevice = (
		await api(
			'GET',
			'/_matrix/client/v3/account/whoami',
			undefined,
			first.asker.accessToken
		)
	).device_id;
	// BENCH_CPU=4 slows the page like B8's Dev measurements.
	const cpu = Number(process.env.BENCH_CPU ?? 1);
	if (cpu > 1)
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
	const probe = async () => {
		const t = Math.round((Date.now() - readyAt) / 100) / 10;
		const ms = await page.evaluate(
			([userId, deviceId]) => window.bench.sendCallKey(userId, deviceId),
			[first.asker.userId, askerDevice]
		);
		probeLatencies.push([t, ms]);
	};
	let opened = 0;
	while (elapsed() < seconds) {
		if (opened < 6 && elapsed() >= opened) {
			await open(dataset.rooms[opened]);
			opened += 1;
		}
		await probe();
		await sleep(500);
	}
} else if (scenario === 'browse') {
	const dwell = (seconds * 1000) / dataset.rooms.length;
	for (const room of dataset.rooms) {
		const openedAt = Date.now();
		await open(room);
		if (room.index === 2) {
			await sleep(5000);
			await page.evaluate(
				(roomId) =>
					window.bench.askWithReason(roomId, 'I changed my phone'),
				room.roomId
			);
		}
		while (Date.now() - openedAt < dwell) {
			await sleep(Math.min(10_000, dwell - (Date.now() - openedAt)));
			if (Date.now() - openedAt < dwell)
				await postAsAsker(room, 'still here');
		}
	}
} else {
	if (scenario === 'call') {
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
		await cdp.send('Profiler.enable');
		await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
		await cdp.send('Profiler.start');
	}
	await open(first);
	const askerDevice = (
		await api(
			'GET',
			'/_matrix/client/v3/account/whoami',
			undefined,
			first.asker.accessToken
		)
	).device_id;
	let tick = 0;
	let churn = 0;
	while (elapsed() < seconds) {
		await sleep(1000);
		tick += 1;
		if (tick === 20)
			await page.evaluate(
				(roomId) =>
					window.bench.askWithReason(roomId, 'I changed my phone'),
				first.roomId
			);
		if (tick % 10 === 0) await postAsAsker(first, `tick ${tick}`);
		if (scenario === 'call') {
			if (tick % 20 === 5)
				callLatencies.push(
					await page.evaluate(
						([userId, deviceId]) =>
							window.bench.sendCallKey(userId, deviceId),
						[first.asker.userId, askerDevice]
					)
				);
			if (tick % 30 === 15) {
				churn += 1;
				const localpart = first.asker.userId.slice(1).split(':')[0];
				churnDevices.push(
					createKeyedDevice(localpart, 100 + churn).catch((error) => {
						console.error('churn', error.message);
						return null;
					})
				);
			}
			if (tick === 60)
				chatLatencies.push(
					await page.evaluate(
						(roomId) =>
							window.bench.sendChatMessage(roomId, 'from me'),
						first.roomId
					)
				);
		}
	}
	if (scenario === 'call') {
		({ profile } = await cdp.send('Profiler.stop'));
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
	}
}

const stats = await page.evaluate(() => window.bench.stats());
for (const device of await Promise.all(churnDevices)) {
	if (device)
		await api(
			'POST',
			'/_matrix/client/v3/logout',
			{},
			device.accessToken
		).catch(() => undefined);
}
writeFileSync(
	outFile,
	JSON.stringify(
		{
			dataset: {
				prefix: dataset.prefix,
				devicesPerPeer: dataset.devicesPerPeer,
				rooms: dataset.rooms.length,
				undecryptable: dataset.rooms.filter(
					(room) => room.undecryptable
				).length
			},
			mode,
			scenario,
			seconds,
			preparedAtMs: started.preparedAt,
			removedOwnDevices,
			callKeyEncryptMs: callLatencies,
			probeEncryptMs: probeLatencies,
			cpuSlowdown: Number(process.env.BENCH_CPU ?? 1),
			chatSendMs: chatLatencies,
			stats
		},
		null,
		1
	)
);
if (profile && profileFile) writeFileSync(profileFile, JSON.stringify(profile));
await context.close();
await browser.close();
process.stdout.write(
	`${mode}/${scenario}/d${dataset.devicesPerPeer}: ` +
		`${stats.sendToDevice.messages} to-device messages in ` +
		`${stats.sendToDevice.requests} requests, ` +
		`${stats.sendToDevice.bytes} bytes\n`
);
