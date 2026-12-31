import { createClient } from 'matrix-js-sdk';
import { getMatrixHomeserverUrl } from '../resources/scripts/runtimeConfig';
import { getMatrixClientLogger } from '../utils/matrixLogging';

export interface MatrixRegistrationData {
	username: string;
	password: string;
	displayName?: string;
}

export interface MatrixRegistrationResult {
	success: boolean;
	userId?: string;
	accessToken?: string;
	deviceId?: string;
	error?: string;
}

export const registerMatrixUser = async (
	registrationData: MatrixRegistrationData
): Promise<MatrixRegistrationResult> => {
	try {
		const homeserverUrl = getMatrixHomeserverUrl();
		if (!homeserverUrl) {
			return {
				success: false,
				error: 'REACT_APP_MATRIX_HOMESERVER_URL is not configured'
			};
		}

		// Create Matrix client
		const client = createClient({
			baseUrl: homeserverUrl,
			logger: getMatrixClientLogger()
		});

		// Register user with proper type casting
		const response = await client.register(
			registrationData.username,
			registrationData.password,
			null, // auth
			{
				initial_device_display_name: 'ORISO Frontend',
				...(registrationData.displayName && {
					displayname: registrationData.displayName
				})
			} as any
		);

		return {
			success: true,
			userId: response.user_id,
			accessToken: response.access_token,
			deviceId: response.device_id
		};
	} catch (error: any) {
		// If user already exists, try to login instead
		if (error.errcode === 'M_USER_IN_USE') {
			try {
				const loginResult = await loginMatrixUser(
					registrationData.username,
					registrationData.password
				);
				return loginResult;
			} catch (loginError: any) {
				return {
					success: false,
					error: `User exists but login failed: ${loginError.message || 'Unknown error'}`
				};
			}
		}

		return {
			success: false,
			error: error.message || 'Registration failed'
		};
	}
};

export const loginMatrixUser = async (
	username: string,
	password: string
): Promise<MatrixRegistrationResult> => {
	try {
		const homeserverUrl = getMatrixHomeserverUrl();
		if (!homeserverUrl) {
			return {
				success: false,
				error: 'REACT_APP_MATRIX_HOMESERVER_URL is not configured'
			};
		}

		// Create Matrix client
		const client = createClient({
			baseUrl: homeserverUrl,
			logger: getMatrixClientLogger()
		});

		const response = await client.login('m.login.password', {
			user: username,
			password: password
		});

		return {
			success: true,
			userId: response.user_id,
			accessToken: response.access_token,
			deviceId: response.device_id
		};
	} catch (error: any) {
		return {
			success: false,
			error: error.message || 'Login failed'
		};
	}
};
