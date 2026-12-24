/**
 * A saved appointment whose notice is not out yet lives only in this page
 * (FE#3131): closing or reloading it asks first. Not once the sender signed
 * out, which drops the notice anyway.
 */
import { getAuthenticatedAccountIdentity } from '../../../utils/authenticatedTenant';
import { getAccountRevision } from '../../sessionCookie/accessSessionCookie';

/** Returns whether the person asking has signed out, and the release. */
export const holdPageForNotice = () => {
	const account = getAuthenticatedAccountIdentity();
	const revision = getAccountRevision();
	const signedOut = () =>
		getAuthenticatedAccountIdentity() !== account ||
		getAccountRevision() !== revision;
	const ask = (event: BeforeUnloadEvent) => {
		if (signedOut()) return;
		event.preventDefault();
		event.returnValue = '';
	};
	window.addEventListener('beforeunload', ask);
	return {
		signedOut,
		release: () => window.removeEventListener('beforeunload', ask)
	};
};
