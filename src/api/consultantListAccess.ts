import {
	getAuthenticatedAccountIdentity,
	subscribeToAuthenticatedTenant
} from '../utils/authenticatedTenant';
import { FETCH_ERRORS } from './fetchData';

/** A denied read revokes the existing list or badge. A transient failure leaves it intact. */
export const isConsultantAccessDenied = (error: Error): boolean =>
	error.message === FETCH_ERRORS.FORBIDDEN ||
	error.message === FETCH_ERRORS.UNAUTHORIZED;

/** Ignore access-token refreshes while the same account and tenant remain active. */
export const subscribeToConsultantAccountChange = (
	listener: (identity: string | null) => void
) => {
	let identity = getAuthenticatedAccountIdentity();
	return subscribeToAuthenticatedTenant(() => {
		const next = getAuthenticatedAccountIdentity();
		if (next === identity) return;
		identity = next;
		listener(next);
	});
};
