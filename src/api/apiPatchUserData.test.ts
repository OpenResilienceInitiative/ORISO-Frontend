// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiPatchUserData } from './apiPatchUserData';
import { fetchData } from './fetchData';

vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData: vi.fn(() => Promise.resolve())
}));

describe('apiPatchUserData', () => {
	beforeEach(() => vi.mocked(fetchData).mockClear());

	it("leaves the token to fetchData's cookie read by default", async () => {
		await apiPatchUserData({ languageViaSidebar: false });
		const [request] = vi.mocked(fetchData).mock.calls[0];
		expect(request.headersData).toBeUndefined();
		expect(request.bodyData).toBe('{"languageViaSidebar":false}');
	});

	it('sends exactly the given access token, which overrides the cookie', async () => {
		await apiPatchUserData(
			{ languageViaSidebar: true },
			{ accessToken: 'checked.token' }
		);
		const [request] = vi.mocked(fetchData).mock.calls[0];
		expect(request.headersData).toEqual({
			Authorization: 'Bearer checked.token'
		});
	});
});
