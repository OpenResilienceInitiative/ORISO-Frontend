// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	apiDeleteTwoFactorAuth,
	apiPostTwoFactorAuthEmailWithCode,
	apiPutTwoFactorAuthApp
} from './apiTwoFactorAuth';
import { FETCH_ERRORS } from './fetchData';

vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
		twoFactorAuth: 'https://dev.example.org/service/users/2fa',
		twoFactorAuthApp: 'https://dev.example.org/service/users/2fa/app',
		twoFactorAuthEmail: 'https://dev.example.org/service/users/2fa/email'
	}
}));

/** jsdom has no Request; Node's rejects a jsdom AbortSignal. */
const answer = (status: number, headers: Record<string, string> = {}) => {
	vi.stubGlobal(
		'Request',
		class {
			constructor(
				public url: string,
				public init?: RequestInit
			) {}
		}
	);
	const fetchMock = vi.fn().mockResolvedValue({
		status,
		headers: new Headers(headers)
	});
	vi.stubGlobal('fetch', fetchMock);
	return () => fetchMock.mock.calls[0][0];
};

describe('two-factor removal needs the current factor (ORISO-Admin#940)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('sends password and code in the DELETE body', async () => {
		const request = answer(200);

		await expect(
			apiDeleteTwoFactorAuth({ password: 'placeholder', otp: '123456' })
		).resolves.toBe('removed');

		expect(request().url).toBe('https://dev.example.org/service/users/2fa');
		expect(request().init.method).toBe('DELETE');
		expect(JSON.parse(request().init.body)).toEqual({
			password: 'placeholder',
			otp: '123456'
		});
	});

	it('reports a sent e-mail code on 202 instead of failing', async () => {
		answer(202);

		await expect(
			apiDeleteTwoFactorAuth({ password: 'placeholder', otp: '' })
		).resolves.toBe('codeSent');
	});

	it.each([
		[400, FETCH_ERRORS.BAD_REQUEST],
		[429, FETCH_ERRORS.TOO_MANY_REQUESTS]
	])('rejects HTTP %i as %s', async (status, message) => {
		answer(status);

		await expect(
			apiDeleteTwoFactorAuth({ password: 'placeholder', otp: '000000' })
		).rejects.toThrow(message);
	});
});

describe('two-factor setup calls', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('validates the e-mail code in the body, not in the URL', async () => {
		const request = answer(204);

		await apiPostTwoFactorAuthEmailWithCode('123456');

		expect(request().url).toBe(
			'https://dev.example.org/service/users/2fa/email/validate'
		);
		expect(request().init.method).toBe('POST');
		expect(JSON.parse(request().init.body)).toEqual({ tan: '123456' });
	});

	it('tells an active factor apart from a role without 2FA on 409', async () => {
		answer(409, { 'X-Reason': 'SECOND_FACTOR_ALREADY_ACTIVE' });
		await expect(
			apiPutTwoFactorAuthApp({ secret: 's', otp: '123456' })
		).rejects.toThrow('SECOND_FACTOR_ALREADY_ACTIVE');

		answer(409);
		await expect(
			apiPutTwoFactorAuthApp({ secret: 's', otp: '123456' })
		).rejects.toThrow(FETCH_ERRORS.CONFLICT);
	});
});
