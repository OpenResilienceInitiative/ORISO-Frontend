import { getValueFromCookie } from '../components/sessionCookie/accessSessionCookie';
import { generateCsrfToken } from '../utils/generateCsrfToken';
import {
	getErrorCaseForStatus,
	redirectToErrorPage
} from '../components/error/errorHandling';
import { isPublicAuthRoute } from '../components/auth/auth';
import { logout } from '../components/logout/logout';
import { removeAllCookies } from '../components/sessionCookie/accessSessionCookie';
import { removeTokenExpiryFromLocalStorage } from '../components/sessionCookie/accessSessionLocalStorage';
import { appConfig } from '../utils/appConfig';
import {
	TEMPORARY_ACCOUNT_DELETED_REASON,
	loginUrlWithTemporaryAccountDeletedNotice
} from '../components/login/temporaryAccountDeletedNotice';
import { RequestLog } from '../utils/requestCollector';
import { getCounsellingDpaFailure } from './counsellingDpaFailure';
import { traceHeaders } from '../utils/observability/traceparent';

const nodeEnv: string = process.env.NODE_ENV as string;
const isLocalDevelopment = nodeEnv === 'development';

export const FETCH_METHODS = {
	DELETE: 'DELETE',
	GET: 'GET',
	POST: 'POST',
	PUT: 'PUT',
	PATCH: 'PATCH'
};

export const FETCH_ERRORS = {
	ABORT: 'ABORT',
	ABORTED: 'ABORTED',
	BAD_REQUEST: 'BAD_REQUEST',
	CATCH_ALL: 'CATCH_ALL',
	CATCH_ALL_WITH_RESPONSE: 'CATCH_ALL_WITH_RESPONSE',
	/** Like CATCH_ALL, but a 401 still takes the normal session handling (logout). */
	CATCH_ALL_EXCEPT_UNAUTHORIZED: 'CATCH_ALL_EXCEPT_UNAUTHORIZED',
	COUNSELLING_DPA_RESPONSE: 'COUNSELLING_DPA_RESPONSE',
	CONFLICT: 'CONFLICT',
	CONFLICT_WITH_RESPONSE: 'CONFLICT_WITH_RESPONSE',
	EMPTY: 'EMPTY',
	FAILED_DEPENDENCY: 'FAILED_DEPENDENCY',
	FORBIDDEN: 'FORBIDDEN',
	GATEWAY_TIMEOUT: 'GATEWAY_TIMEOUT',
	NO_MATCH: 'NO_MATCH',
	TIMEOUT: 'TIMEOUT',
	UNAUTHORIZED: 'UNAUTHORIZED',
	/** Expose a 404 or 405 response for older APIs without intercepting a 401. */
	UNSUPPORTED_ROUTE_RESPONSE: 'UNSUPPORTED_ROUTE_RESPONSE',
	PRECONDITION_FAILED: 'PRECONDITION FAILED',
	TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
	/** 403 with X-Reason USER_BANNED_FROM_CHAT: a moderator removed the caller. */
	USER_BANNED_FROM_CHAT: 'USER_BANNED_FROM_CHAT',
	/**
	 * 403 with X-Reason GROUP_ADMISSION_REQUIRED: an audio or video circle is
	 * joined only after a moderator let the person in from its waiting room,
	 * and that admission is missing or has run out.
	 */
	GROUP_ADMISSION_REQUIRED: 'GROUP_ADMISSION_REQUIRED',
	/**
	 * 403 without any X-Reason: the plain "you may not do this" of the
	 * server's permission check, told apart from refusals that name a reason.
	 */
	FORBIDDEN_WITHOUT_REASON: 'FORBIDDEN_WITHOUT_REASON',
	/**
	 * 409 with X-Reason SECOND_FACTOR_ALREADY_ACTIVE: a two-factor method is
	 * still active and has to be removed before another is set up.
	 */
	SECOND_FACTOR_ALREADY_ACTIVE: 'SECOND_FACTOR_ALREADY_ACTIVE',
	X_REASON: 'X-Reason'
};

export const X_REASON = {
	EMAIL_NOT_AVAILABLE: 'EMAIL_NOT_AVAILABLE',
	/** 409 on an e-mail change while the e-mail second factor is active (ORISO-Admin#940). */
	EMAIL_SECOND_FACTOR_ACTIVE: 'EMAIL_SECOND_FACTOR_ACTIVE',
	USERNAME_NOT_AVAILABLE: 'USERNAME_NOT_AVAILABLE',
	USER_ALREADY_REGISTERED_WITH_AGENCY_AND_TOPIC:
		'USER_ALREADY_REGISTERED_WITH_AGENCY_AND_TOPIC',
	/** 409 on a case-handover decision: the case owner changed after the request was created. */
	CASE_OWNER_CHANGED: 'CASE_OWNER_CHANGED',
	/** 401: the guest account of a direct link was deleted after the conversation. */
	TEMPORARY_ACCOUNT_DELETED: TEMPORARY_ACCOUNT_DELETED_REASON
};

