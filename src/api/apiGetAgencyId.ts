import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';
import { AgencyDataInterface } from '../globalState/interfaces';
import { apiGetConsultingType } from './apiGetConsultingType';

/**
 * Answers null when the centre is not there. A failed lookup (network, 5xx)
 * answers null as well, unless `rejectOnFailure` is set: a registration draft
 * must not take a short outage for a centre that is gone (#2588).
 */
export const apiGetAgencyById = async (
	agencyId: number,
	fetchConsultingTypeDetails?: boolean,
	rejectOnFailure = false
): Promise<AgencyDataInterface> => {
	const url = endpoints.agencyServiceBase + '/' + agencyId;

	try {
		const response = await fetchData({
			url: url,
			method: FETCH_METHODS.GET,
			skipAuth: true,
			responseHandling: [
				FETCH_ERRORS.EMPTY,
				FETCH_ERRORS.NO_MATCH,
				FETCH_ERRORS.CATCH_ALL
			]
		});
		const agency = response?.[0];
		if (!fetchConsultingTypeDetails || !agency) {
			return agency ?? null;
		}

		return {
			...agency,
			consultingTypeRel: await apiGetConsultingType({
				consultingTypeId: agency?.consultingType
			})
		};
	} catch (error) {
		// A centre that is gone answers 204 or 404; anything else is a failed lookup.
		const gone =
			error instanceof Error &&
			(error.message === FETCH_ERRORS.EMPTY ||
				error.message === FETCH_ERRORS.NO_MATCH);
		if (rejectOnFailure && !gone) throw error;
		// Agency logo/metadata is non-critical — must not redirect anonymous chats to error.500.
		return null;
	}
};
