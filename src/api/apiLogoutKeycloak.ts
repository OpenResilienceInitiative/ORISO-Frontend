import { endpoints } from '../resources/scripts/endpoints';
import { getValueFromCookie } from '../components/sessionCookie/accessSessionCookie';

import {
	endSession,
	protectedId
} from '../components/sessionCookie/protectedSession';

export const apiKeycloakLogout = async (
	signal?: AbortSignal
): Promise<Response | null> => {
	const id = protectedId();
	if (id) return endSession(id, signal);
	const refreshToken = getValueFromCookie('refreshToken');
	if (!refreshToken) {
		return null;
	}

	const accessToken = getValueFromCookie('keycloak');
	const body = new URLSearchParams({
		client_id: 'app',
		refresh_token: refreshToken
	});
	const headers: Record<string, string> = {
		'Content-Type': 'application/x-www-form-urlencoded'
	};

	if (accessToken) {
		headers.Authorization = `Bearer ${accessToken}`;
	}

	return fetch(
		new Request(endpoints.keycloakLogout, {
			method: 'POST',
			headers,
			credentials: 'include',
			body: body.toString(),
			signal
		})
	);
};