export const FETCH_SUCCESS = {
	CONTENT: 'CONTENT',
	/** 202 resolves with the response, for endpoints where it is an answer. */
	ACCEPTED: 'ACCEPTED'
};

const invalidateStaleAuthSession = () => {
	removeAllCookies();
	removeTokenExpiryFromLocalStorage();
};

// A 401 on a public auth route (login / registration / error pages) means any
// token we presented is stale or expired. Clear it and, if we actually sent an
// Authorization header, retry the very same request once as an anonymous
// request -- the public endpoints then answer 200 instead of 401. Never reload
// the page: that would throw away form state the user has already typed.
const recoverFromStaleAuthOnPublicRoute = (
	hadAuthorization: boolean,
	retryWithoutAuth: () => Promise<any>,
	resolve: (value?: any) => void,
	reject: (reason?: Error) => void
) => {
	invalidateStaleAuthSession();

	if (!hadAuthorization) {
		reject(new Error(FETCH_ERRORS.UNAUTHORIZED));
		return;
	}

	retryWithoutAuth().then(resolve, () =>
		reject(new Error(FETCH_ERRORS.UNAUTHORIZED))
	);
};

export class FetchErrorWithOptions extends Error {
	options = {};

	constructor(message: string, options: {}) {
		super(message);

		this.options = { ...options };
		// Set the prototype explicitly.
		Object.setPrototypeOf(this, FetchErrorWithOptions.prototype);
	}
}

interface FetchDataProps {
	url: string;
	method: string;
	headersData?: object;
	bodyData?: string;
	skipAuth?: boolean;
	responseHandling?: string[];
	timeout?: number;
	signal?: AbortSignal;
	/** Ignore a late 401 if the request no longer belongs to the active account or view. */
	isCurrentRequest?: () => boolean;
	recoverOnPublicAuthRoute?: boolean;
	referrerPolicy?: ReferrerPolicy;
	/**
	 * Set only by the anonymous retry below. A second 401 is the end of the
	 * road: it rejects, and it does not log anyone out or leave the page.
	 * `logout` would clear `sessionStorage` — the half-filled registration
	 * with it — for a call that was only ever a guess.
	 */
	isStaleAuthRetry?: boolean;
}

