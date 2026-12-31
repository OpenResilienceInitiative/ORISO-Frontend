/**
 * #2976: whose pictures in a room may go to the AI image check
 * (ORISO-UserService). Only active consents are listed; a revoked one is not,
 * and a renewed one starts anew.
 *
 * Hand-written on purpose: the endpoint is newer than `src/generated`.
 */
import { endpoints } from '../resources/scripts/endpoints';
import {
	fetchData,
	FETCH_ERRORS,
	FETCH_METHODS,
	FETCH_SUCCESS
} from './fetchData';

export interface MediaAiSenderConsent {
	matrixUserId: string;
	/** Since when the consent holds without interruption, ISO 8601. */
	consentedAt: string;
}

/** A picture is held back meanwhile, so a slow answer must not take long. */
const TIMEOUT_MS = 10_000;

export const apiGetMediaAiSenderConsents = (
	roomId: string
): Promise<MediaAiSenderConsent[]> =>
	fetchData({
		url: `${endpoints.mediaAiSenderConsents}?roomId=${encodeURIComponent(roomId)}`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_SUCCESS.CONTENT, FETCH_ERRORS.CATCH_ALL],
		timeout: TIMEOUT_MS
	});
