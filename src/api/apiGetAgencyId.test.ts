// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { FETCH_ERRORS } from './fetchData';

const fetchData = vi.hoisted(() => vi.fn());
vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData
}));

// eslint-disable-next-line import/first
import { apiGetAgencyById } from './apiGetAgencyId';

describe('apiGetAgencyById (#2588)', () => {
	beforeEach(() => fetchData.mockReset());

	it('answers null for a centre that is gone, also when asked to reject on failure', async () => {
		fetchData.mockRejectedValueOnce(new Error(FETCH_ERRORS.NO_MATCH));
		await expect(apiGetAgencyById(1, false, true)).resolves.toBeNull();
		fetchData.mockRejectedValueOnce(new Error(FETCH_ERRORS.EMPTY));
		await expect(apiGetAgencyById(1, false, true)).resolves.toBeNull();
	});

	it('rejects a failed lookup only when asked to', async () => {
		fetchData.mockRejectedValueOnce(new Error(FETCH_ERRORS.CATCH_ALL));
		await expect(apiGetAgencyById(1, false, true)).rejects.toThrow(
			FETCH_ERRORS.CATCH_ALL
		);
		fetchData.mockRejectedValueOnce(new Error(FETCH_ERRORS.CATCH_ALL));
		await expect(apiGetAgencyById(1)).resolves.toBeNull();
	});
});
