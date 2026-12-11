// @vitest-environment oriso-jsdom
import { beforeEach, expect, it, vi } from 'vite-plus/test';
import { fetchData, FETCH_METHODS } from './fetchData';
import { apiKnockOnGroupChat } from './apiGroupChatJoinRequests';

vi.mock('./fetchData', async () => {
	const actual =
		await vi.importActual<typeof import('./fetchData')>('./fetchData');
	return { ...actual, fetchData: vi.fn(() => Promise.resolve({})) };
});

beforeEach(() => vi.clearAllMocks());

/* #1684: knocking needs the invite token (ORISO-UserService#1243); it travels
   in a header so it never lands in a request URL or an access log. */
it('knocks with the invite token in a header, not in the URL', async () => {
	await apiKnockOnGroupChat(19, 'q2/Vx');

	const call = vi.mocked(fetchData).mock.calls[0][0] as {
		url: string;
		method: string;
		headersData?: Record<string, string>;
	};
	expect(call.method).toBe(FETCH_METHODS.POST);
	expect(call.url).toMatch(/\/19\/join-requests$/);
	expect(call.url).not.toContain('q2');
	expect(call.headersData).toEqual({ 'X-Invite-Token': 'q2/Vx' });
});
