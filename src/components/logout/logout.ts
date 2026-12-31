import { clearLoginRecoveryPassword } from '../../services/loginRecoveryHandoff';
import { clearDraftAuthSessionCache } from '../../services/draftAuthSession';
import { waitForKeyUpload } from '../../services/matrixKeyBackupActivation';
import { clearSecretStorageKeys } from '../../services/matrixKeyBackupService';
import { clearRecoveryRuntimeState } from '../../services/recoveryReminderState';
import { apiKeycloakLogout } from '../../api/apiLogoutKeycloak';
import { apiSetLiveChatAvailability } from '../../api/apiSetLiveChatAvailability';
import { clearLiveChatAvailabilityPreference } from '../../utils/liveChatAvailabilityStorage';
import { getTenantSettings } from '../../utils/tenantSettingsHelper';
import { budibaseLogout } from '../budibase/budibaseLogout';
import { isConsultantAccessToken } from '../auth/consultantLoginBlock';
import {
	getValueFromCookie,
	removeAllCookies
} from '../sessionCookie/accessSessionCookie';
import { sessionKindRegistry } from '../../utils/displayFilter/sessionKindRegistry';
import { forgetKnownAppointments } from '../sessionsList/timeline/conversationAppointments';
import { forgetReleasedAttachments } from '../message/releasedAttachments';
import { forgetOwnUploadPreviews } from '../../utils/ownUploadPreviews';
import { forgetKnockBlocks } from '../call/knockFallback/knockFallback';
import {
	dropSessionMemory,
	hasPeerSession
} from '../sessionCookie/protectedSession';
import { removeTokenExpiryFromLocalStorage } from '../sessionCookie/accessSessionLocalStorage';
import { revokePersistedMatrixDevice } from '../sessionCookie/revokeMatrixToken';
import {
	getAppSessionScope,
	publishAppSessionEnd
} from '../sessionCookie/observeAppSession';
import { appConfig } from '../../utils/appConfig';
import {
	callEventListeners,
	EVENT_SESSION_TEARDOWN
} from '../../utils/eventHandler';
import {
	getMatrixClientService,
	setMatrixClientServiceRef
} from '../../services/matrixClientRegistry';
import {
	MATRIX_ACCESS_TOKEN_STORAGE_KEY,
	MATRIX_DEVICE_ID_STORAGE_KEY,
	MATRIX_SESSION_SUBJECT_STORAGE_KEY,
	MATRIX_TOKEN_EXPIRY_STORAGE_KEY,
	MATRIX_USER_ID_STORAGE_KEY
} from '../../utils/matrixStorageKeys';
import {
	clearMatrixSsoHandoffCookies,
	purgeAppWebStorage
} from '../../services/clientStorageHygiene';
import { withTimeout } from '../../utils/promiseTimeout';
import {
	captureMatrixAccountForDeletion,
	clearDeletedMatrixAccountStorage
} from '../../services/matrixAccountStorage';
import {
	decideForgetDevice,
	ForgetDeviceDecision
} from '../../services/logoutRecoveryKeyReview';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import {
	endPractice,
	exitPracticeMode,
	isPracticeMode
} from '../../practice/practiceMode';

const LEGACY_MATRIX_LOCAL_STORAGE_KEYS = [
	MATRIX_USER_ID_STORAGE_KEY,
	MATRIX_ACCESS_TOKEN_STORAGE_KEY,
	MATRIX_DEVICE_ID_STORAGE_KEY,
	MATRIX_TOKEN_EXPIRY_STORAGE_KEY,
	MATRIX_SESSION_SUBJECT_STORAGE_KEY
] as const;

export const EVENT_PRE_LOGOUT = 'pre_logout';
export const LOGOUT_REQUEST_TIMEOUT_MS = 5_000;

/**
 * Upper bound for the pre-logout handlers (draft flush, anonymous session
 * finish). They run against a session that is about to end; one that never
 * settles must not keep the tokens alive in this tab.
 */
export const PRE_LOGOUT_HANDLERS_TIMEOUT_MS = 5_000;

let isRequestInProgress = false;
let peerSessionEnded = false;

