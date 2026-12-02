import { endpoints } from '../resources/scripts/endpoints';
import {
	fetchData,
	FETCH_ERRORS,
	FETCH_METHODS,
	FETCH_SUCCESS
} from './fetchData';
import type { AgencyDataInterface } from '../globalState/interfaces';
import type { AgencyMatchRequest } from '../components/registration/process/checkInRequest';
import { loadConsultingTypesForAgencies } from '../utils/loadConsultingTypesForAgencies';

export interface AgencyMatch {
	agencies: AgencyDataInterface[];
	/** No centre's criteria held: these are all centres of the topic. */
	fallback: boolean;
}

/** The centres of the topic whose matching criteria hold for the answers (ADR-040 decision 10). */
export const apiPostAgencyMatch = (
	request: AgencyMatchRequest,
	signal?: AbortSignal
): Promise<AgencyMatch> =>
	fetchData({
		url: endpoints.agencyMatch,
		method: FETCH_METHODS.POST,
		skipAuth: true,
		bodyData: JSON.stringify(request),
		responseHandling: [FETCH_SUCCESS.CONTENT, FETCH_ERRORS.CATCH_ALL],
		...(signal && { signal })
	}).then(async (answer: Partial<AgencyMatch> | null) => {
		const agencies = Array.isArray(answer?.agencies) ? answer.agencies : [];
		return {
			agencies: await loadConsultingTypesForAgencies(agencies),
			fallback: Boolean(answer?.fallback)
		};
	});
