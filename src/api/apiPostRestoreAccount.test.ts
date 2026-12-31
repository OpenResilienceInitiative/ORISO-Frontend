import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const fetchData = vi.hoisted(() => vi.fn());
vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData
}));
vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
		accountDeletionRestore:
			'https://api.test/service/users/account/deletion/restore'
	}
}));

const { apiPostRestoreAccount } = await import('./apiPostRestoreAccount');
const { FETCH_ERRORS } = await import('./fetchData');

/** POST /users/account/deletion/restore of ORISO-UserService (#3064). */
describe('apiPostRestoreAccount (#3064)', () => {
	beforeEach(() => {
		// With braces: a function returned from beforeEach runs as its clean-up.
		fetchData.mockReset().mockResolvedValue(undefined);
	});

	it('sends user name and password without a login and reports the restore', async () => {
		await expect(apiPostRestoreAccount('anna', 'secret')).resolves.toBe(
			'restored'
		);

		const request = fetchData.mock.calls[0][0];
		expect(request.url).toBe(
			'https://api.test/service/users/account/deletion/restore'
		);
		expect(request.method).toBe('POST');
		expect(request.skipAuth).toBe(true);
		expect(JSON.parse(request.bodyData)).toEqual({
			username: 'anna',
			password: 'secret'
		});
	});

	it('sends the code of the second factor only when there is one', async () => {
		await apiPostRestoreAccount('anna', 'secret', '123456');
		expect(JSON.parse(fetchData.mock.calls[0][0].bodyData)).toEqual({
			username: 'anna',
			password: 'secret',
			otp: '123456'
		});

		await apiPostRestoreAccount('anna', 'secret', '');
		expect(
			JSON.parse(fetchData.mock.calls[1][0].bodyData)
		).not.toHaveProperty('otp');
	});

	it('asks fetchData for the limit without a catch-all that would hide it', async () => {
		await apiPostRestoreAccount('anna', 'secret');

		const { responseHandling } = fetchData.mock.calls[0][0];
		expect(responseHandling).toContain(FETCH_ERRORS.TOO_MANY_REQUESTS);
		expect(responseHandling).not.toContain(FETCH_ERRORS.CATCH_ALL);
	});

	it.each([
		[FETCH_ERRORS.CONFLICT, 'secondFactorRequired'],
		[FETCH_ERRORS.BAD_REQUEST, 'rejected'],
		[FETCH_ERRORS.TOO_MANY_REQUESTS, 'tooManyAttempts'],
		[FETCH_ERRORS.CATCH_ALL, 'unavailable'],
		[FETCH_ERRORS.TIMEOUT, 'unavailable'],
		['api call error', 'unavailable']
	])('turns the failure %s into the outcome %s', async (message, outcome) => {
		fetchData.mockRejectedValue(new Error(message));

		await expect(apiPostRestoreAccount('anna', 'secret')).resolves.toBe(
			outcome
		);
	});
});
