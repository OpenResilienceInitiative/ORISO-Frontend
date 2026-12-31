// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiGetMediaAiPictureConsent } from './apiMediaAiPictureConsent';
import { fetchData } from './fetchData';

vi.mock('./fetchData', async (original) => ({
	...(await original<typeof import('./fetchData')>()),
	fetchData: vi.fn()
}));

const picture = {
	roomId: '!room+1:example.org',
	eventId: '$photo',
	contentUri: 'mxc://example.org/a+b'
};

const lastRequest = () => {
	const request = vi.mocked(fetchData).mock.calls[0][0];
	const [path, query] = request.url.split('?');
	return { ...request, path, query: new URLSearchParams(query) };
};

describe('apiGetMediaAiPictureConsent', () => {
	afterEach(() => vi.clearAllMocks());

	it('asks UserService about one picture', async () => {
		vi.mocked(fetchData).mockResolvedValue({ covered: true });
		await expect(apiGetMediaAiPictureConsent(picture)).resolves.toEqual({
			covered: true
		});

		const request = lastRequest();
		expect(request.method).toBe('GET');
		expect(request.path).toMatch(
			/\/service\/users\/media-ai-consent\/picture$/
		);
		expect(Object.fromEntries(request.query)).toEqual(picture);
		// A chat must not turn into an error page.
		expect(request.responseHandling).toContain('CATCH_ALL');
	});

	it('names the first message of a forwarded picture', async () => {
		vi.mocked(fetchData).mockResolvedValue({ covered: false });
		await apiGetMediaAiPictureConsent({
			...picture,
			originEventId: '$original'
		});
		expect(lastRequest().query.get('originEventId')).toBe('$original');
	});
});
