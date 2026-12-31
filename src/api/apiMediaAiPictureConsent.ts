/**
 * #2976: whether one sent picture may go to the AI image check
 * (ORISO-UserService). The service reads sender, room and time of the message
 * and who uploaded the file from the homeserver, so a forwarded copy that does
 * not name its origin is noticed there.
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

export interface MediaAiPicture {
	roomId: string;
	eventId: string;
	/** `mxc://` address of the encrypted file. */
	contentUri: string;
	/** For a forwarded copy: the message it was made from. */
	originEventId?: string;
}

export interface MediaAiPictureConsent {
	covered: boolean;
}

/** A picture is held back meanwhile, so a slow answer must not take long. */
const TIMEOUT_MS = 10_000;

export const apiGetMediaAiPictureConsent = ({
	roomId,
	eventId,
	contentUri,
	originEventId
}: MediaAiPicture): Promise<MediaAiPictureConsent> => {
	const query = new URLSearchParams({
		roomId,
		eventId,
		contentUri,
		...(originEventId !== undefined && { originEventId })
	});
	return fetchData({
		url: `${endpoints.mediaAiPictureConsent}?${query}`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_SUCCESS.CONTENT, FETCH_ERRORS.CATCH_ALL],
		timeout: TIMEOUT_MS
	});
};
