import { signInGrant } from '../auth/signInGrant';
import { generateCsrfToken } from '../../utils/generateCsrfToken';
import { RedeemInviteLinkSessionResponse } from '../../api/apiRedeemInviteLink';
import { apiPutSessionData } from '../../api/apiPutSessionData';
import { markDeviceSchemeLoad } from '../registration/postRegistrationLoad';

const inviteSessionPath = (sessionId: number | string) =>
	`/sessions/user/view/session/${sessionId}`;

export const buildInviteSessionAppUrl = (sessionId: number | string): string =>
	`${window.location.origin}${inviteSessionPath(sessionId)}`;

/** Apply the identity credentials returned by the invite redeem endpoint. */
export const applyRedeemSessionCredentials = async (
	data: RedeemInviteLinkSessionResponse,
	grant = signInGrant(() => true)
): Promise<void> => {
	const installed = await grant.accept({
		access_token: data.accessToken,
		expires_in: data.expiresIn,
		refresh_token: data.refreshToken,
		refresh_expires_in: data.refreshExpiresIn
	});
	if (!installed || !grant.isCurrent()) throw new Error('Sign-in replaced');
	generateCsrfToken(true);
};

/** Full page load into the session. The guest's account has no display
 *  choice read yet, so that page keeps the device scheme meanwhile. */
export const redirectToInviteSession = (sessionId: number | string): void => {
	markDeviceSchemeLoad(inviteSessionPath(sessionId));
	window.location.href = buildInviteSessionAppUrl(sessionId);
};

/**
 * Store the guest's login as the session alias of an invite session opened on
 * arrival (without the entry room's name step).
 *
 * #2988 (Frank, 11 Dec 2026): a live-chat guest has one identity. The User-ID
 * the redeem carried (ADR-041, ORISO-Frontend#2346) is the login and the name;
 * pass it as `login`, exactly as it was sent. A three-word display spelling of
 * the same roll was a second name, and the server refuses an alias that differs
 * from the login where the Träger forbids free names.
 *
 * Best-effort by design. The alias is a courtesy, the session is not: if the
 * write fails the guest still gets their chat, and the resolver falls back to
 * the raw User-ID — the same string.
 */
export const assignInviteSessionDisplayName = async (
	data: RedeemInviteLinkSessionResponse,
	login: string
): Promise<string | null> => {
	try {
		const displayName = login;

		let timeoutId: ReturnType<typeof setTimeout> | undefined;
		const storePromise = apiPutSessionData(data.sessionId, { displayName })
			.then(() => true)
			.catch(() => false);
		const timeoutPromise = new Promise<boolean>((resolve) => {
			timeoutId = setTimeout(() => resolve(false), 5_000);
		});
		const stored = await Promise.race([
			storePromise,
			timeoutPromise
		]).finally(() => {
			if (timeoutId !== undefined) {
				clearTimeout(timeoutId);
			}
		});

		return stored ? displayName : null;
	} catch {
		return null;
	}
};
