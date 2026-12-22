// @vitest-environment oriso-jsdom
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	isBotCheckFailure,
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

/* ORISO-Helm#99: invisible proof of work before a live chat opens. */
describe('redeemInviteLink with the bot check on', () => {
	const SALT = '00112233445566778899aabb?expires=1798020000&';
	const refused = () =>
		new Response('', {
			status: 400,
			headers: { 'X-Reason': 'BOT_CHECK_FAILED' }
		});
	const challenge = (number: number) =>
		new Response(
			JSON.stringify({
				algorithm: 'SHA-256',
				challenge: createHash('sha256')
					.update(`${SALT}${number}`)
					.digest('hex'),
				maxnumber: 50,
				salt: SALT,
				signature: 'signed'
			}),
			{ status: 200 }
		);
	const sentNumber = (init: RequestInit) =>
		JSON.parse(atob(JSON.parse(init.body as string).altcha)).number;

	const stubServer = (redeems: Response[], challenges: Response[]) => {
		const redeemCalls: RequestInit[] = [];
		const challengeUrls: string[] = [];
		vi.stubGlobal('Worker', undefined);
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string, init: RequestInit) => {
				if (url.endsWith('/redeem')) {
					redeemCalls.push(init);
					return redeems.shift();
				}
				challengeUrls.push(url);
				return challenges.shift();
			})
		);
		return { redeemCalls, challengeUrls };
	};

	it('solves the challenge when the server asks for it', async () => {
		const server = stubServer([refused(), okSession()], [challenge(23)]);

		const session = await redeemInviteLink('live', 'katze_sam_4821');

		expect(session).toMatchObject({ sessionId: 42 });
		expect(server.challengeUrls).toEqual([
			expect.stringMatching(/\/service\/users\/altcha\/challenge$/)
		]);
		const body = JSON.parse(server.redeemCalls[1].body as string);
		expect(body.username).toBe('katze_sam_4821');
		expect(sentNumber(server.redeemCalls[1])).toBe(23);
	});

	it('does no work while the server asks for none', async () => {
		const server = stubServer([okSession()], []);

		await redeemInviteLink('live', 'katze_sam_4821');

		expect(server.challengeUrls).toEqual([]);
	});

	it('takes a fresh challenge once when the first one ran out', async () => {
		const server = stubServer(
			[refused(), refused(), okSession()],
			[challenge(5), challenge(9)]
		);

		await redeemInviteLink('live', 'katze_sam_4821');

		expect(server.redeemCalls.slice(1).map(sentNumber)).toEqual([5, 9]);
	});

	it('hands the refusal back when it cannot be solved, so the page offers a retry', async () => {
		stubServer(
			[refused(), refused(), refused()],
			[challenge(5), challenge(9)]
		);
		const stillRefused = await redeemInviteLink('live', 'x').catch(
			(error: unknown) => error
		);
		expect(isBotCheckFailure(stillRefused)).toBe(true);

		stubServer([refused()], [new Response('', { status: 503 })]);
		const noChallenge = await redeemInviteLink('live', 'x').catch(
			(error: unknown) => error
		);
		expect(isBotCheckFailure(noChallenge)).toBe(true);
	});

	it('leaves every other refusal alone', () => {
		expect(isBotCheckFailure(new Response('', { status: 400 }))).toBe(
			false
		);
		expect(isBotCheckFailure(new Error('x'))).toBe(false);
	});
});
