import { setTokens } from './auth';
import { protectedLoginEnabled } from '../../resources/scripts/runtimeConfig';
import {
	acceptProtectedGrant,
	getAccountRevision
} from '../sessionCookie/accessSessionCookie';
import { loginRevision, protectedId } from '../sessionCookie/protectedSession';

interface Grant {
	access_token: string;
	refresh_token: string;
	expires_in: number;
	refresh_expires_in: number;
}

// Take the snapshot before requesting the initial grant. A newer sign-in,
// cancellation or logout also invalidates the pending Matrix handoff.
export function signInGrant(isCurrentAttempt: () => boolean) {
	const protectedLogin = protectedLoginEnabled();
	const snapshot = () =>
		JSON.stringify([loginRevision(), protectedId(), getAccountRevision()]);
	let owner = protectedLogin ? snapshot() : '';
	const isCurrent = () =>
		isCurrentAttempt() && (!protectedLogin || owner === snapshot());
	async function accept(grant: Grant) {
		if (!isCurrent()) return false;
		if (protectedLogin) {
			const accepted = await acceptProtectedGrant(
				grant.access_token,
				grant.refresh_token,
				isCurrent
			);
			if (!accepted) return false;
			owner = snapshot();
		} else {
			setTokens(
				grant.access_token,
				grant.expires_in,
				grant.refresh_token,
				grant.refresh_expires_in
			);
		}
		return isCurrent();
	}
	return { isCurrent, accept };
}
