import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';
import { endpoints } from '../resources/scripts/endpoints';

/** The picture bytes; rejects when there is none the caller may see. */
export const apiGetConsultantPicture = async (
	consultantId: string,
	asStaff: boolean
): Promise<Blob> => {
	const response: Response = await fetchData({
		url: endpoints.consultantPicture(consultantId, asStaff),
		method: FETCH_METHODS.GET,
		// A non-JSON content type makes fetchData hand back the raw response.
		headersData: { 'Content-Type': 'application/octet-stream' },
		responseHandling: [FETCH_ERRORS.CATCH_ALL]
	});
	return response.blob();
};
