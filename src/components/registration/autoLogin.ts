import {
	clearLoginRecoveryPassword,
	stageLoginRecoveryPassword
} from '../../services/loginRecoveryHandoff';
import { getKeycloakAccessToken } from '../sessionCookie/getKeycloakAccessToken';
import { isRestorableSessionPath } from '../../utils/lastOpenSession';
import { emailPreferencesReturnPath } from '../../utils/emailPreferencesReturn';
import { directLinkReturnPath } from '../../utils/directLinkReturn';
import { encodeUsername } from '../../utils/encryptionHelpers';
import { setTokens } from '../auth/auth';
import { protectedLoginEnabled } from '../../resources/scripts/runtimeConfig';
import { loginRevision } from '../sessionCookie/protectedSession';
import {
	acceptProtectedGrant,
	getAccountRevision
} from '../sessionCookie/accessSessionCookie';
import { FETCH_ERRORS } from '../../api';
import { getBudibaseAccessToken } from '../sessionCookie/getBudibaseAccessToken';
import {
	TenantDataInterface,
	TenantDataSettingsInterface
} from '../../globalState/interfaces';
import { appConfig } from '../../utils/appConfig';
import { parseJwt } from '../../utils/parseJWT';
import { startTwoFactorRecommendationSignIn } from '../../services/twoFactorRecommendationState';
import {
	clearAuthSession,
	CONSULTANT_LOGIN_BLOCKED_ERROR,
	isConsultantAccessToken
} from '../auth/consultantLoginBlock';

export interface LoginData {
	data: {
		authToken?: string;
		userId?: string;
	};
	access_token?: string;
	expires_in?: number;
	refresh_token?: string;
	refresh_expires_in?: number;
}

interface AutoLoginProps {
	username: string;
	password: string;
	otp?: string;
	useOldUser?: boolean;
	tenantData?: TenantDataInterface;
	/**
	 * Called once Keycloak accepted the credentials and the token passed the
	 * checks below, before the Matrix token and staging run. The login page
	 * uses it to show its handover screen and start loading in parallel.
	 */
	onCredentialsAccepted?: () => void;
	/**
	 * The Matrix chat login is there; next the password is sealed for this
	 * tab, so the app can unlock the message keys (the login's "decrypt" step).
	 */
	onChatKeysReady?: () => void;
	isCurrentAttempt?: () => boolean;
}

const loginKeycloak = (username: string, password: string, otp?: string) =>
	getKeycloakAccessToken(username, encodeURIComponent(password), otp || null);

export const autoLogin = async ({
	password,
	isCurrentAttempt = () => true,
	onCredentialsAccepted,
	onChatKeysReady,
	...autoLoginProps
}: AutoLoginProps): Promise<any> => {
	clearLoginRecoveryPassword();
	const protect = protectedLoginEnabled();
	const before = protect ? getAccountRevision() : '';
	const revision = loginRevision();
	const activeAttempt = () =>
		isCurrentAttempt() &&
		(!protect ||
			(loginRevision() === revision && before === getAccountRevision()));
	// console.log("🔐 DEBUG: autoLogin called with:", { username: autoLoginProps.username, password: password ? "***" : "undefined" });

	const tenantSettings = (autoLoginProps?.tenantData?.settings ||
		{}) as TenantDataSettingsInterface;

	let userHash = autoLoginProps.username;
	let username = encodeURIComponent(userHash);
	let keycloakRes;

	const legacyEncodedUsername = encodeUsername(autoLoginProps.username);

	// Prefer the entered username for current Keycloak users. Older accounts may
	// still require the legacy encoded username, so keep that as the fallback.
	try {
		// console.log("🔐 DEBUG: autoLogin - attempting Keycloak login with entered username");
		keycloakRes = await loginKeycloak(
			username,
			password,
			autoLoginProps.otp
		);
		// console.log("🔐 DEBUG: autoLogin - Keycloak login successful with entered username");
	} catch (e: any) {
		// console.log("🔐 DEBUG: autoLogin - Keycloak login failed with entered username:", e.message);
		if (!isCurrentAttempt()) return;
		if (e.message === FETCH_ERRORS.UNAUTHORIZED) {
			userHash = legacyEncodedUsername;
			username = legacyEncodedUsername;
			// console.log("🔐 DEBUG: autoLogin - retrying with legacy encoded username:", username);
			keycloakRes = await loginKeycloak(
				username,
				password,
				autoLoginProps.otp
			);
			// console.log("🔐 DEBUG: autoLogin - Keycloak login successful with legacy encoded username");
		} else {
			throw e;
		}
	}

	if (!activeAttempt()) return;
	const tokenPayload = parseJwt(keycloakRes.access_token);

	if (
		appConfig.blockConsultantAppLogin &&
		isConsultantAccessToken(keycloakRes.access_token)
	) {
		clearAuthSession();
		throw new Error(CONSULTANT_LOGIN_BLOCKED_ERROR);
	}

	if (
		appConfig.useTenantService &&
		!appConfig.multitenancyWithSingleDomainEnabled
	) {
		const { tenantId } = tokenPayload;
		if (tenantId !== autoLoginProps.tenantData.id) {
			throw new Error(FETCH_ERRORS.UNAUTHORIZED);
		}
	}

	if (protect) {
		const accepted = await acceptProtectedGrant(
			keycloakRes.access_token,
			keycloakRes.refresh_token,
			activeAttempt
		);
		if (!accepted || !isCurrentAttempt()) return;
	} else {
		setTokens(
			keycloakRes.access_token,
			keycloakRes.expires_in,
			keycloakRes.refresh_token,
			keycloakRes.refresh_expires_in
		);
	}

	onCredentialsAccepted?.();
	// ADR-047: a new sign-in is the "later visit" for the 2FA recommendation.
	startTwoFactorRecommendationSignIn();

	// Matrix is the only chat backend: fetch and persist the Matrix login
	// data. The Matrix client itself is created once by AuthenticatedApp.
	try {
		const { getMatrixAccessToken, persistMatrixLoginData } = await import(
			'../sessionCookie/getMatrixAccessToken'
		);

		// console.log('🔷 Calling getMatrixAccessToken...');
		if (!isCurrentAttempt()) return;
		const matrixLoginData = await getMatrixAccessToken();
		if (!isCurrentAttempt()) return;

		// Only persist the Matrix login data here. The actual Matrix client is
		// created and registered exactly once by AuthenticatedApp on the
		// authenticated load, so autoLogin must NOT spin up its own unregistered
		// client (that produced a second orphan sync loop that was never torn
		// down on logout).
		persistMatrixLoginData(matrixLoginData);
		onChatKeysReady?.();
		// Awaited: the caller leaves this document right after autoLogin resolves.
		await stageLoginRecoveryPassword(matrixLoginData.userId, password);
	} catch (error) {
		// Continue without Matrix login data - the app boots and shows the
		// session list; chat features recover on the next successful login.
	}

	if (isCurrentAttempt() && tenantSettings?.featureToolsEnabled) {
		try {
			await getBudibaseAccessToken(username, password, tenantSettings);
		} catch (error) {
			if (!isCurrentAttempt()) return;
			clearLoginRecoveryPassword();
			throw error;
		}
	}
};