const runPreLogoutHandlers = async (): Promise<boolean> => {
	const controller = new AbortController();
	try {
		const result = await withTimeout(
			Promise.resolve(
				callEventListeners(EVENT_PRE_LOGOUT, controller.signal)
			),
			PRE_LOGOUT_HANDLERS_TIMEOUT_MS,
			'pre-logout handlers timed out'
		);
		return result === true;
	} catch {
		controller.abort();
		// A failed or hanging draft flush is no reason to stay signed in.
		return false;
	}
};

const runBoundedLogoutRequest = <Value>(
	request: (signal: AbortSignal) => Promise<Value>
): Promise<Value> => {
	const controller = new AbortController();
	const timeout = window.setTimeout(
		() => controller.abort(),
		LOGOUT_REQUEST_TIMEOUT_MS
	);
	return request(controller.signal).finally(() =>
		window.clearTimeout(timeout)
	);
};

export const logout = async (
	withRedirect: boolean = true,
	redirectUrl?: string,
	onLocalSessionEnded?: () => void,
	// #1096 D2: only an explicit logout forgets the device; see logoutAndForgetDevice.
	forgetDevice: Exclude<ForgetDeviceDecision, 'cancel'> | null = null
) => {
	if (isRequestInProgress || peerSessionEnded || hasPeerSession()) {
		return null;
	}
	// Claimed before the handlers run: a 401 inside a draft flush calls
	// logout() again, and that re-entrant call must be a no-op rather than a
	// second, redirecting sign-out racing this one.
	isRequestInProgress = true;
	const hasSession = Boolean(getValueFromCookie('keycloak'));
	const sessionScope = getAppSessionScope();
	const isCurrentSession = () =>
		!peerSessionEnded &&
		!hasPeerSession() &&
		getAppSessionScope()?.identity === sessionScope?.identity;

	// Practice mode's network guard blocks every write, among them the pre-logout
	// draft flush and the Keycloak logout POST. Leave it first (#1622), the
	// regular way: the practice views unmount and drain before the guard goes.
	if (isPracticeMode()) {
		await endPractice();
	}
	exitPracticeMode();
	if (!isCurrentSession()) {
		isRequestInProgress = false;
		return null;
	}

	// With the session already torn down (auth guard, expired refresh token)
	// there is nothing the handlers or the availability call could still do
	// with the backend — they would only produce 401s.
	if (hasSession && (await runPreLogoutHandlers())) {
		isRequestInProgress = false;
		return;
	}
	if (hasSession && isCurrentSession()) {
		const client = getMatrixClientService()?.getClient();
		if (client) await waitForKeyUpload(client);
	}
	// A sibling may have ended this session or signed in again while the
	// steps above were pending, before the StorageEvent reaches this tab.
	if (!isCurrentSession()) {
		isRequestInProgress = false;
		return null;
	}
	clearLoginRecoveryPassword();
	clearSecretStorageKeys();
	clearRecoveryRuntimeState();
	const { featureToolsEnabled } = getTenantSettings();

	const serverRequests: Promise<unknown>[] = [];
	if (hasSession) {
		// FE#2331: only a counsellor can be live; for anyone else the
		// endpoint answers 403 on every sign-out.
		if (isConsultantAccessToken(getValueFromCookie('keycloak'))) {
			serverRequests.push(
				runBoundedLogoutRequest((signal) =>
					apiSetLiveChatAvailability(false, signal)
				)
			);
		}
		serverRequests.push(
			runBoundedLogoutRequest((signal) => apiKeycloakLogout(signal))
		);
		if (featureToolsEnabled) {
			serverRequests.push(
				runBoundedLogoutRequest((signal) => budibaseLogout(signal))
			);
		}
	}
	// Captured while the Matrix client and the auth cookie still exist.
	const forgottenAccount = forgetDevice
		? captureMatrixAccountForDeletion()
		: null;
	teardownLocalSession();
	if (forgottenAccount) {
		// The client is stopped by now. Shared PCs: the next person must not
		// inherit this device's keys and sessions (#1096). Awaited before the
		// redirect, like the server requests.
		serverRequests.push(
			clearDeletedMatrixAccountStorage(forgottenAccount, {
				keepRecoveryKey: forgetDevice === 'forget-keep-key'
			})
		);
	}
	publishAppSessionEnd(sessionScope);
	onLocalSessionEnded?.();

	void Promise.allSettled(serverRequests).then(() => {
		if (withRedirect) {
			redirectAfterLogout(redirectUrl);
			return;
		}
		// Without a reload the app keeps running (the login form takes
		// over in place), so the next sign-out must not be swallowed.
		isRequestInProgress = false;
	});
};

