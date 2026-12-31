import { superviseMatrixBootstrap } from '../../services/matrixBootstrapSupervisor';
import { NoChatForAccountError } from '../../services/matrixBootstrapRetry';
import { clearLoginRecoveryPassword } from '../../services/loginRecoveryHandoff';
import { RecoveryKeySaveReminder } from '../E2EEncryptionSupportBanner/RecoveryKeySaveReminder';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { loginPathForEmailPreferences } from '../../utils/emailPreferencesReturn';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePersonalDisplayHost } from '../../features/personal-display/PersonalDisplayProvider';
import { Routing } from './Routing';
import { AccountSetupGate } from '../twoFactorAuth/AccountSetupGate';
import { PasswordChangeConfirmation } from '../passwordReset/PasswordChangeConfirmation';
import { PasswordChangeConfirmationContext } from '../passwordReset/PasswordChangeConfirmationContext';
import {
	isAccountSetupPending,
	resolveAccountSetupStep
} from '../twoFactorAuth/accountSetupStep';
import {
	UserDataContext,
	hasUserAuthority,
	AUTHORITIES,
	ConsultingTypesContext,
	InformalContext,
	LocaleContext,
	NotificationsContext
} from '../../globalState';
import { apiGetConsultingTypes, apiGetUserData } from '../../api';
import { FETCH_ERRORS } from '../../api/fetchData';
import {
	getErrorCaseForStatus,
	redirectToErrorPage
} from '../error/errorHandling';
import { Loading } from './Loading';
import {
	clearChatStartFailed,
	showChatStartFailed
} from './chatStartFailedPopUp';
import { PostRegistrationHandover } from './registrationLoader/PostRegistrationHandover';
import { canCloseHandover } from './registrationLoader/handoverClose';
import {
	forgetHandoverDepartment,
	readHandoverGroupJoin
} from './registrationLoader/handoverDepartment';
import {
	markHandoverMilestone,
	resetHandoverProgress
} from './registrationLoader/handoverProgress';
import { loadEntryScreens } from './appChunks';
import { useGroupJoinHandoverCopy } from '../groupChat/groupJoinHandoverCopy';
import { POST_REGISTRATION_LOADER_KEY } from '../registration/autoLogin';
import { endLoginHandover, finishLoginHandover } from './loginHandover';
import {
	handleTokenRefresh,
	isTokenRefreshUnavailableError
} from '../auth/auth';
import {
	logout,
	teardownLocalSession,
	teardownPeerLocalSession
} from '../logout/logout';
import { decideForgetDevice } from '../../services/logoutRecoveryKeyReview';
import { LogoutRecoveryKeyDialog } from '../logout/LogoutRecoveryKeyDialog';
import {
	getAppSessionScope,
	observeAppSession
} from '../sessionCookie/observeAppSession';
import './authenticatedApp.styles';
import './navigation.styles';
import { requestPermissions } from '../../utils/notificationHelpers';
import { pruneEndedAppointmentReminders } from '../../api/appointmentReminder';
import { useNotificationPermission } from '../../hooks/useNotificationPermission';
import { useAuthenticatedChatRecovery } from '../../hooks/useAuthenticatedChatRecovery';
import { readGroupInviteJoin } from '../groupChat/waitingAdmission/groupInviteJoinIntent';
import { parseGroupChatInviteId } from '../groupChat/groupChatInviteLink';
import { usePendingGroupChatJoin } from '../../hooks/usePendingGroupChatJoin';
import { useCall } from '../../globalState/provider/CallProvider';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useOneShotSessionFlag } from '../../hooks/useOneShotSessionFlag';
import { E2EEncryptionSupportBanner } from '../E2EEncryptionSupportBanner/E2EEncryptionSupportBanner';
import { KeyBackupRecoveryBoundary } from '../E2EEncryptionSupportBanner/KeyBackupRecoveryPrompt';
import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import { PracticeLayer } from '../../practice/PracticeLayer';
import { ConsultantRequestCenters } from './ConsultantRequestCenters';
import {
	getCurrentAuthSubject,
	getMatrixAccessToken,
	persistMatrixLoginData
} from '../sessionCookie/getMatrixAccessToken';
import { AUTH_SESSION_CHANGE_EVENT } from '../sessionCookie/accessSessionCookie';
import { isLiveChatGuest } from '../../utils/liveChatGuest';
import { withAuthenticatedSessionContext } from './authenticatedMatrixLoginData';
import { AuthenticatedBuildIdentityBoundary } from './BuildIdentity';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { useDisplayFilterStoreBinding } from '../../hooks/useDisplayFilter';
import { useTimelineSettingsStoreBinding } from '../../hooks/useTimelineSettings';
import { useAccountInactivityActivity } from '../../hooks/useAccountInactivityActivity';
import { displayFilterStore } from '../../utils/displayFilter/store';
import {
	clearAuthSession,
	CONSULTANT_LOGIN_BLOCKED_ERROR,
	markConsultantLoginBlocked
} from '../auth/consultantLoginBlock';
import { appConfig } from '../../utils/appConfig';

