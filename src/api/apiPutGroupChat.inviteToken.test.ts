// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

import { apiPutGroupChat, GROUP_CHAT_API } from './apiPutGroupChat';
import { requestCollector } from '../utils/requestCollector';
import { FETCH_ERRORS } from './fetchData';

// jsdom's Request rejects its own AbortSignal; this one only records the url.
class TestRequest {
	url: string;
	headers: Headers;

	constructor(url: string, init: { headers?: HeadersInit } = {}) {
		this.url = url;
		this.headers = new Headers(init.headers);
	}
}

const fetchMock = vi.fn();

beforeEach(() => {
	vi.stubGlobal('Request', TestRequest);
	vi.stubGlobal('fetch', fetchMock);
	fetchMock.mockResolvedValue({
		status: 200,
		json: () => Promise.resolve({})
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

/**
 * #1499 / UserService#1248: joining a self-help group needs the group's secret
 * invite token. #1684: it travels in the `X-Invite-Token` header, never in the
 * request URL, which ends up in access logs; the in-app request log
 * (DevToolbar) never shows it either.
 */
describe('apiPutGroupChat with an invite token', () => {
	it('sends the token in a header and keeps it out of the URL', async () => {
		await apiPutGroupChat(15, GROUP_CHAT_API.ASSIGN, {
			inviteToken: 's3cret-token'
		});

		const sent = fetchMock.mock.calls[0][0] as TestRequest;
		expect(sent.url).toMatch(/\/15\/assign$/);
		expect(sent.url).not.toContain('s3cret-token');
		expect(sent.headers.get('X-Invite-Token')).toBe('s3cret-token');

		const logged = requestCollector
			.get()
			.map((request) => request.url)
			.filter((url) => url.includes('/15/assign'));
		expect(logged.length).toBeGreaterThan(0);
		logged.forEach((url) => expect(url).not.toContain('s3cret-token'));
	});

	it('sends no invite header without a token', async () => {
		await apiPutGroupChat(16, GROUP_CHAT_API.ASSIGN);

		const sent = fetchMock.mock.calls[0][0] as TestRequest;
		expect(sent.url).toMatch(/\/16\/assign$/);
		expect(sent.headers.has('X-Invite-Token')).toBe(false);
	});
});

/** #1923: the server refuses a banned member's join with 403 and a reason. */
describe('apiPutGroupChat join refused for a banned member', () => {
	const refuse = (reason: string | null) =>
		fetchMock.mockResolvedValueOnce({
			status: 403,
			headers: new Headers(reason ? { 'X-Reason': reason } : {})
		});

	it('rejects with USER_BANNED_FROM_CHAT', async () => {
		refuse('USER_BANNED_FROM_CHAT');

		await expect(apiPutGroupChat(31, GROUP_CHAT_API.JOIN)).rejects.toThrow(
			'USER_BANNED_FROM_CHAT'
		);
	});

	it('keeps the general error for a 403 with a reason it does not know', async () => {
		refuse('SOMETHING_ELSE');

		await expect(apiPutGroupChat(31, GROUP_CHAT_API.JOIN)).rejects.toThrow(
			FETCH_ERRORS.CATCH_ALL
		);
	});

	/* Dev, 4 Dec 2026: these two refusals are no "error, try again". */
	it('rejects with GROUP_ADMISSION_REQUIRED when the waiting-room admission is missing or has run out', async () => {
		refuse('GROUP_ADMISSION_REQUIRED');

		await expect(apiPutGroupChat(31, GROUP_CHAT_API.JOIN)).rejects.toThrow(
			FETCH_ERRORS.GROUP_ADMISSION_REQUIRED
		);
	});

	it('rejects with FORBIDDEN_WITHOUT_REASON when the server gives no reason: no access to the circle', async () => {
		refuse(null);

		await expect(apiPutGroupChat(31, GROUP_CHAT_API.JOIN)).rejects.toThrow(
			FETCH_ERRORS.FORBIDDEN_WITHOUT_REASON
		);
	});

	it('keeps the general error for a start that is refused without a reason', async () => {
		refuse(null);

		await expect(apiPutGroupChat(31, GROUP_CHAT_API.START)).rejects.toThrow(
			FETCH_ERRORS.CATCH_ALL
		);
	});
});
