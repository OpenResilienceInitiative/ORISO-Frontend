// @vitest-environment oriso-jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';
import {
	apiGetAppointmentDelegation,
	apiPutAppointmentDelegation
} from './apiAppointmentDelegation';

const { fetchDataMock } = vi.hoisted(() => ({ fetchDataMock: vi.fn() }));
vi.mock('./fetchData', () => ({
	fetchData: (args: unknown) => fetchDataMock(args),
	FETCH_METHODS: { GET: 'GET', PUT: 'PUT' },
	FETCH_ERRORS: { CATCH_ALL: 'CATCH_ALL' }
}));

afterEach(() => vi.clearAllMocks());

it('reads the rules per centre from the wire shape', async () => {
	fetchDataMock.mockResolvedValue({
		rules: [
			{
				agencyId: 7,
				mode: 'SELECTED',
				excludedConsultantIds: [],
				selectedConsultantIds: ['c-herb']
			}
		]
	});
	await expect(apiGetAppointmentDelegation()).resolves.toEqual({
		'7': { mode: 'selected', excludedIds: [], selectedIds: ['c-herb'] }
	});
	expect(fetchDataMock.mock.calls[0][0]).toMatchObject({
		method: 'GET',
		url: expect.stringMatching(
			/\/service\/users\/consultants\/appointment-delegation$/
		)
	});
});

it('treats 204 (nothing stored yet) as the default for every centre', async () => {
	fetchDataMock.mockResolvedValue({});
	await expect(apiGetAppointmentDelegation()).resolves.toEqual({});
});

it('rejects an unexpected shape instead of pretending nothing is stored', async () => {
	fetchDataMock.mockResolvedValue({ rules: 'nope' });
	await expect(apiGetAppointmentDelegation()).rejects.toThrow();
});

it('writes the whole value with PUT', async () => {
	fetchDataMock.mockResolvedValue({});
	await apiPutAppointmentDelegation({
		'7': { mode: 'agency', excludedIds: ['c-bart'], selectedIds: [] }
	});
	const call = fetchDataMock.mock.calls[0][0];
	expect(call.method).toBe('PUT');
	expect(JSON.parse(call.bodyData)).toEqual({
		rules: [
			{
				agencyId: 7,
				mode: 'AGENCY',
				excludedConsultantIds: ['c-bart'],
				selectedConsultantIds: []
			}
		]
	});
});
