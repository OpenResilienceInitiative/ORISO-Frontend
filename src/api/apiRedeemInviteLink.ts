import { apiUrl } from '../resources/scripts/endpoints';
import { FETCH_METHODS } from './fetchData';
import { apiGetAltchaChallenge } from './apiGetAltchaChallenge';
import { getCounsellingDpaFailure } from './counsellingDpaFailure';
import { solveAltchaChallenge } from '../utils/altcha/solveAltchaChallenge';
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

/** ORISO-Helm#99: a live chat opens only with a solved, unused challenge. */
export const isBotCheckFailure = (error: unknown): boolean =>
	error instanceof Response &&
	error.status === 400 &&
	error.headers.get('X-Reason') === 'BOT_CHECK_FAILED';

/** A second challenge covers one that expired on a slow phone or in the background. */
const BOT_CHECK_ATTEMPTS = 2;

/**
 * The server asks for a proof of work only on live-chat links and only while
 * the check is switched on, so it is solved when the server asks for it.
 *
 * @param userId the User-ID the guest rolled (`katze_sam_4821`). It becomes
 *   the login of the new account; without it the server rolls one. The server
 *   refuses a name the generator cannot produce (400) and a taken one (409).
 */
export const redeemInviteLink = async (
	token: string,
	userId?: string
): Promise<RedeemInviteLinkResponse> => {
	const url = `${apiUrl}/service/users/invitelinks/${encodeURIComponent(token)}/redeem`;
	const redeem = (altcha?: string) =>
		fetch(url, {
			method: FETCH_METHODS.POST,
			headers: {
				'Content-Type': 'application/json',
				...traceHeaders(url)
			},
			credentials: 'include',
			...(userId || altcha
				? { body: JSON.stringify({ username: userId, altcha }) }
				: {})
		});

	let response = await redeem();
	for (
		let attempt = 1;
		isBotCheckFailure(response) && attempt <= BOT_CHECK_ATTEMPTS;
		attempt++
	) {
		const altcha = await apiGetAltchaChallenge()
			.then(solveAltchaChallenge)
			.catch((): null => null);
		if (!altcha) break;
		response = await redeem(altcha);
	}

	if (!response.ok) {
		if (
			response.status === 409 ||
			isBotCheckFailure(response) ||
			getCounsellingDpaFailure(response) ||
			(await isPausedInvite(response))
		)
			throw response;
		const body = await response.text().catch(() => '');
		throw new Error(body || `Redeem failed (HTTP ${response.status})`);
	}

	return response.json();
};
