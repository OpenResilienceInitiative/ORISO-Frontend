import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';
import { endpoints } from '../resources/scripts/endpoints';

/**
 * The ids of the topics at least one active agency offers, read without a
 * login (AgencyService `GET /service/agencies/topics/available`). The
 * registration offers only these topics (Frank, 11 Dec 2026, FE#2926).
 * Rejects when the endpoint is missing (older backend), fails or answers
 * something other than a list, so the caller can keep the full list.
 */
export const apiGetAgencyTopicsAvailable = async (): Promise<number[]> => {
	let response: unknown;
	try {
		response = await fetchData({
			url: endpoints.agencyTopicsAvailable,
			method: FETCH_METHODS.GET,
			skipAuth: true,
			responseHandling: [FETCH_ERRORS.EMPTY, FETCH_ERRORS.CATCH_ALL]
		});
	} catch (error) {
		if (error instanceof Error && error.message === FETCH_ERRORS.EMPTY) {
			return [];
		}
		throw error;
	}
	if (!Array.isArray(response)) {
		throw new Error('Unexpected available topics response');
	}
	return response.filter((id): id is number => Number.isSafeInteger(id));
};
