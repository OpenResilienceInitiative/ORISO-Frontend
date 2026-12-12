import { endpoints } from '../resources/scripts/endpoints';
import {
	fetchData,
	FETCH_ERRORS,
	FETCH_METHODS,
	FETCH_SUCCESS
} from './fetchData';

export const apiPutTwoFactorAuthApp = async (body: {
	secret: string;
	otp: string;
}): Promise<any> => {
	const url = endpoints.twoFactorAuthApp;

	return fetchData({
		url: url,
		method: FETCH_METHODS.PUT,
		bodyData: JSON.stringify(body),
		responseHandling: [
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.SECOND_FACTOR_ALREADY_ACTIVE,
			FETCH_ERRORS.CONFLICT
		]
	});
};

export const apiPutTwoFactorAuthEmail = async (email: string): Promise<any> => {
	const url = endpoints.twoFactorAuthEmail;

	return fetchData({
		url: url,
		method: FETCH_METHODS.PUT,
		bodyData: JSON.stringify({ email }),
		responseHandling: [
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.SECOND_FACTOR_ALREADY_ACTIVE,
			FETCH_ERRORS.CONFLICT,
			FETCH_ERRORS.PRECONDITION_FAILED
		]
	});
};

export const apiPatchTwoFactorAuthEncourage = async (
	isToEncourage: boolean
): Promise<any> => {
	const url = endpoints.userData;

	return fetchData({
		url: url,
		method: FETCH_METHODS.PATCH,
		bodyData: JSON.stringify({ encourage2fa: isToEncourage }),
		responseHandling: [FETCH_ERRORS.BAD_REQUEST]
	});
};

/** The code goes in the body, so it stays out of URLs and access logs. */
export const apiPostTwoFactorAuthEmailWithCode = async (
	code: string
): Promise<any> => {
	const url = endpoints.twoFactorAuthEmail + '/validate';

	return fetchData({
		url: url,
		method: FETCH_METHODS.POST,
		bodyData: JSON.stringify({ tan: code }),
		responseHandling: [
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.SECOND_FACTOR_ALREADY_ACTIVE,
			FETCH_ERRORS.CONFLICT,
			FETCH_ERRORS.PRECONDITION_FAILED,
			FETCH_ERRORS.TOO_MANY_REQUESTS
		]
	});
};

/** `codeSent`: an e-mail factor got no code yet, so one was sent to it. */
export type TwoFactorRemoval = 'removed' | 'codeSent';

/**
 * Removes the active second factor. The server wants the password and a code
 * of that factor, so a session alone cannot switch it off (ORISO-Admin#940).
 * An e-mail factor with an empty `otp` answers 202 and sends the code: repeat
 * the call with it. 400 is a wrong password or code, 429 too many attempts.
 */
export const apiDeleteTwoFactorAuth = async (body: {
	password: string;
	otp: string;
}): Promise<TwoFactorRemoval> => {
	const response: Response = await fetchData({
		url: endpoints.twoFactorAuth,
		method: FETCH_METHODS.DELETE,
		bodyData: JSON.stringify(body),
		responseHandling: [
			FETCH_SUCCESS.ACCEPTED,
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.TOO_MANY_REQUESTS
		]
	});

	return response.status === 202 ? 'codeSent' : 'removed';
};
