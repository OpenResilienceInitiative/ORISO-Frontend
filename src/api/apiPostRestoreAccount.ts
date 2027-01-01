import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from './fetchData';

/**
 * What the server said to "take my account deletion back"
 * (ORISO-Frontend#3064, POST /users/account/deletion/restore).
 *
 * - `restored`: the deletion is ended, the account can log in again.
 * - `secondFactorRequired`: the password fits, a code of the second factor
 *   is needed (409).
 * - `rejected`: not restored (400). The server gives one answer for a wrong
 *   password, an account it does not know, an account somebody else deleted
 *   and a period that has ended, so the screen must not claim one of them.
 * - `tooManyAttempts`: 429.
 * - `unavailable`: network, 5xx or anything else nobody can fix by retyping.
 */
export type RestoreAccountOutcome =
	| 'restored'
	| 'secondFactorRequired'
	| 'rejected'
	| 'tooManyAttempts'
	| 'unavailable';

/** The body of POST /users/account/deletion/restore. */
interface RestoreAccountRequest {
	username: string;
	password: string;
	/** Code of the second factor; only for an account that has one. */
	otp?: string;
}

/** fetchData rejects with an `Error` naming the case, or with the response. */
const outcomeOfFailure = (error: Error | Response): RestoreAccountOutcome => {
	switch (error instanceof Error ? error.message : undefined) {
		case FETCH_ERRORS.CONFLICT:
			return 'secondFactorRequired';
		case FETCH_ERRORS.BAD_REQUEST:
			return 'rejected';
		case FETCH_ERRORS.TOO_MANY_REQUESTS:
			return 'tooManyAttempts';
		default:
			return 'unavailable';
	}
};

/**
 * Asks the server to end the deletion of the account with this user name.
 * Public: a deleted account cannot log in, so user name and password are the
 * credential. Never rejects; every failure is an outcome.
 */
export const apiPostRestoreAccount = (
	username: string,
	password: string,
	otp?: string
): Promise<RestoreAccountOutcome> => {
	const body: RestoreAccountRequest = { username, password };
	if (otp) {
		body.otp = otp;
	}
	return fetchData({
		url: endpoints.accountDeletionRestore,
		method: FETCH_METHODS.POST,
		bodyData: JSON.stringify(body),
		skipAuth: true,
		responseHandling: [
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.CONFLICT,
			// No CATCH_ALL: fetchData tests it before 429 and would hide the
			// limit. Any other status is rejected without a redirect anyway.
			FETCH_ERRORS.TOO_MANY_REQUESTS
		]
	}).then((): RestoreAccountOutcome => 'restored', outcomeOfFailure);
};
