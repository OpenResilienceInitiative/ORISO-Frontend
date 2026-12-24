import { endpoints } from '../../resources/scripts/endpoints';
import { LoginData } from '../registration/autoLogin';
import { protectedId } from './protectedSession';
import { getValueFromCookie } from './accessSessionCookie';

export const refreshKeycloakAccessToken = (): Promise<LoginData> =>
	new Promise((resolve, reject) => {
		if (protectedId()) return reject(new Error('keycloakLogin'));
		const refreshToken = getValueFromCookie('refreshToken');
		if (!refreshToken) return reject(new Error('keycloakLogin'));
		const data =
			'refresh_token=' +
			refreshToken +
			'&client_id=app&grant_type=refresh_token';
		const url = endpoints.keycloakAccessToken;

		const req = new Request(url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded'
			},
			credentials: 'omit',
			redirect: 'error',
			body: data
		});

		fetch(req)
			.then((response) => {
				if (response.status === 200) {
					const data = response.json();
					resolve(data);
				} else {
					reject(new Error('keycloakLogin'));
				}
			})
			.catch((error) => {
				reject(new Error('keycloakLogin'));
			});
	});
