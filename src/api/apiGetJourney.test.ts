// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiGetRegistrationJourney } from './apiGetJourney';
import { fetchData } from './fetchData';

vi.mock('./fetchData', () => ({
	fetchData: vi.fn(),
	FETCH_ERRORS: {},
	FETCH_METHODS: { GET: 'GET' }
}));

describe('apiGetRegistrationJourney', () => {
	beforeEach(() => vi.clearAllMocks());

	it('keeps the registration entry when no journey is stored', async () => {
		vi.mocked(fetchData).mockResolvedValue({
			journeyId: null,
			journey: null,
			entry: { topicSelection: 'multiple' }
		});
		expect(await apiGetRegistrationJourney()).toEqual({
			journeyId: null,
			journey: null,
			link: null,
			entry: { topicSelection: 'multiple' }
		});
	});

	it('answers no journey and no entry when the request fails', async () => {
		vi.mocked(fetchData).mockRejectedValue(new Error('offline'));
		expect(await apiGetRegistrationJourney(3)).toEqual({
			journeyId: null,
			journey: null,
			link: null
		});
	});
});
