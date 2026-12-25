import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';
import { endpoints } from '../resources/scripts/endpoints';

/** Plain text per language, maintained by the platform operator (ORISO-Admin#698). */
export interface PlatformLegalNote {
	imprint?: Record<string, string>;
	dataProtection?: Record<string, string>;
}

export const apiGetPlatformLegalNote = (): Promise<PlatformLegalNote> =>
	fetchData({
		url: `${endpoints.tenantServiceBase}/public/platform/legal-note`,
		method: FETCH_METHODS.GET,
		skipAuth: true,
		responseHandling: [FETCH_ERRORS.CATCH_ALL]
	});
