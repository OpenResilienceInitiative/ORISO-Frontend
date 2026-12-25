// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	accountExistsAfterTimeout,
	apiPostRegistration,
	autoLoginWithDeadline,
	AUTO_LOGIN_TIMEOUT_ERROR,
	AUTO_LOGIN_TIMEOUT_MS,
	REGISTRATION_TIMEOUT_MS
} from './apiPostRegistration';
import { autoLogin } from '../components/registration/autoLogin';
import { accountPolicyTenant } from '../test/fixtures/askerAccountPolicyFixtures';
import { fetchData } from './fetchData';
import { apiGetAltchaChallenge } from './apiGetAltchaChallenge';
import { apiGetIsUsernameAvailable } from './apiGetIsUsernameAvailable';
import { hasSentEnquirySinceSignIn } from '../services/twoFactorRecommendationState';

vi.mock('./fetchData', () => ({
	FETCH_ERRORS: {
		CATCH_ALL_WITH_RESPONSE: 'catch-all-with-response',
		TIMEOUT: 'TIMEOUT'
	},
	FETCH_METHODS: { POST: 'POST' },
	fetchData: vi.fn(() => Promise.resolve())
}));

vi.mock('./apiGetIsUsernameAvailable', () => ({
	apiGetIsUsernameAvailable: vi.fn()
}));

vi.mock('./apiGetAltchaChallenge', () => ({
	apiGetAltchaChallenge: vi.fn(() => Promise.resolve({ challenge: 'c' }))
}));

vi.mock('../utils/altcha/solveAltchaChallenge', () => ({
	solveAltchaChallenge: vi.fn(() => Promise.resolve('solved'))
}));

vi.mock('../components/registration/autoLogin', () => ({
	autoLogin: vi.fn(() => Promise.resolve())
}));

vi.mock('../components/sessionCookie/accessSessionCookie', () => ({
	removeAllCookies: vi.fn()
}));

vi.mock('../globalState', () => ({
	COOKIE_KEY: 'sessionCookie'
}));

describe('apiPostRegistration', () => {
	it('url-encodes the backend password while keeping the raw password for auto-login', async () => {
		const password = '%hNHFAQ?N9%+H+n8';

		await apiPostRegistration(
			'/service/users/askers/new',
			{
				username: 'tender_frog_784',
				password,
				agencyId: '3',
				postcode: '12043',
				termsAccepted: 'true',
				consultingType: '0'
			},
			false,
			{} as any
		);

		expect(fetchData).toHaveBeenCalledWith(
			expect.objectContaining({
				method: 'POST',
				bodyData: expect.any(String)
			})
		);

		const body = JSON.parse(
			vi.mocked(fetchData).mock.calls[0][0].bodyData as string
		);
		expect(body.password).toBe(encodeURIComponent(password));
		expect(autoLogin).toHaveBeenCalledWith(
			expect.objectContaining({
				username: 'tender_frog_784',
				password
			})
		);
	});

	it('sends the ref of a registration add-on only when it is well formed', async () => {
		const post = async (registrationRef: unknown) => {
			vi.mocked(fetchData).mockClear();
			await apiPostRegistration(
				'/service/users/askers/new',
				{
					username: 'tender_frog_784',
					password: 'TestPass123!',
					agencyId: '3',
					postcode: '12043',
					registrationRef
				},
				false,
				{} as any
			);
			return JSON.parse(
				vi.mocked(fetchData).mock.calls[0][0].bodyData as string
			);
		};

		expect((await post('answers_42-a')).registrationRef).toBe(
			'answers_42-a'
		);
		expect(await post('x'.repeat(65))).not.toHaveProperty(
			'registrationRef'
		);
		expect(await post('<script>')).not.toHaveProperty('registrationRef');
		expect(await post(undefined)).not.toHaveProperty('registrationRef');
	});

	it('normalizes regional preferredLanguage values before posting', async () => {
		await apiPostRegistration(
			'/service/users/askers/new',
			{
				username: 'tender_frog_784',
				password: 'TestPass123!',
				agencyId: '3',
				postcode: '12043',
				termsAccepted: 'true',
				consultingType: '0',
				preferredLanguage: 'en-IN'
			},
			false,
			{} as any
		);

		const body = JSON.parse(
			vi.mocked(fetchData).mock.calls.at(-1)?.[0].bodyData as string
		);
		expect(body.preferredLanguage).toBe('en');
	});

	it('waits longer than the 30 s default, because a large centre makes sign-up slow', async () => {
		await apiPostRegistration(
			'/service/users/askers/new',
			{ username: 'tender_frog_784', password: 'TestPass123!' },
			false,
			{} as any
		);

		expect(vi.mocked(fetchData).mock.calls.at(-1)?.[0].timeout).toBe(
			REGISTRATION_TIMEOUT_MS
		);
		expect(REGISTRATION_TIMEOUT_MS).toBeGreaterThan(30_000);
	});
});