/**
 * A Log out the person chose (button, menu, inactivity sign-out #2469), as
 * opposed to an expired session or a 401: also deletes this account's Matrix
 * crypto stores, after showing an unsaved only-copy recovery key once (#1096).
 * Resolves null when the person stays signed in.
 */
export const logoutAndForgetDevice = async (
	withRedirect: boolean = true,
	redirectUrl?: string,
	onLocalSessionEnded?: () => void
) => {
	const decision = await decideForgetDevice();
	if (decision === 'cancel') return null;
	return logout(withRedirect, redirectUrl, onLocalSessionEnded, decision);
};

const clearTabSessionRuntime = () => {
	setMatrixClientServiceRef(null);
	// User-scoped state must not survive in the next authenticated view.
	sessionKindRegistry.reset();
	forgetKnownAppointments();
	forgetReleasedAttachments();
	forgetOwnUploadPreviews();
	// B14: knock blocks, also the in-memory copy (the storage sweep below
	// takes the last decline text).
	forgetKnockBlocks();
	appSnackbarStack.clear();
};

/** A peer tab owns the shared logout; release this document's runtime only. */
export const teardownPeerLocalSession = (): void => {
	if (peerSessionEnded) return;
	peerSessionEnded = true;
	dropSessionMemory();
	exitPracticeMode();
	try {
		getMatrixClientService()?.stopAndCleanup();
	} catch {
		// The peer document is leaving even if its Matrix client fails to stop.
	}
	clearTabSessionRuntime();
	clearDraftAuthSessionCache();
};

/**
 * Ends the session in this tab, synchronously and idempotently: stops the
 * Matrix client and forgets it, drops every auth and Matrix token from
 * cookies and Web Storage, and sweeps app-scoped storage (#1071).
 *
 * `logout()` calls it after the pre-logout handlers. The auth guard calls it
 * *before* the login form is shown, so an expired refresh token can never
 * leave a half-signed-out tab behind: no poller keeps using the leftover
 * access token, and the next sign-in does not inherit the old Matrix device.
 * That device is signed out on the homeserver as well, so it does not stay
 * behind and keep receiving room keys (B9).
 * Fires the auth-session-change event (through `removeAllCookies`) so
 * providers above the router drop their session-bound state.
 */
export const teardownLocalSession = (): void => {
	if (peerSessionEnded) return;
	if (hasPeerSession()) return teardownPeerLocalSession();
	// The login form's requests are writes too (#1622). Immediate on purpose:
	// the session is already gone, nothing practice can still write matters.
	exitPracticeMode();
	const matrixService = getMatrixClientService();
	void matrixService?.logout().catch(() => {});
	clearTabSessionRuntime();
	// #1485: the live-chat preference, the shared lease acknowledgement and
	// the loss record are session-bound; an auth or bootstrap failure that
	// tears down without logout() must not hand them to the next counsellor.
	clearLiveChatAvailabilityPreference();
	// Module stores that cannot be imported here (cycle via fetchData), e.g.
	// the guest's temporary account (#1869), reset themselves on this.
	void callEventListeners(EVENT_SESSION_TEARDOWN);
	// The device id goes below, so the device must end on the server too (B9).
	// A running client has just signed its own device out; only without one
	// does the stored token have to.
	if (!matrixService) revokePersistedMatrixDevice();
	LEGACY_MATRIX_LOCAL_STORAGE_KEYS.forEach((key) => {
		try {
			localStorage.removeItem(key);
		} catch {
			// A refused Web Storage operation must not preserve the sign-in.
		}
	});
	removeAllCookies();
	clearDraftAuthSessionCache();
	removeTokenExpiryFromLocalStorage();
	// #1071: counselling agencies share browser profiles, so nothing
	// user-scoped may outlive sign-out. Runs after the pre-logout draft flush
	// (EVENT_PRE_LOGOUT, awaited in `logout`), so no unsaved draft is lost.
	clearMatrixSsoHandoffCookies();
	purgeAppWebStorage();
};

const redirectAfterLogout = (altRedirectUrl?: string) => {
	const redirectUrl = altRedirectUrl
		? altRedirectUrl
		: appConfig.urls.toEntry;
	setTimeout(() => {
		window.location.href = redirectUrl;
	}, 1000);
};