const START_RETRY_DELAY_MS = 2_000;
const MAX_SERVER_ERRORS_AT_START = 5;

/** Connection lost or timed out: this says nothing about the login. */
const hadNoAnswer = (error: Error) =>
	error.name === 'AbortError' ||
	error.message === FETCH_ERRORS.TIMEOUT ||
	error instanceof TypeError ||
	isTokenRefreshUnavailableError(error);

interface AuthenticatedAppProps {
	onAppReady: Function;
	onLogout: Function;
	/** An authenticated surface outside the counselling app, e.g. a call guest. */
	content?: React.ReactNode;
	loginPath?: string;
}

export const AuthenticatedApp = ({
	onLogout,
	onAppReady,
	content,
	loginPath
}: AuthenticatedAppProps) => {
	const { t: translate } = useTranslation();
	const { releaseToggles } = useAppConfig();
	const { setConsultingTypes } = useContext(ConsultingTypesContext);
	const { userData, setUserData } = useContext(UserDataContext);
	const { locale, setLocale } = useContext(LocaleContext);
	const { setInformal } = useContext(InformalContext);
	const { setNotifications } = useContext(NotificationsContext);
	const callContext = useCall();
	const { matrixClientService, setMatrixClientService } = useMatrixClient();
	useAccountInactivityActivity();
	// #1377: the display-filter store follows the published client (and
	// detaches on logout, before the storage hygiene runs).
	useDisplayFilterStoreBinding();
	useTimelineSettingsStoreBinding();
	useAuthenticatedChatRecovery(matrixClientService, userData);
	const groupJoinSettled = usePendingGroupChatJoin(userData);
	// Ask for notification permission (incoming calls) on the user's first
	// gesture — but only inside the authenticated app. This used to sit at
	// the router root, where the very first click on the LOGIN page popped
	// the browser's permission dialog for anonymous visitors (owner report,
	// 2026-08-19). Withheld until the profile says the account is the counsellor's
	// own: an account that still owes its password or second factor takes no calls,
	// and the dialog would land over the setup gate. Unknown counts as pending here.
	/* UserService#1662: a temporary account is never asked for browser
	   notifications; it may be once it is kept. */
	useNotificationPermission(
		!!userData &&
			!isAccountSetupPending(userData) &&
			!userData.temporaryAccount
	);
	// ADR-042 §5: reminders of appointments that have ended leave the device.
	useEffect(() => {
		pruneEndedAppointmentReminders();
	}, []);
	const mounted = useRef(true);
	const [mountedSession] = useState(getAppSessionScope);
	const [peerExitPath, setPeerExitPath] = useState<string | null>(null);
	const { pending: displayPending } = usePersonalDisplayHost(!peerExitPath);
	const matrixBootstrap = useRef<{
		controller: AbortController;
		subject: string | null;
	} | null>(null);
	useEffect(() => {
		mounted.current = true;
		const onAuthSessionChange = () => {
			const bootstrap = matrixBootstrap.current;
			if (bootstrap && bootstrap.subject !== getCurrentAuthSubject()) {
				bootstrap.controller.abort();
			}
		};
		window.addEventListener(AUTH_SESSION_CHANGE_EVENT, onAuthSessionChange);
		return () => {
			window.removeEventListener(
				AUTH_SESSION_CHANGE_EVENT,
				onAuthSessionChange
			);
			mounted.current = false;
			matrixBootstrap.current?.controller.abort();
			clearLoginRecoveryPassword();
		};
	}, []);

	useEffect(
		() =>
			observeAppSession(() => {
				if (!mounted.current) return;
				mounted.current = false;
				setPeerExitPath(
					loginPath ??
						loginPathForEmailPreferences(
							window.location.pathname + window.location.search
						)
				);
				matrixBootstrap.current?.controller.abort();
				displayFilterStore.detachClient();
				teardownPeerLocalSession();
				setMatrixClientService(null);
				onLogout();
			}, mountedSession),
		[loginPath, mountedSession, onLogout, setMatrixClientService]
	);

	useEffect(() => {
		// The previous authenticated tree has been unmounted before navigation.
		if (peerExitPath) {
			endLoginHandover();
			window.location.replace(peerExitPath);
		}
	}, [peerExitPath]);

	const [appReady, setAppReady] = useState<boolean>(false);
	const [loading, setLoading] = useState<boolean>(true);
	const [passwordChangeStatus, setPasswordChangeStatus] = useState<
		'hidden' | 'signing-out' | 'signed-out'
	>('hidden');
	const showPasswordChangeConfirmation = useCallback(
		(loginPath: string) => {
			if (
				!mounted.current ||
				getAppSessionScope()?.identity !== mountedSession?.identity
			)
				return;
			setPasswordChangeStatus('signing-out');
			void logout(false, loginPath, () => {
				// Revalidation must not mistake this document's sign-out for a peer's.
				mounted.current = false;
				setMatrixClientService(null);
				setPasswordChangeStatus('signed-out');
			});
		},
		[mountedSession, setMatrixClientService]
	);
	/* Every path that ends in `<Navigate to="/login">` below goes through
	   here: the old session is torn down *before* the login form renders,
	   so no provider above the router (notification poller, Matrix client)
	   keeps running on leftover cookies, and the next sign-in starts from a
	   clean Matrix registry instead of inheriting the old device. */
	const abandonSession = useCallback(() => {
		if (!mounted.current) return;
		matrixBootstrap.current?.controller.abort();
		displayFilterStore.detachClient();
		teardownLocalSession();
		setMatrixClientService(null);
		setLoading(false);
	}, [setMatrixClientService]);
	const [userDataRequested, setUserDataRequested] = useState<boolean>(false);
	const serverErrorsAtStart = useRef(0);
	// Freshly-registered askers keep the waiting room they saw before the
	// document load, while the bootstrap below runs (one-shot flag set just
	// before the post-registration redirect, cleared after the first commit).
	const postRegFlagged = useOneShotSessionFlag(POST_REGISTRATION_LOADER_KEY);
	const [showPostRegLoader, setShowPostRegLoader] =
		useState<boolean>(postRegFlagged);
	/* Someone who registered through a group link sees the group's words in
	   the same waiting room, and its button opens the group's entry room
	   instead of an enquiry. It used to get no waiting room at all here —
	   a spinner page, then the group (#1219). The URL keeps `gcid` even when
	   `Registration` did not accept the link, so its decision wins. */
	const [postRegForGroup] = useState(
		() =>
			readHandoverGroupJoin() ??
			Boolean(new URLSearchParams(window.location.search).get('gcid'))
	);
	/* The invite's final form already submitted the join. Keep the shared
	   handover in its preparing state until routing can show the waiting room. */
	const [autoContinueGroupJoin] = useState(() => {
		const invite = new URLSearchParams(window.location.search).get('gcid');
		const chatId = Number(parseGroupChatInviteId(invite)?.seriesId);
		return postRegForGroup && Boolean(readGroupInviteJoin(chatId));
	});
	const groupJoinHandoverCopy = useGroupJoinHandoverCopy(
		autoContinueGroupJoin
	);

	useEffect(() => {
		// CRITICAL: Clear ALL old notifications on app mount (prevents phantom call notifications!)
		setNotifications([]);
	}, [setNotifications]);

	useEffect(() => {
		if (
			!releaseToggles?.enableNewNotifications &&
			userData &&
			!isAccountSetupPending(userData) &&
			hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
		) {
			requestPermissions();
		}
	}, [releaseToggles?.enableNewNotifications, userData]);

	useEffect(() => {
		if (!userDataRequested) {
			setUserDataRequested(true);
			/* Only for the waiting room: the click on its button must land in
			   a screen that is already loaded, so "ready" waits for these too.
			   Started now, in parallel with everything below. */
			const entryScreens = showPostRegLoader
				? loadEntryScreens(postRegForGroup).then(
						() => markHandoverMilestone('screens'),
						() => markHandoverMilestone('screens')
					)
				: Promise.resolve();

			const tryAgain = () => {
				window.setTimeout(() => {
					if (mounted.current) setUserDataRequested(false);
				}, START_RETRY_DELAY_MS);
			};

			handleTokenRefresh(false)
				.then(() => {
					if (!mounted.current) return;
					// Not reloadUserData: that opens the error page at once.
					const handling = [FETCH_ERRORS.CATCH_ALL_WITH_RESPONSE];
					Promise.all([
						apiGetUserData(handling),
						apiGetConsultingTypes(handling)
					])
						.catch((error) => {
							const status =
								error instanceof Response ? error.status : 0;
							const serverError = status >= 500;
							const temporary = serverError
								? ++serverErrorsAtStart.current <
									MAX_SERVER_ERRORS_AT_START
								: hadNoAnswer(error);
							if (temporary) {
								tryAgain();
								return null;
							}
							if (status && mounted.current) {
								redirectToErrorPage(
									getErrorCaseForStatus(status)
								);
							}
							// The login is still good when the server is down.
							if (serverError) return null;
							throw error;
						})
						.then((loaded) => {
							if (!loaded || !mounted.current) return null;
							const [userProfileData, consultingTypes] = loaded;
							setUserData(userProfileData);
							if (
								appConfig.blockConsultantAppLogin &&
								hasUserAuthority(
									AUTHORITIES.CONSULTANT_DEFAULT,
									userProfileData
								)
							) {
								clearAuthSession();
								markConsultantLoginBlocked();
								throw new Error(CONSULTANT_LOGIN_BLOCKED_ERROR);
							}

							// set informal / formal cookie depending on the given userdata
							setInformal(!userProfileData.formalLanguage);
							setConsultingTypes(consultingTypes);

							if (userProfileData.preferredLanguage) {
								setLocale(userProfileData.preferredLanguage);
							}
							markHandoverMilestone('profile');
							return userProfileData;
						})
						.then(async (userProfileData) => {
							if (!userProfileData || !mounted.current) return;
							const controller = new AbortController();
							const subject = getCurrentAuthSubject();
							matrixBootstrap.current = { controller, subject };
							const isCurrent = () =>
								mounted.current &&
								!controller.signal.aborted &&
								getCurrentAuthSubject() === subject;
							const startMatrix = async (
								signal: AbortSignal,
								published: () => void
							) => {
								const isActive = () =>
									!signal.aborted && isCurrent();
								const loginData = await getMatrixAccessToken();
								if (!isActive()) return;
								persistMatrixLoginData(loginData);
								if (!loginData.homeserverUrl) return;
								const { MatrixClientService } = await import(
									'../../services/matrixClientService'
								);
								if (!isActive()) return;
								const clientService = new MatrixClientService();
								// Until publication, logout has no registered client to stop.
								const stopPendingClient = () =>
									clientService.stopAndCleanup();
								signal.addEventListener(
									'abort',
									stopPendingClient,
									{ once: true }
								);
								try {
									await clientService.initializeClient(
										withAuthenticatedSessionContext(
											loginData,
											isLiveChatGuest(userProfileData)
										),
										isActive
									);
								} finally {
									signal.removeEventListener(
										'abort',
										stopPendingClient
									);
								}
								if (!isActive()) {
									clientService.stopAndCleanup();
									return;
								}

								setMatrixClientService(clientService);
								published();
								markHandoverMilestone('chat');
								(window as any).callContext = callContext;

								// Account setup needs the client for key backup. Live
								// events still wait until the account setup is complete.
								if (isAccountSetupPending(userProfileData))
									return;

								const { matrixLiveEventBridge } = await import(
									'../../services/matrixLiveEventBridge'
								);
								if (!isActive()) {
									clientService.stopAndCleanup();
									return;
								}
								const client = clientService.getClient();
								if (!client) {
									throw new Error(
										'Matrix client missing after initialization'
									);
								}
								matrixLiveEventBridge.initialize(client);
								markHandoverMilestone('liveEvents');
							};
							const reportMatrixFailure = (error: unknown) => {
								if (isCurrent()) {
									clearLoginRecoveryPassword();
									console.error(
										'Matrix bootstrap failed; continuing with non-chat features',
										error
									);
									// A call guest's page has its own messages.
									if (
										!content &&
										!(
											error instanceof
											NoChatForAccountError
										)
									) {
										showChatStartFailed(translate);
									}
								}
							};
							// The app stops waiting for chat after 15 s, but a slower
							// start keeps running so sync still begins (#2868). The
							// pending sign-in password has its own expiry and is still
							// needed if a resumed client restores keys.
							clearChatStartFailed();
							const bootstrap = superviseMatrixBootstrap(
								startMatrix,
								{ signal: controller.signal, isCurrent }
							);
							bootstrap.settled.catch(reportMatrixFailure);
							await bootstrap.waited;

							/* Without chat (no homeserver, a failed bootstrap, or a
							   start still running after 15 s) these steps are over,
							   not pending; a late client is published like one
							   after a throttled login. */
							markHandoverMilestone('chat');
							markHandoverMilestone('liveEvents');
							await entryScreens;
							if (mounted.current) setAppReady(true);
						})
						.catch((error) => {
							console.error(
								'Authenticated app bootstrap failed',
								error
							);
							abandonSession();
						});
				})
				.catch((error) => {
					if (isTokenRefreshUnavailableError(error)) {
						tryAgain();
						return;
					}
					abandonSession();
				});
		}
		// callContext is deliberately omitted: the CallProvider context value is
		// recreated on every call-state change and would re-run this bootstrap
		// effect; it is only mirrored to window.callContext here.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		abandonSession,
		locale,
		setConsultingTypes,
		setInformal,
		setLocale,
		setMatrixClientService,
		setUserData,
		userDataRequested
	]);

	useEffect(() => {
		onAppReady();
	}, [appReady]); // eslint-disable-line react-hooks/exhaustive-deps

	/* The login handover screen (#2272) stays up until the app is
	   ready, or until the bootstrap gave up and the login page comes back. */
	useEffect(() => {
		if (appReady) finishLoginHandover();
		else if (!loading) endLoginHandover();
	}, [appReady, loading]);

	const handleLogout = useCallback(async () => {
		// The person may still choose to stay signed in (#1096 D5), so this
		// comes before anything below tears the session down.
		const forgetDevice = await decideForgetDevice();
		if (forgetDevice === 'cancel') return;
		matrixBootstrap.current?.controller.abort();
		// Synchronously, before the async pre-logout handlers and the storage
		// purge: a pending display-filter write must not recreate this user's
		// mirror afterwards (#1377 §7.5). The effect cleanup detaches again.
		displayFilterStore.detachClient();
		onLogout();
		// Logout needs the registered client until it has flushed pending work
		// and stopped that client. Then the React context can release it too.
		void logout(
			true,
			undefined,
			() => setMatrixClientService(null),
			forgetDevice
		);
	}, [onLogout, setMatrixClientService]);

	/* The gate opens itself after SLOW_AFTER_MS as an escape hatch, so the
	   click can land while bootstrap is still in flight. Tearing the handover
	   down then drops the user onto the generic spinner — the one screen the
	   gate exists to spare them. Remember the intent instead and let the
	   effect below close it once routing can actually show the message field;
	   the handover shows its `entering` state in the meantime. */
	const [handoverEntered, setHandoverEntered] = useState(false);

	const handlePostRegLoaderFinish = useCallback(() => {
		setHandoverEntered(true);
	}, []);

	useEffect(() => {
		if (
			canCloseHandover({
				entered: autoContinueGroupJoin || handoverEntered,
				appReady,
				groupJoinSettled
			})
		) {
			setShowPostRegLoader(false);
			resetHandoverProgress();
			forgetHandoverDepartment();
		}
	}, [autoContinueGroupJoin, handoverEntered, appReady, groupJoinSettled]);

	if (peerExitPath) return null;

	// Post-registration: bridge the bootstrap load with the welcome animation,
	// driven by appReady (the real "everything loaded" signal). Falls through to the
	// usual branches on error (loading=false, appReady=false → redirect to login).
	if (showPostRegLoader && (loading || appReady)) {
		/* The same frame and the same fill `Registration` showed before the
		   document load, so the person sees one waiting room (#1219). */
		return (
			<PostRegistrationHandover
				/* After a group link the gate also waits for the assignment,
				   so the click lands in the group's entry room. */
				ready={appReady && groupJoinSettled}
				forcedState={autoContinueGroupJoin ? 'preparing' : undefined}
				onEnter={handlePostRegLoaderFinish}
				copy={postRegForGroup ? groupJoinHandoverCopy : undefined}
				/* The group's entry room is another waiting room: no message
				   field to close onto, its own gate does that. */
				closing={postRegForGroup ? null : undefined}
			/>
		);
	}

	if (appReady && displayPending) return <Loading />;

	if (appReady && (userData || passwordChangeStatus !== 'hidden')) {
		let authenticatedContent: React.ReactNode = null;
		if (userData && passwordChangeStatus !== 'signed-out') {
			// Complete the counsellor's required account setup before showing routing.
			if (resolveAccountSetupStep(userData) !== null) {
				authenticatedContent = (
					<AccountSetupGate onLogout={handleLogout} />
				);
			} else if (content) {
				authenticatedContent = content;
			} else {
				authenticatedContent = (
					<>
						<E2EEncryptionSupportBanner />
						<KeyBackupRecoveryBoundary>
							<RecoveryKeySaveReminder />
							<PracticeLayer>
								<Routing logout={handleLogout} />
							</PracticeLayer>
						</KeyBackupRecoveryBoundary>
						<LogoutRecoveryKeyDialog />
						<M3SnackbarHost />
						{hasUserAuthority(
							AUTHORITIES.CONSULTANT_DEFAULT,
							userData
						) && <ConsultantRequestCenters />}
					</>
				);
			}
		}

		return (
			<PasswordChangeConfirmationContext.Provider
				value={showPasswordChangeConfirmation}
			>
				{authenticatedContent !== null && (
					<AuthenticatedBuildIdentityBoundary>
						{authenticatedContent}
					</AuthenticatedBuildIdentityBoundary>
				)}
				{/* This confirmation survives the local sign-out that removes the form. */}
				{passwordChangeStatus !== 'hidden' && (
					<PasswordChangeConfirmation />
				)}
			</PasswordChangeConfirmationContext.Provider>
		);
	} else if (loading) {
		return <Loading />;
	}

	return (
		<Navigate
			to={
				loginPath ??
				loginPathForEmailPreferences(
					window.location.pathname + window.location.search
				)
			}
			replace
		/>
	);
};