export const fetchData = ({
	url,
	method,
	headersData,
	bodyData,
	skipAuth,
	responseHandling,
	timeout,
	signal,
	isCurrentRequest,
	recoverOnPublicAuthRoute = true,
	referrerPolicy,
	isStaleAuthRetry = false
}: FetchDataProps): Promise<any> => {
	if (signal?.aborted) return Promise.reject(new Error(FETCH_ERRORS.ABORT));

	const controller = new AbortController();
	const release = () => {
		clearTimeout(timer);
		signal?.removeEventListener('abort', abort);
	};
	const abort = () => {
		release();
		controller.abort();
	};
	const timer = setTimeout(abort, timeout ?? 30_000);
	signal?.addEventListener('abort', abort);

	const request = new Promise((resolve, reject) => {
		const reqLog = new RequestLog(url, method, timeout);

		const accessToken = getValueFromCookie('keycloak');
		const authorization =
			!skipAuth && accessToken
				? {
						Authorization: `Bearer ${accessToken}`
					}
				: null;

		// Retried exactly once, anonymously, and with recovery disabled so a
		// second 401 cannot loop.
		const retryWithoutAuth = () =>
			fetchData({
				url,
				method,
				headersData,
				bodyData,
				skipAuth: true,
				responseHandling,
				timeout,
				signal,
				isCurrentRequest,
				recoverOnPublicAuthRoute: false,
				referrerPolicy,
				isStaleAuthRetry: true
			});

		const csrfToken = generateCsrfToken();

		const localDevelopmentHeader = isLocalDevelopment
			? {
					'X-WHITELIST-HEADER': csrfToken,
					...(process.env.REACT_APP_CSRF_WHITELIST_HEADER_PROPERTY &&
					process.env.REACT_APP_CSRF_WHITELIST_HEADER_PROPERTY !==
						'X-WHITELIST-HEADER'
						? {
								[process.env
									.REACT_APP_CSRF_WHITELIST_HEADER_PROPERTY]:
									csrfToken
							}
						: {})
				}
			: null;

		// Filter out undefined values from headers
		const allHeaders = {
			'Content-Type': 'application/json',
			'cache-control': 'no-cache',
			...authorization,
			'X-CSRF-TOKEN': csrfToken,
			...headersData,
			...traceHeaders(url),
			...localDevelopmentHeader
		};

		// Remove any undefined values and undefined keys
		const cleanHeaders = Object.fromEntries(
			Object.entries(allHeaders).filter(
				([key, value]) =>
					key !== undefined &&
					value !== undefined &&
					key !== 'undefined'
			)
		);

		// MATRIX MIGRATION: Removed debug logs to prevent infinite loop
		// console.log('Headers being sent:', cleanHeaders);
		// console.log('isLocalDevelopment:', isLocalDevelopment);
		// console.log('REACT_APP_CSRF_WHITELIST_HEADER_PROPERTY:', process.env.REACT_APP_CSRF_WHITELIST_HEADER_PROPERTY);
		// console.log('localDevelopmentHeader:', localDevelopmentHeader);

		const req = new Request(url, {
			method: method,
			headers: cleanHeaders,
			credentials: 'include',
			referrerPolicy,
			body: bodyData,
			signal: controller.signal
		});

		fetch(req)
			.then((response) => {
				reqLog.finish(response.status);
				if (
					response.status === 401 &&
					isCurrentRequest &&
					!isCurrentRequest()
				) {
					reject(new Error(FETCH_ERRORS.ABORT));
					return;
				}
				if (
					response.status === 200 ||
					response.status === 201 ||
					(response.status === 202 &&
						responseHandling?.includes(FETCH_SUCCESS.ACCEPTED))
				) {
					const data =
						(method === FETCH_METHODS.GET &&
							(!headersData ||
								headersData?.['Content-Type'] ===
									'application/json')) ||
						(responseHandling &&
							responseHandling.includes(FETCH_SUCCESS.CONTENT))
							? response.json()
							: response;
					resolve(data);
				} else if (response.status === 204) {
					if (responseHandling?.includes(FETCH_ERRORS.EMPTY)) {
						// treat 204 no content as an error with this response handling type
						reject(new Error(FETCH_ERRORS.EMPTY));
					} else {
						resolve({});
					}
				} else if (
					responseHandling?.includes(
						FETCH_ERRORS.COUNSELLING_DPA_RESPONSE
					) &&
					getCounsellingDpaFailure(response)
				) {
					reject(response);
				} else if (
					response.status === 403 &&
					responseHandling?.includes(
						FETCH_ERRORS.USER_BANNED_FROM_CHAT
					) &&
					response.headers?.get(FETCH_ERRORS.X_REASON) ===
						FETCH_ERRORS.USER_BANNED_FROM_CHAT
				) {
					reject(new Error(FETCH_ERRORS.USER_BANNED_FROM_CHAT));
				} else if (
					response.status === 409 &&
					responseHandling?.includes(
						FETCH_ERRORS.SECOND_FACTOR_ALREADY_ACTIVE
					) &&
					response.headers?.get(FETCH_ERRORS.X_REASON) ===
						FETCH_ERRORS.SECOND_FACTOR_ALREADY_ACTIVE
				) {
					reject(
						new Error(FETCH_ERRORS.SECOND_FACTOR_ALREADY_ACTIVE)
					);
				} else if (
					response.status === 403 &&
					responseHandling?.includes(
						FETCH_ERRORS.GROUP_ADMISSION_REQUIRED
					) &&
					response.headers?.get(FETCH_ERRORS.X_REASON) ===
						FETCH_ERRORS.GROUP_ADMISSION_REQUIRED
				) {
					reject(new Error(FETCH_ERRORS.GROUP_ADMISSION_REQUIRED));
				} else if (
					response.status === 403 &&
					responseHandling?.includes(
						FETCH_ERRORS.FORBIDDEN_WITHOUT_REASON
					) &&
					!response.headers?.get(FETCH_ERRORS.X_REASON)
				) {
					reject(new Error(FETCH_ERRORS.FORBIDDEN_WITHOUT_REASON));
				} else if (
					response.status === 401 &&
					!isStaleAuthRetry &&
					!(isPublicAuthRoute() && recoverOnPublicAuthRoute) &&
					response.headers?.get(FETCH_ERRORS.X_REASON) ===
						X_REASON.TEMPORARY_ACCOUNT_DELETED
				) {
					// The guest account behind this session was deleted after
					// the conversation. Whatever the caller handles itself, the
					// session is over: sign out and let the login page say why.
					logout(
						true,
						loginUrlWithTemporaryAccountDeletedNotice(
							appConfig.urls.toLogin
						)
					);
					reject(new Error(FETCH_ERRORS.UNAUTHORIZED));
				} else if (responseHandling) {
					if (
						response.status === 400 &&
						responseHandling.includes(FETCH_ERRORS.BAD_REQUEST)
					) {
						reject(new Error(FETCH_ERRORS.BAD_REQUEST));
					} else if (
						response.status === 403 &&
						responseHandling.includes(FETCH_ERRORS.FORBIDDEN)
					) {
						reject(new Error(FETCH_ERRORS.FORBIDDEN));
					} else if (
						response.status === 404 &&
						responseHandling.includes(FETCH_ERRORS.NO_MATCH)
					) {
						reject(new Error(FETCH_ERRORS.NO_MATCH));
					} else if (
						(response.status === 404 || response.status === 405) &&
						responseHandling.includes(
							FETCH_ERRORS.UNSUPPORTED_ROUTE_RESPONSE
						)
					) {
						reject(response);
					} else if (
						response.status === 409 &&
						(responseHandling.includes(FETCH_ERRORS.CONFLICT) ||
							responseHandling.includes(
								FETCH_ERRORS.CONFLICT_WITH_RESPONSE
							))
					) {
						reject(
							responseHandling.includes(
								FETCH_ERRORS.CONFLICT_WITH_RESPONSE
							)
								? response
								: new Error(FETCH_ERRORS.CONFLICT)
						);
					} else if (
						response.status === 424 &&
						responseHandling.includes(
							FETCH_ERRORS.FAILED_DEPENDENCY
						)
					) {
						reject(new Error(FETCH_ERRORS.FAILED_DEPENDENCY));
					} else if (
						responseHandling.includes(FETCH_ERRORS.CATCH_ALL) ||
						responseHandling.includes(
							FETCH_ERRORS.CATCH_ALL_WITH_RESPONSE
						) ||
						(response.status !== 401 &&
							responseHandling.includes(
								FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
							))
					) {
						reject(
							responseHandling.includes(
								FETCH_ERRORS.CATCH_ALL_WITH_RESPONSE
							)
								? response
								: new Error(FETCH_ERRORS.CATCH_ALL)
						);
					} else if (
						response.status === 412 &&
						responseHandling.includes(
							FETCH_ERRORS.PRECONDITION_FAILED
						)
					) {
						reject(new Error(FETCH_ERRORS.PRECONDITION_FAILED));
					} else if (
						response.status === 429 &&
						responseHandling.includes(
							FETCH_ERRORS.TOO_MANY_REQUESTS
						)
					) {
						reject(new Error(FETCH_ERRORS.TOO_MANY_REQUESTS));
					} else if (
						response.status === 500 &&
						responseHandling.includes(FETCH_ERRORS.ABORTED)
					) {
						reject(new Error(FETCH_ERRORS.ABORTED));
					} else if (
						response.status === 504 &&
						responseHandling.includes(FETCH_ERRORS.GATEWAY_TIMEOUT)
					) {
						reject(new Error(FETCH_ERRORS.GATEWAY_TIMEOUT));
					} else if (response.status === 401) {
						if (isPublicAuthRoute() && recoverOnPublicAuthRoute) {
							recoverFromStaleAuthOnPublicRoute(
								Boolean(authorization),
								retryWithoutAuth,
								resolve,
								reject
							);
						} else if (isStaleAuthRetry) {
							reject(new Error(FETCH_ERRORS.UNAUTHORIZED));
						} else {
							logout(true, appConfig.urls.toLogin);
							reject(new Error(FETCH_ERRORS.UNAUTHORIZED));
						}
					} else {
						reject(new Error(FETCH_ERRORS.CATCH_ALL));
					}
				} else if (
					response.status === 401 &&
					isPublicAuthRoute() &&
					recoverOnPublicAuthRoute
				) {
					recoverFromStaleAuthOnPublicRoute(
						Boolean(authorization),
						retryWithoutAuth,
						resolve,
						reject
					);
				} else if (isStaleAuthRetry) {
					reject(new Error(FETCH_ERRORS.CATCH_ALL));
				} else {
					const error = getErrorCaseForStatus(response.status);
					redirectToErrorPage(error);
					reject(new Error('api call error'));
				}
			})
			.catch((error) => {
				if (signal?.aborted && error.name === 'AbortError') {
					reqLog.finish(299);
					reject(new Error(FETCH_ERRORS.ABORT));
				} else if (error.name === 'AbortError') {
					reqLog.finish(408);
					reject(new Error(FETCH_ERRORS.TIMEOUT));
				} else if (signal?.aborted) {
					reqLog.finish(299);
					reject(new Error(FETCH_ERRORS.ABORT));
				} else {
					reqLog.finish(520);
					reject(error);
				}
			});
	});

	// The outer promise also waits for JSON decoding. Callers receiving a raw
	// response can still be reading its body and need cancellation until timeout.
	const releaseIfDone = <T>(value: T): T => {
		if (!(value instanceof Response && value.body && !value.bodyUsed)) {
			release();
		}
		return value;
	};
	return request.then(releaseIfDone, (error) => {
		throw releaseIfDone(error);
	});
};
