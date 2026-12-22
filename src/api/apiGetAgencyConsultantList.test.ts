// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { fetchAgencyConsultantList } from './apiGetAgencyConsultantList';
import { FETCH_ERRORS, fetchData } from './fetchData';

vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData: vi.fn(async () => [])
}));

afterEach(() => vi.clearAllMocks());

describe('fetchAgencyConsultantList (#993)', () => {
	it('asks for a refused request (403) to be told apart from a failure', async () => {
		await fetchAgencyConsultantList('7');

		expect(vi.mocked(fetchData).mock.calls[0][0].responseHandling).toEqual([
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CATCH_ALL
		]);
	});
});
