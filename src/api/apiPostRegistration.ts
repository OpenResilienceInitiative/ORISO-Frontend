import { autoLogin } from '../components/registration/autoLogin';
import { removeAllCookies } from '../components/sessionCookie/accessSessionCookie';
import { TenantDataInterface } from '../globalState/interfaces';
import { normalizePreferredLanguage } from '../utils/normalizePreferredLanguage';
import { FETCH_ERRORS, FETCH_METHODS, fetchData } from './fetchData';
import { COOKIE_KEY } from '../globalState';
import { withBotCheck } from './withBotCheck';
import { apiGetIsUsernameAvailable } from './apiGetIsUsernameAvailable';
import { isRegistrationRef } from '../addons/registrationAddon';
import { markRegistrationSignIn } from '../services/twoFactorRecommendationState';

/**
 * Registration creates the chat room and invites every counsellor of the
 * centre one by one, and the chat server rate-limits those invites. On Dev a
 * centre with 24 counsellors took 52 s (9 Oct 2026); the 30 s default abort
 * turned that into "Oops" while the server went on to create the account.
 */
export const REGISTRATION_TIMEOUT_MS = 120_000;

/**
 * The automatic login after sign-up (Keycloak, Matrix token, sealing the
 * recovery password) has no deadline of its own. When one step never settles,
 * the handover stays on "Encrypting your counselling room …" for good, because
 * that gate is forced shut while the account is being entered (Dev, 14 Oct
 * 2026). The account exists by then, so a deadline hands the person to the
 * normal login, which the caller already does for any failed automatic login.
 */
export const AUTO_LOGIN_TIMEOUT_MS = 20_000;
export const AUTO_LOGIN_TIMEOUT_ERROR = 'AUTO_LOGIN_TIMEOUT';

export const autoLoginWithDeadline = (
	props: Parameters<typeof autoLogin>[0]
): Promise<any> =>
	new Promise((resolve, reject) => {
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			reject(new Error(AUTO_LOGIN_TIMEOUT_ERROR));
		}, AUTO_LOGIN_TIMEOUT_MS);
		autoLogin({
			...props,
			isCurrentAttempt: () =>
				!timedOut && (props.isCurrentAttempt?.() ?? true)
		}).then(
			(value) => {
				clearTimeout(timer);
				if (timedOut) return;
				if (value === false || !(props.isCurrentAttempt?.() ?? true)) {
					reject(new Error('Sign-in cancelled'));
					return;
				}
				// ADR-047: no 2FA recommendation in the sign-in of a new account.
				markRegistrationSignIn();
				resolve(value);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			}
		);
	});

/**
 * After a timeout only the server knows whether the account exists. A taken
 * User-ID means it does, and the person must be sent to the login, never back
 * to the form. Any doubt (other error, failed check) keeps today's behaviour.
 *
 * The gateway can give up before we do: on Dev it answered 504 after 60 s
 * while the server went on and created the account (13 Oct 2026), and the
 * form came back with "This User-ID is already taken". That is a timeout too.
 */
const isTimeout = (error: unknown): boolean =>
	(error instanceof Error && error.message === FETCH_ERRORS.TIMEOUT) ||
	(error as { status?: unknown } | null)?.status === 504;

export const accountExistsAfterTimeout = async (
	error: unknown,
	username: string | undefined
): Promise<boolean> => {
	if (!isTimeout(error) || !username) {
		return false;
	}
	try {
		return !(await apiGetIsUsernameAvailable(username));
	} catch {
		return false;
	}
};

type RegistrationPayload = {
	agencyId?: string;
	username?: string;
	displayName?: string;
	password?: string;
} & Record<string, unknown>;

export const apiPostRegistration = (
	url: string,
	data: RegistrationPayload,
	useMultiTenancyWithSingleDomain: boolean,
	tenant: TenantDataInterface,
	/**
	 * Called the moment the account exists, before the automatic login is
	 * attempted. The returned promise settles for both steps together, so a
	 * caller that only watches it cannot tell an account that was never
	 * created from one that was created and could not be logged in — and the
	 * second must never be offered the registration form again
	 * (CodeRabbit on #1514).
	 */
	onAccountCreated?: () => void
): Promise<any> => {
	removeAllCookies([COOKIE_KEY]);
	const { displayName, registrationRef, ...registrationData } = data;
	const trimmedDisplayName =
		typeof displayName === 'string' ? displayName.trim() : '';
	const requestData: RegistrationPayload = {
		...registrationData,
		...(trimmedDisplayName &&
		data.groupChatId == null &&
		data.directLinkToken == null
			? { displayName: trimmedDisplayName }
			: {}),
		...(isRegistrationRef(registrationRef) ? { registrationRef } : {}),
		...(typeof data.password === 'string' && {
			password: encodeURIComponent(data.password)
		}),
		...(typeof data.preferredLanguage === 'string' && {
			preferredLanguage: normalizePreferredLanguage(
				data.preferredLanguage
			)
		})
	};

	return withBotCheck((altcha) =>
		fetchData({
			url: url,
			method: FETCH_METHODS.POST,
			bodyData: JSON.stringify({ ...requestData, altcha }),
			skipAuth: true,
			timeout: REGISTRATION_TIMEOUT_MS,
			...(useMultiTenancyWithSingleDomain &&
				data.agencyId && {
					headersData: { agencyId: data.agencyId }
				}),
			responseHandling: [FETCH_ERRORS.CATCH_ALL_WITH_RESPONSE]
		})
	).then(() => {
		onAccountCreated?.();
		return autoLoginWithDeadline({
			username: data.username || '',
			password: data.password || '',
			tenantData: tenant
		});
	});
};
