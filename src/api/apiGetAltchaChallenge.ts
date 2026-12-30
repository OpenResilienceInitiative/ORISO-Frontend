import { apiUrl } from '../resources/scripts/endpoints';
import { FETCH_METHODS } from './fetchData';
import { traceHeaders } from '../utils/observability/traceparent';
import type { AltchaChallenge } from '../utils/altcha/altchaSolver';

/**
 * ORISO-Helm#99: the proof of work for the anonymous live-chat entry and
 * the registration. It comes from our own server; no third party is asked.
 */
export const apiGetAltchaChallenge = async (): Promise<AltchaChallenge> => {
	const url = `${apiUrl}/service/users/altcha/challenge`;
	const response = await fetch(url, {
		method: FETCH_METHODS.GET,
		headers: traceHeaders(url),
		credentials: 'omit'
	});
	if (response.status !== 200) {
		throw new Error(`No ALTCHA challenge (HTTP ${response.status})`);
	}
	return response.json();
};
