// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	RejectedGuestPasswordError,
	isTakenGuestName,
	redeemInviteLink
} from './apiRedeemInviteLink';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const okSession = () =>
	new Response(
		JSON.stringify({ sessionId: 42, accessToken: 'a', userName: 'enc.x' }),
		{ status: 200 }
	);

/* ORISO-Frontend#2346: the rolled User-ID is the login of the new guest. */
describe('redeemInviteLink', () => {
	it('sends the rolled User-ID so the server creates exactly that login', async () => {
		const fetchMock = vi.fn().mockResolvedValue(okSession());
		vi.stubGlobal('fetch', fetchMock);

		await redeemInviteLink('synthetic-invite', 'katze_sam_4821');

		const init = fetchMock.mock.calls[0][1] as RequestInit;
		expect(JSON.parse(init.body as string)).toEqual({
			username: 'katze_sam_4821'
		});
	});

	/* #2988: one identity — the guest's password travels with the User-ID,
	   so they can sign in again after the 15-minute sign-out. */
	it('sends the password with the User-ID', async () => {
		const fetchMock = vi.fn().mockResolvedValue(okSession());
		vi.stubGlobal('fetch', fetchMock);

		await redeemInviteLink(
			'synthetic-invite',
			'katze_sam_4821',
			'Gerollt-Passwort-42'
		);

		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(JSON.parse(init.body as string)).toEqual({
			username: 'katze_sam_4821',
			password: 'Gerollt-Passwort-42'
		});
		expect(url).not.toContain('Gerollt-Passwort-42');
	});

	it('reports a refused password only for the password reason of the server (#2988 review)', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(new Response('expired', { status: 400 }))
		);
		const other = await redeemInviteLink(
			'synthetic-invite',
			'katze_sam_4821',
			'Gerollt-Passwort-42!x'
		).catch((error: unknown) => error);
		expect(other).not.toBeInstanceOf(RejectedGuestPasswordError);
	});

	it('hands a refused password (400) back as the response, so the door can say why', async () => {
		const refused = new Response('', {
			status: 400,
			headers: { 'X-Reason': 'PASSWORD_NOT_VALID' }
		});
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(refused));

		const failure = await redeemInviteLink(
			'synthetic-invite',
			'katze_sam_4821',
			'kurz'
		).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(RejectedGuestPasswordError);
		expect(failure).not.toBe(refused);
	});

	it('sends no body when the caller has no rolled User-ID', async () => {
		const fetchMock = vi.fn().mockResolvedValue(okSession());
		vi.stubGlobal('fetch', fetchMock);

		await redeemInviteLink('synthetic-invite');

		expect(
			(fetchMock.mock.calls[0][1] as RequestInit).body
		).toBeUndefined();
	});

	it('hands a taken name back as the response, so the room can roll again', async () => {
		const taken = new Response('', { status: 409 });
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(taken));

		const failure = await redeemInviteLink(
			'synthetic-invite',
			'katze_sam_4821'
		).catch((error: unknown) => error);

		expect(failure).toBe(taken);
		expect(isTakenGuestName(failure)).toBe(true);
		expect(isTakenGuestName(new Response('', { status: 400 }))).toBe(false);
		expect(isTakenGuestName(new Error('x'))).toBe(false);
	});
});
