import { FetchErrorWithOptions, FETCH_ERRORS } from '../../api';
import { endpoints } from '../../resources/scripts/endpoints';
import { LoginData } from '../registration/autoLogin';

/** As long as every other API request waits (`fetchData`). */
const TOKEN_TIMEOUT_MS = 30_000;

export const getKeycloakAccessToken = (
	username: string,
	password: string,
	otp?: string
): Promise<LoginData> =>
	new Promise((resolve, reject) => {
		const controller = new AbortController();
		// Covers the body too. Rejects itself, so it does not depend on the
		// browser failing the aborted request.
		const deadline = setTimeout(() => {
			reject(new Error('keycloakLogin'));
			controller.abort();
		}, TOKEN_TIMEOUT_MS);
		const settle =
			<T>(end: (value: T) => void) =>
			(value: T) => {
				clearTimeout(deadline);
				end(value);
			};
		const succeed = settle(resolve);
		const fail = settle(reject);
		const data = `username=${username}&password=${password}${
			otp ? `&otp=${otp}` : ``
		}&client_id=app&grant_type=password`;
		const url = endpoints.keycloakAccessToken;

		const req = new Request(url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded'
			},
			// The password grant is authenticated by the form body. Do not send
			// stale browser auth cookies to Keycloak's token endpoint.
			credentials: 'omit',
			redirect: 'error',
			body: data,
			signal: controller.signal
		});

		fetch(req)
			.then((response) => {
				if (response.status === 200) {
					response
						.json()
						.then((data) => {
							succeed(data);
						})
						.catch((jsonError) => {
							fail(
								new Error(
									'Failed to parse Keycloak response JSON'
								)
							);
						});
				} else if (response.status === 400) {
					// A proxy may answer 400 with HTML.
					response
						.json()
						.catch(() => ({}))
						.then((data) => {
							fail(
								new FetchErrorWithOptions(
									FETCH_ERRORS.BAD_REQUEST,
									{ data }
								)
							);
						});
				} else if (response.status === 401) {
					fail(new Error(FETCH_ERRORS.UNAUTHORIZED));
				} else if (response.status === 429) {
					// Keycloak refuses further codes or attempts for now (#1338).
					// Its code limit sends the challenge with the 429; an ingress
					// limit sends HTML, so the body may not parse.
					Promise.resolve()
						.then(() => response.json())
						.catch(() => ({}))
						.then((data) => {
							fail(
								new FetchErrorWithOptions(
									FETCH_ERRORS.TOO_MANY_REQUESTS,
									{ data }
								)
							);
						});
				} else {
					fail(new Error(`Unexpected status: ${response.status}`));
				}
			})
			.catch((error) => {
				fail(new Error('keycloakLogin'));
			});
	});