describe('apiPostRegistration auto-login deadline', () => {
	it('does not continue into the app after the owner changed', async () => {
		vi.mocked(autoLogin).mockResolvedValueOnce(false);
		await expect(
			autoLoginWithDeadline({
				username: 'fixture',
				password: 'synthetic'
			})
		).rejects.toThrow('Sign-in cancelled');
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('invalidates an unfinished sign-in before it can store a late credential', async () => {
		vi.useFakeTimers();
		vi.mocked(autoLogin).mockReturnValueOnce(new Promise(() => undefined));
		const result = autoLoginWithDeadline({
			username: 'fixture',
			password: 'synthetic'
		});
		const isCurrent = vi
			.mocked(autoLogin)
			.mock.calls.at(-1)?.[0].isCurrentAttempt;
		expect(isCurrent?.()).toBe(true);
		const rejected = expect(result).rejects.toThrow(
			AUTO_LOGIN_TIMEOUT_ERROR
		);
		await vi.advanceTimersByTimeAsync(AUTO_LOGIN_TIMEOUT_MS);
		await rejected;
		expect(isCurrent?.()).toBe(false);
	});

	it('rejects after the deadline when the automatic login never settles, with the account already reported', async () => {
		vi.useFakeTimers();
		vi.mocked(autoLogin).mockReturnValueOnce(new Promise(() => undefined));
		const onAccountCreated = vi.fn();

		const result = apiPostRegistration(
			'/service/users/askers/new',
			{ username: 'tender_frog_784', password: 'TestPass123!' },
			false,
			{} as any,
			onAccountCreated
		);
		const settled = expect(result).rejects.toThrow(
			AUTO_LOGIN_TIMEOUT_ERROR
		);

		await vi.advanceTimersByTimeAsync(AUTO_LOGIN_TIMEOUT_MS);

		await settled;
		expect(onAccountCreated).toHaveBeenCalledTimes(1);
	});

	it('passes a login that finishes in time straight through', async () => {
		vi.useFakeTimers();
		vi.mocked(autoLogin).mockResolvedValueOnce('logged-in');

		const result = apiPostRegistration(
			'/service/users/askers/new',
			{ username: 'tender_frog_784', password: 'TestPass123!' },
			false,
			{} as any
		);

		await expect(result).resolves.toBe('logged-in');
		expect(vi.getTimerCount()).toBe(0);
	});

	it('marks the sign-in of a new account, so the 2FA recommendation waits for a later visit (ADR-047)', async () => {
		localStorage.clear();
		vi.mocked(autoLogin).mockResolvedValueOnce(undefined);

		await apiPostRegistration(
			'/service/users/askers/new',
			{ username: 'tender_frog_784', password: 'TestPass123!' },
			false,
			{} as any
		);

		expect(hasSentEnquirySinceSignIn('asker-a')).toBe(true);
	});
});

describe('accountExistsAfterTimeout', () => {
	const timeout = new Error('TIMEOUT');

	it('reports the account when the timed-out sign-up already took the User-ID', async () => {
		vi.mocked(apiGetIsUsernameAvailable).mockResolvedValueOnce(false);

		await expect(
			accountExistsAfterTimeout(timeout, 'tender_frog_784')
		).resolves.toBe(true);
		expect(apiGetIsUsernameAvailable).toHaveBeenCalledWith(
			'tender_frog_784'
		);
	});

	it('keeps the form when the User-ID is still free', async () => {
		vi.mocked(apiGetIsUsernameAvailable).mockResolvedValueOnce(true);

		await expect(
			accountExistsAfterTimeout(timeout, 'tender_frog_784')
		).resolves.toBe(false);
	});

	it('keeps the form when the check itself fails', async () => {
		vi.mocked(apiGetIsUsernameAvailable).mockRejectedValueOnce(
			new Error('down')
		);

		await expect(
			accountExistsAfterTimeout(timeout, 'tender_frog_784')
		).resolves.toBe(false);
	});

	it('also checks when the gateway gave up first with a 504', async () => {
		vi.mocked(apiGetIsUsernameAvailable).mockResolvedValueOnce(false);

		await expect(
			accountExistsAfterTimeout(
				new Response(null, { status: 504 }),
				'tender_frog_784'
			)
		).resolves.toBe(true);
	});

	it('does not check for any other failure', async () => {
		vi.mocked(apiGetIsUsernameAvailable).mockClear();

		await expect(
			accountExistsAfterTimeout(new Error('BAD_REQUEST'), 'x')
		).resolves.toBe(false);
		await expect(
			accountExistsAfterTimeout(new Response(null, { status: 500 }), 'x')
		).resolves.toBe(false);
		await expect(accountExistsAfterTimeout(timeout, '')).resolves.toBe(
			false
		);
		expect(apiGetIsUsernameAvailable).not.toHaveBeenCalled();
	});
});

describe('optional signup alias payload', () => {
	it.each([undefined, '', '   ', '  Chosen alias  '])(
		'keeps the credential and sends only a trimmed nonempty alias (%s)',
		async (displayName) => {
			vi.mocked(fetchData).mockClear();
			await apiPostRegistration(
				'/service/users/askers/new',
				{ username: 'login_id', password: 'Password9!', displayName },
				false,
				accountPolicyTenant()
			);
			expect(fetchData).toHaveBeenCalledWith(
				expect.objectContaining({ bodyData: expect.any(String) })
			);
			const bodyData = vi.mocked(fetchData).mock.calls[0][0].bodyData;
			if (typeof bodyData !== 'string')
				throw new Error('Expected JSON request');
			const body: Record<string, unknown> = JSON.parse(bodyData);
			expect(body.username).toBe('login_id');
			if (displayName?.trim())
				expect(body.displayName).toBe('Chosen alias');
			else expect(body).not.toHaveProperty('displayName');
		}
	);
	it('never submits an unsupported member alias when joining a self-help group', async () => {
		vi.mocked(fetchData).mockClear();
		await apiPostRegistration(
			'/service/users/askers/new',
			{
				username: 'login_id',
				password: 'Password9!',
				displayName: 'Stale alias',
				groupChatId: 42
			},
			false,
			accountPolicyTenant()
		);
		const bodyData = vi.mocked(fetchData).mock.calls[0][0].bodyData;
		if (typeof bodyData !== 'string')
			throw new Error('Expected JSON request');
		expect(JSON.parse(bodyData)).not.toHaveProperty('displayName');
	});
});

it('omits an unsupported signup alias for the no-session direct-link registration', async () => {
	vi.mocked(fetchData).mockClear();
	await apiPostRegistration(
		'/service/users/askers/new',
		{
			username: 'login_id',
			password: 'Password9!',
			displayName: 'Stale signup alias',
			directLinkToken: 'direct-token'
		},
		false,
		accountPolicyTenant()
	);
	const bodyData = vi.mocked(fetchData).mock.calls[0][0].bodyData;
	if (typeof bodyData !== 'string') throw new Error('Expected JSON request');
	expect(JSON.parse(bodyData)).toMatchObject({
		username: 'login_id',
		directLinkToken: 'direct-token'
	});
	expect(JSON.parse(bodyData)).not.toHaveProperty('displayName');
});

/* ORISO-Helm#99: invisible proof of work before an account is created. */
describe('apiPostRegistration with the bot check on', () => {
	const refused = () =>
		new Response('', {
			status: 400,
			headers: { 'X-Reason': 'BOT_CHECK_FAILED' }
		});
	const register = (onAccountCreated?: () => void) => {
		vi.mocked(fetchData).mockClear();
		vi.mocked(apiGetAltchaChallenge).mockClear();
		vi.mocked(autoLogin).mockClear();
		return apiPostRegistration(
			'/service/users/askers/new',
			{ username: 'tender_frog_784', password: 'TestPass123!' },
			false,
			accountPolicyTenant,
			onAccountCreated
		);
	};
	const sentBodies = () =>
		vi
			.mocked(fetchData)
			.mock.calls.map(([request]) =>
				JSON.parse(request.bodyData as string)
			);

	afterEach(() => {
		vi.mocked(fetchData).mockReset();
		vi.mocked(fetchData).mockResolvedValue(undefined);
	});

	it('registers again with the solution when the server asks for it', async () => {
		vi.mocked(fetchData).mockRejectedValueOnce(refused());
		const onAccountCreated = vi.fn();

		await register(onAccountCreated);

		const [first, second] = sentBodies();
		expect(first).not.toHaveProperty('altcha');
		expect(second).toEqual({ ...first, altcha: 'solved' });
		expect(onAccountCreated).toHaveBeenCalledTimes(1);
		expect(autoLogin).toHaveBeenCalledTimes(1);
	});

	it('fetches no challenge while the server asks for none', async () => {
		await register();

		expect(sentBodies()).toHaveLength(1);
		expect(apiGetAltchaChallenge).not.toHaveBeenCalled();
	});

	it('never repeats a registration that failed for another reason', async () => {
		const taken = new Response('', { status: 409 });
		vi.mocked(fetchData).mockRejectedValueOnce(taken);

		await expect(register()).rejects.toBe(taken);

		expect(sentBodies()).toHaveLength(1);
	});

	it('reports a failure, not an account, when the check cannot be passed', async () => {
		const refusal = refused();
		vi.mocked(fetchData).mockRejectedValue(refusal);
		const onAccountCreated = vi.fn();

		await expect(register(onAccountCreated)).rejects.toBe(refusal);

		expect(sentBodies()).toHaveLength(3);
		expect(onAccountCreated).not.toHaveBeenCalled();
		expect(autoLogin).not.toHaveBeenCalled();
	});
});