export { POST_REGISTRATION_LOADER_KEY } from './postRegistrationLoad';

export const getPostRegistrationGroupChatId = (search: string) => {
	const value = new URLSearchParams(search).get('gcid')?.trim();
	return value || undefined;
};

export const getPostRegistrationSessionId = (
	sessionsPayload:
		| { sessions?: Array<{ session?: { id?: string | number } }> }
		| null
		| undefined
): string | undefined => {
	const id = sessionsPayload?.sessions?.[0]?.session?.id;
	if (id == null || String(id).trim() === '') {
		return undefined;
	}
	return String(id);
};

type RedirectToAppOptions = {
	navigate?: (to: string) => void;
	sessionId?: string | number;
	/**
	 * #1193 Job 3: in-app session route to resume (see lastOpenSession.ts).
	 * Ignored unless it is a consultant session detail route.
	 */
	restorePath?: string | null;
	/** A mail footer's exact settings route, validated before navigation. */
	returnTo?: string | null;
};

const toRouterPath = (configured: string): string => {
	try {
		return new URL(configured, window.location.origin).pathname || '/app';
	} catch {
		return configured.startsWith('/') ? configured : `/${configured}`;
	}
};

export const buildAppRedirectPath = (
	gcid?: string,
	sessionId?: string | number,
	restorePath?: string | null,
	returnTo?: string | null
): string => {
	const value = gcid?.trim();
	const search = value
		? `?${new URLSearchParams({ gcid: value }).toString()}`
		: '';

	if (sessionId != null && String(sessionId).trim() !== '') {
		return `/sessions/user/view/session/${sessionId}${search}`;
	}

	if (!value) {
		const emailSettings = emailPreferencesReturnPath(returnTo);
		if (emailSettings) return emailSettings;
		/* #1795: signed in from a direct link, back to that link. */
		const directLink = directLinkReturnPath(returnTo);
		if (directLink) return directLink;
	}

	if (isRestorableSessionPath(restorePath)) {
		return `${restorePath}${search}`;
	}

	return `${toRouterPath(appConfig.urls.redirectToApp)}${search}`;
};

export const redirectToApp = (
	gcid?: string,
	options?: RedirectToAppOptions
) => {
	const path = buildAppRedirectPath(
		gcid,
		options?.sessionId,
		options?.restorePath,
		options?.returnTo
	);
	if (options?.navigate) {
		options.navigate(path);
		return;
	}
	window.location.assign(path);
};

/**
 * Leaves for the login page with a document load, like `redirectToApp` (#1402).
 * For a registration that created the account but could not log it in: the
 * account is real, so the form must not come back, and the handover screen has
 * nothing left that would end it — logging in is the one step that can still
 * work. The load also drops everything this document half-set on the way.
 */
export const redirectToLogin = () => {
	window.location.assign(appConfig.urls.toLogin);
};
