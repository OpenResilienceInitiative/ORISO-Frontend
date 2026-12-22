/**
 * #993 — the consultant list was swallowed twice: once here, once in the
 * composer. A 403 therefore looked exactly like "this agency has no other
 * consultants". The throwing variant exists so a caller can tell them apart.
 */
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
		agencyConsultants: '/service/users/consultants',
		chatSeriesBase: '/service/users/chat-series/'
	}
}));

const fetchDataMock = vi.fn();
vi.mock('./fetchData', () => ({
	fetchData: (...args: unknown[]) => fetchDataMock(...args),
	FETCH_METHODS: { GET: 'GET' },
	FETCH_ERRORS: { CATCH_ALL: 'CATCH_ALL', FORBIDDEN: 'FORBIDDEN' }
}));

const importModule = async () => await import('./apiGetAgencyConsultantList');

afterEach(() => {
	fetchDataMock.mockReset();
});

describe('agency consultant list', () => {
	it('asks for the consultants of the given agency', async () => {
		const eligibleSupervisor = {
			consultantId: 'eligible-id',
			firstName: 'Elli',
			lastName: 'Eligible',
			displayName: 'Elli Eligible',
			username: 'elli',
			isSupervisor: true
		};
		fetchDataMock.mockResolvedValue([eligibleSupervisor]);
		const { fetchAgencyConsultantList } = await importModule();

		await expect(fetchAgencyConsultantList('42')).resolves.toEqual([
			eligibleSupervisor
		]);

		expect(fetchDataMock).toHaveBeenCalledWith(
			expect.objectContaining({
				url: '/service/users/consultants?agencyId=42'
			})
		);
	});

	it('lets the caller see a rejected request', async () => {
		fetchDataMock.mockRejectedValue(new Error('403'));
		const { fetchAgencyConsultantList } = await importModule();

		await expect(fetchAgencyConsultantList('42')).rejects.toThrow('403');
	});

	it('asks for a refused request (403) to be told apart from a failure', async () => {
		fetchDataMock.mockResolvedValue([]);
		const { fetchAgencyConsultantList } = await importModule();

		await fetchAgencyConsultantList('42');

		expect(fetchDataMock).toHaveBeenCalledWith(
			expect.objectContaining({
				responseHandling: ['FORBIDDEN', 'CATCH_ALL']
			})
		);
	});

	it('keeps the swallowing variant for callers that only want a list', async () => {
		fetchDataMock.mockRejectedValue(new Error('403'));
		const { apiGetAgencyConsultantList } = await importModule();

		await expect(apiGetAgencyConsultantList('42')).resolves.toEqual([]);
	});

	it('reads a 204 (nobody else in the Träger) as an empty list (#1499)', async () => {
		// fetchData resolves a 204 as `{}`; the co-moderator menu must get [].
		fetchDataMock.mockResolvedValue({});
		const { apiGetTenantConsultantList } = await importModule();

		await expect(apiGetTenantConsultantList()).resolves.toEqual([]);
		expect(fetchDataMock).toHaveBeenCalledWith(
			expect.objectContaining({
				url: '/service/users/chat-series/consultants'
			})
		);
	});

	it('lets a rejected tenant consultant request propagate', async () => {
		fetchDataMock.mockRejectedValue(new Error('CATCH_ALL'));
		const { apiGetTenantConsultantList } = await importModule();

		await expect(apiGetTenantConsultantList()).rejects.toThrow('CATCH_ALL');
	});

	it('rejects an unexpected non-array 200 payload instead of treating it as empty', async () => {
		fetchDataMock.mockResolvedValue({ consultants: [{ id: 1 }] });
		const { apiGetTenantConsultantList } = await importModule();

		await expect(apiGetTenantConsultantList()).rejects.toThrow('CATCH_ALL');
	});
});
