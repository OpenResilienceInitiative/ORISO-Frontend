/**
 * #2976: consent to the AI image check (ORISO-UserService). Stored per person
 * and room; asked once before the first picture upload in a room where the
 * check is on, and revocable from the session's "Einwilligungen".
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

export interface MediaAiConsent {
	roomId: string;
	consented: boolean;
	consentedAt: string | null;
	revokedAt: string | null;
}

/** The fields UserService answers with; anything may be missing. */
interface MediaAiConsentResponse {
	roomId?: string;
	consented?: boolean;
	consentedAt?: string | null;
	revokedAt?: string | null;
}

const dateOrNull = (value: string | null | undefined): string | null =>
	value || null;

/** Only an explicit `true` is consent. */
const normalize = (
	roomId: string,
	response: MediaAiConsentResponse | null | undefined
): MediaAiConsent => ({
	roomId,
	consented: response?.consented === true,
	consentedAt: dateOrNull(response?.consentedAt),
	revokedAt: dateOrNull(response?.revokedAt)
});

const roomQuery = (roomId: string) =>
	`${endpoints.mediaAiConsent}?roomId=${encodeURIComponent(roomId)}`;

/** A 200 may carry the stored consent; fetchData turns a 204 into `{}`. */
const readBody = async (
	response: Response | Record<string, never>
): Promise<MediaAiConsentResponse | null> => {
	if (response instanceof Response) {
		try {
			return await response.json();
		} catch {
			return null;
		}
	}
	return null;
};

/**
 * The caller reports a failure in the chat; no jump to the error page.
 * A function: `fetchData` reaches this module again through `logout`.
 */
const stayHere = () => [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED];

export const apiGetMediaAiConsent = (roomId: string): Promise<MediaAiConsent> =>
	fetchData({
		url: roomQuery(roomId),
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_SUCCESS.CONTENT, ...stayHere()]
	}).then((response) => normalize(roomId, response));

export const apiGiveMediaAiConsent = async (
	roomId: string
): Promise<MediaAiConsent> => {
	const body = await readBody(
		await fetchData({
			url: endpoints.mediaAiConsent,
			method: FETCH_METHODS.PUT,
			bodyData: JSON.stringify({ roomId }),
			responseHandling: stayHere()
		})
	);
	// A success without a body is still the stored "yes".
	return {
		...normalize(roomId, body),
		consented: true
	};
};

export const apiRevokeMediaAiConsent = async (
	roomId: string
): Promise<MediaAiConsent> => {
	const body = await readBody(
		await fetchData({
			url: roomQuery(roomId),
			method: FETCH_METHODS.DELETE,
			responseHandling: stayHere()
		})
	);
	return { ...normalize(roomId, body), consented: false };
};
