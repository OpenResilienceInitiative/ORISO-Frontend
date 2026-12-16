// @vitest-environment oriso-jsdom
/**
 * B9 reproduction against a real Synapse: does signing in again after an
 * expired session leave the previous Matrix device behind?
 *
 * Runs the real Frontend modules (token bootstrap, persistence, auth guard,
 * teardown). Only the UserService token endpoint is emulated, exactly the way
 * `MatrixSynapseService.loginBrowserDevice` does it: a standard
 * `m.login.password` login bound to the requested `device_id`.
 *
 * Not part of `npm run test:unit` (it needs a homeserver). Run with
 * `vitest.synapse.config.mts` in this folder; see README.md.
 */
import { appendFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

const HS = process.env.B9_SYNAPSE_URL ?? 'http://127.0.0.1:8008';
const CYCLES = Number(process.env.B9_CYCLES ?? 5);

vi.mock('../../../src/resources/scripts/runtimeConfig', async (original) => ({
	...(await original<object>()),
	getMatrixHomeserverUrl: () =>
		process.env.B9_SYNAPSE_URL ?? 'http://127.0.0.1:8008'
}));

// UserService `GET /service/matrix/me/token?deviceId=…` → loginBrowserDevice.
vi.mock('../../../src/api/fetchData', async (original) => {
	const actual = await original<Record<string, unknown>>();
	return {
		...actual,
		fetchData: async ({ url }: { url: string }) => {
			if (!url.includes('/matrix/me/token')) {
				throw new Error(`Unexpected request in B9 harness: ${url}`);
			}
			const deviceId = new URL(url).searchParams.get('deviceId');
			const response = await fetch(
				`${process.env.B9_SYNAPSE_URL ?? 'http://127.0.0.1:8008'}/_matrix/client/v3/login`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						type: 'm.login.password',
						identifier: {
							type: 'm.id.user',
							user: process.env.B9_USER
						},
						password: process.env.B9_PASSWORD,
						device_id: deviceId,
						initial_device_display_name: 'ORISO Web'
					})
				}
			);
			const login = await response.json();
			if (!response.ok) throw new Error(`login ${response.status}`);
			return {
				accessToken: login.access_token,
				userId: login.user_id,
				deviceId: login.device_id,
				expiresInMs: 55 * 60 * 1000,
				uiaPassword: ''
			};
		}
	};
});

const SUBJECT = 'b9-keycloak-subject';

const fakeKeycloakJwt = (expSeconds: number) =>
	[
		btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })),
		btoa(JSON.stringify({ sub: SUBJECT, exp: expSeconds })),
		'sig'
	].join('.');

let adminToken = '';
let matrixUserId = '';

const listDevices = async (): Promise<string[]> => {
	const response = await fetch(
		`${HS}/_synapse/admin/v2/users/${encodeURIComponent(matrixUserId)}/devices`,
		{ headers: { Authorization: `Bearer ${adminToken}` } }
	);
	const body = await response.json();
	return (body.devices as { device_id: string }[]).map((d) => d.device_id);
};

const settle = async (expected?: number) => {
	// `keepalive` revocations are fire-and-forget; give them time to land.
	for (let i = 0; i < 40; i += 1) {
		await new Promise((resolve) => setTimeout(resolve, 50));
		if (expected !== undefined && (await listDevices()).length === expected)
			return;
	}
};

/** Morning: Keycloak sign-in, then the app bootstraps Matrix (AuthenticatedApp). */
const signIn = async (): Promise<string> => {
	const { setTokens } = await import('../../../src/components/auth/auth');
	setTokens(
		fakeKeycloakJwt(Math.floor(Date.now() / 1000) + 300),
		300,
		'r',
		1800
	);
	const tokens = await import(
		'../../../src/components/sessionCookie/getMatrixAccessToken'
	);
	const loginData = await tokens.getMatrixAccessToken();
	tokens.persistMatrixLoginData(loginData);
	return loginData.deviceId;
};

/** Next day: the browser was closed, Keycloak's access and refresh tokens are expired. */
const returnNextDayWithExpiredSession = async () => {
	const { setTokens } = await import('../../../src/components/auth/auth');
	setTokens(
		fakeKeycloakJwt(Math.floor(Date.now() / 1000) - 3600),
		-3600,
		'r',
		-1800
	);
	vi.resetModules(); // reload: module state is gone, Web Storage and cookies stay
	const { handleTokenRefresh } = await import(
		'../../../src/components/auth/auth'
	);
	await handleTokenRefresh(false).catch(() => undefined);
};

describe('B9: devices per sign-in cycle after an expired session', () => {
	beforeAll(async () => {
		const admin = await fetch(`${HS}/_matrix/client/v3/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				type: 'm.login.password',
				identifier: { type: 'm.id.user', user: process.env.B9_ADMIN },
				password: process.env.B9_ADMIN_PASSWORD
			})
		}).then((r) => r.json());
		adminToken = admin.access_token;
		matrixUserId = `@${process.env.B9_USER}:${admin.user_id.split(':')[1]}`;
		// Start from a clean account so the numbers are this run's only.
		const existing = await listDevices();
		if (existing.length) {
			await fetch(
				`${HS}/_synapse/admin/v2/users/${encodeURIComponent(matrixUserId)}/delete_devices`,
				{
					method: 'POST',
					headers: {
						'Authorization': `Bearer ${adminToken}`,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({ devices: existing })
				}
			);
		}
	});

	afterAll(() => localStorage.clear());

	it(`counts server devices over ${CYCLES} expire → reload → sign-in cycles`, async () => {
		const rows: string[] = [];
		const first = await signIn();
		let before = (await listDevices()).length;
		rows.push(`cycle 0: signed in on ${first}, devices=${before}`);

		for (let cycle = 1; cycle <= CYCLES; cycle += 1) {
			await returnNextDayWithExpiredSession();
			await settle();
			const afterTeardown = (await listDevices()).length;
			const deviceId = await signIn();
			const after = (await listDevices()).length;
			rows.push(
				`cycle ${cycle}: after teardown devices=${afterTeardown}, signed in on ${deviceId}, devices=${after}, orphans added=${after - before}`
			);
			before = after;
		}
		const final = await listDevices();
		rows.push(`final: ${final.length} device(s) for one browser profile`);
		const report = `[B9 ${process.env.B9_LABEL ?? 'run'}] ${HS} ${matrixUserId}\n${rows.join('\n')}\n`;
		if (process.env.B9_OUT) appendFileSync(process.env.B9_OUT, report);
		else process.stdout.write(report);
		expect(final.length).toBeGreaterThan(0);
	}, 120_000);
});
