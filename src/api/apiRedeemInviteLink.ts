import { apiUrl } from '../resources/scripts/endpoints';
import { FETCH_METHODS } from './fetchData';
import { getCounsellingDpaFailure } from './counsellingDpaFailure';
import { traceHeaders } from '../utils/observability/traceparent';

/** Response from POST /service/users/invitelinks/{token}/redeem (topic-based links). */
export interface RedeemInviteLinkSessionResponse {
	sessionId: number;
	userName: string;
	accessToken: string;
	refreshToken: string;
	expiresIn: number;
	refreshExpiresIn: number;
}

/** Legacy agency-based redeem payload (older backend / agency invite links). */
export interface RedeemInviteLinkLegacyResponse {
	tenantId: number;
	agencyId: number;
	consultingTypeId: number | null;
	topicId?: number | null;
}

export type RedeemInviteLinkResponse =
	| RedeemInviteLinkSessionResponse
	| RedeemInviteLinkLegacyResponse;

export const isRedeemInviteLinkSessionResponse = (
	data: RedeemInviteLinkResponse
): data is RedeemInviteLinkSessionResponse =>
	typeof (data as RedeemInviteLinkSessionResponse).accessToken === 'string' &&
	typeof (data as RedeemInviteLinkSessionResponse).sessionId === 'number';

export const isPausedInvite = async (error: unknown): Promise<boolean> => {
	if (!(error instanceof Response) || error.status !== 410) return false;
	const body = await error
		.clone()
		.json()
		.catch(() => null);
	return (
		body?.reason === 'INVITE_LINK_PAUSED' ||
		body?.reason === 'DIRECT_LINK_INACTIVE'
	);
};

/** The rolled User-ID was taken between offer and Join: roll again. */
export const isTakenGuestName = (error: unknown): boolean =>
	error instanceof Response && error.status === 409;

/** The redeem body: the rolled User-ID and, #2988, the guest's password. */
export interface RedeemInviteLinkBody {
	username?: string;
	password?: string;
}

/**
 * #2988: the server refused the password the guest chose (it fails the
 * platform's password rule). Only thrown for a redeem that sent one.
 */
export class RejectedGuestPasswordError extends Error {
	constructor() {
		super('The guest password does not meet the password rule');
		this.name = 'RejectedGuestPasswordError';
	}
}

/**
 * @param userId the User-ID the guest rolled (`katze_sam_4821`). It becomes
 *   the login of the new account; without it the server rolls one. The server
 *   refuses a name the generator cannot produce (400) and a taken one (409).
 * @param password #2988: the guest's password, rolled or typed, so they can
 *   sign in again with the User-ID after the 15-minute sign-out. Optional on
 *   the server (absent: a random one). Sent in the body only — never in the
 *   URL, never logged; a refusal (400) comes back as the response.
 */
export const redeemInviteLink = async (
	token: string,
	userId?: string,
	password?: string
): Promise<RedeemInviteLinkResponse> => {
	const url = `${apiUrl}/service/users/invitelinks/${encodeURIComponent(token)}/redeem`;
	const payload: RedeemInviteLinkBody = {};
	if (userId) payload.username = userId;
	if (password) payload.password = password;
	const init: RequestInit = {
		method: FETCH_METHODS.POST,
		headers: { 'Content-Type': 'application/json', ...traceHeaders(url) },
		credentials: 'include'
	};
	if (userId || password) init.body = JSON.stringify(payload);
	const response = await fetch(url, init);

	if (!response.ok) {
		/* Only the password refusal: an expired or paused link or a refused
		   name is a 400 too, and must not look like a weak password. */
		if (
			password &&
			response.status === 400 &&
			response.headers.get('X-Reason') === 'PASSWORD_NOT_VALID'
		)
			throw new RejectedGuestPasswordError();
		if (
			response.status === 409 ||
			getCounsellingDpaFailure(response) ||
			(await isPausedInvite(response))
		)
			throw response;
		const body = await response.text().catch(() => '');
		throw new Error(body || `Redeem failed (HTTP ${response.status})`);
	}

	return response.json();
};
