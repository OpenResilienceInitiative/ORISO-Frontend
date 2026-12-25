import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from './fetchData';

/**
 * `accessToken`: send with exactly this token instead of the one in the
 * cookie at dispatch time (a write that must stay with the session it was
 * checked against).
 */
export const apiPatchUserData = async (
	data,
	options: { accessToken?: string } = {}
): Promise<any> => {
	const request: Parameters<typeof fetchData>[0] = {
		url: endpoints.userData,
		method: FETCH_METHODS.PATCH,
		bodyData: JSON.stringify({ ...data }),
		responseHandling: [
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.FAILED_DEPENDENCY,
			FETCH_ERRORS.GATEWAY_TIMEOUT
		]
	};
	if (options.accessToken) {
		request.headersData = {
			Authorization: `Bearer ${options.accessToken}`
		};
	}
	return fetchData(request);
};
