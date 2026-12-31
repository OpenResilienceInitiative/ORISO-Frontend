// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiGetMediaAiSenderConsents } from './apiMediaAiSenderConsents';
import { fetchData } from './fetchData';

vi.mock('./fetchData', async (original) => ({
	...(await original<typeof import('./fetchData')>()),
	fetchData: vi.fn()
}));

describe('apiGetMediaAiSenderConsents', () => {
	afterEach(() => vi.clearAllMocks());

	it('asks UserService for the active consents of the room', async () => {
		const consents = [
			{
				matrixUserId: '@ada:example.org',
				consentedAt: '2026-12-30T10:00:00Z'
			}
		];
		vi.mocked(fetchData).mockResolvedValue(consents);

		await expect(
			apiGetMediaAiSenderConsents('!room+1:example.org')
		).resolves.toEqual(consents);

		const request = vi.mocked(fetchData).mock.calls[0][0];
		expect(request.method).toBe('GET');
		expect(request.url).toMatch(
			/\/service\/users\/media-ai-consent\/room\?roomId=!room%2B1%3Aexample\.org$/
		);
	});

	it('leaves every refusal to the caller: a chat must not turn into an error page', async () => {
		vi.mocked(fetchData).mockResolvedValue([]);
		await apiGetMediaAiSenderConsents('!room:example.org');
		expect(
			vi.mocked(fetchData).mock.calls[0][0].responseHandling
		).toContain('CATCH_ALL');
	});
});
