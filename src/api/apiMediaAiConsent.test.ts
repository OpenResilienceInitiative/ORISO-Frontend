// @vitest-environment oriso-jsdom
/**
 * #2976: the consent to the AI image check, stored per person and room by
 * UserService. The client goes through fetchData, so auth and CSRF headers
 * are the same as for every other UserService call.
 */
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	apiGetMediaAiConsent,
	apiGiveMediaAiConsent,
	apiRevokeMediaAiConsent
} from './apiMediaAiConsent';

vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
		mediaAiConsent:
			'https://api.example.test/service/users/media-ai-consent'
	}
}));

// jsdom AbortSignal cannot be passed to Node's Request: record the request
// at that boundary instead.
class TestRequest {
	constructor(
		public url: string,
		public init: RequestInit = {}
	) {}
}

const ROOM = '!abc:oriso.example';
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

afterEach(() => vi.unstubAllGlobals());

const stub = (answer: () => Response) => {
	const fetch = vi.fn().mockImplementation(async () => answer());
	vi.stubGlobal('Request', TestRequest);
	vi.stubGlobal('fetch', fetch);
	return fetch;
};

describe('media AI consent API (#2976)', () => {
	it('reads the consent of this person for one room', async () => {
		const fetch = stub(() =>
			json({
				roomId: ROOM,
				consented: true,
				consentedAt: '2026-12-20T10:00:00Z',
				revokedAt: null
			})
		);

		await expect(apiGetMediaAiConsent(ROOM)).resolves.toEqual({
			roomId: ROOM,
			consented: true,
			consentedAt: '2026-12-20T10:00:00Z',
			revokedAt: null
		});
		const [request] = fetch.mock.calls[0];
		expect(request.url).toBe(
			'https://api.example.test/service/users/media-ai-consent?roomId=!abc%3Aoriso.example'
		);
		expect(request.init.method).toBe('GET');
		// The usual UserService headers (CSRF) come from fetchData.
		expect(request.init.headers['X-CSRF-TOKEN']).toBeTruthy();
	});

	it.each([
		['reading', apiGetMediaAiConsent],
		['giving', apiGiveMediaAiConsent],
		['withdrawing', apiRevokeMediaAiConsent]
	])('stays in the chat when %s fails', async (_, call) => {
		stub(() => new Response(null, { status: 500 }));

		// Any other error here comes from the way to the error page.
		await expect(call(ROOM)).rejects.toThrow('CATCH_ALL');
	});

	it('reads anything that is not an explicit yes as no consent', async () => {
		stub(() => json({ roomId: ROOM, consented: 'yes' }));

		await expect(apiGetMediaAiConsent(ROOM)).resolves.toMatchObject({
			consented: false,
			consentedAt: null,
			revokedAt: null
		});
	});

	it('gives the consent with the room in the body', async () => {
		const fetch = stub(() =>
			json({
				roomId: ROOM,
				consented: true,
				consentedAt: '2026-12-21T09:00:00Z',
				revokedAt: null
			})
		);

		await expect(apiGiveMediaAiConsent(ROOM)).resolves.toMatchObject({
			consented: true,
			consentedAt: '2026-12-21T09:00:00Z'
		});
		const [request] = fetch.mock.calls[0];
		expect(request.url).toBe(
			'https://api.example.test/service/users/media-ai-consent'
		);
		expect(request.init.method).toBe('PUT');
		expect(request.init.body).toBe(JSON.stringify({ roomId: ROOM }));
	});

	it('counts an empty success of the PUT as given', async () => {
		stub(() => new Response(null, { status: 204 }));

		await expect(apiGiveMediaAiConsent(ROOM)).resolves.toMatchObject({
			roomId: ROOM,
			consented: true
		});
	});

	it('revokes the consent for the room', async () => {
		const fetch = stub(() => new Response(null, { status: 204 }));

		await expect(apiRevokeMediaAiConsent(ROOM)).resolves.toMatchObject({
			roomId: ROOM,
			consented: false
		});
		const [request] = fetch.mock.calls[0];
		expect(request.url).toBe(
			'https://api.example.test/service/users/media-ai-consent?roomId=!abc%3Aoriso.example'
		);
		expect(request.init.method).toBe('DELETE');
	});

	it('rejects a failed save instead of pretending it was stored', async () => {
		stub(() => new Response(null, { status: 500 }));

		await expect(apiGiveMediaAiConsent(ROOM)).rejects.toBeTruthy();
	});
});
