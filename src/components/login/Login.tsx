import '../../polyfill';
import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { endpoints } from '../../resources/scripts/endpoints';
import { Button, BUTTON_TYPES, ButtonItem } from '../button/Button';
import { autoLogin, redirectToApp } from '../registration/autoLogin';
import {
	beginLoginHandover,
	captureLoginCurtain,
	settleLoginStage,
	endLoginHandover,
	persistLoginHandover,
	rememberLoginHandoverScheme
} from '../app/loginHandover';
import {
	useLoginMatrixFeedback,
	warmLoginMatrix
} from '../app/useLoginMatrixFeedback';
import { LOGIN_STEPS, loginStepKey, useLoginSteps } from './loginSteps';
import { LoginStepWord } from './LoginStepWord';
import { holdScroll } from './holdScroll';
import { prefetchAppChunks, warmCryptoEngine } from '../app/appChunks';
import { readLastOpenSession } from '../../utils/lastOpenSession';
import {
	clearAuthSession,
	CONSULTANT_LOGIN_BLOCKED_ERROR,
	consumeConsultantLoginBlocked,
	isConsultantAccessToken
} from '../auth/consultantLoginBlock';
import { appConfig } from '../../utils/appConfig';
import { Text } from '../text/Text';
import { AccountRestoreOffer } from './AccountRestoreOffer';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined';
import { ReactComponent as LockIcon } from '../../resources/img/icons/lock.svg';
import { ReactComponent as VerifiedIcon } from '../../resources/img/icons/verified.svg';
import { ReactComponent as ShowPasswordIcon } from '../../resources/img/icons/eye.svg';
import { ReactComponent as HidePasswordIcon } from '../../resources/img/icons/eye-closed.svg';
import { StageLayout } from '../stageLayout/StageLayout';
import { LoginSecurityExplainer } from './LoginSecurityExplainer';
import { apiGetUserData, FETCH_ERRORS } from '../../api';
import {
	OTP_LENGTH,
	TWO_FACTOR_TYPES,
	TwoFactorType
} from '../twoFactorAuth/twoFactorAuthConstants';
import clsx from 'clsx';
import {
	AUTHORITIES,
	hasUserAuthority,
	TenantContext,
	UserDataContext,
	LocaleContext
} from '../../globalState';
import { UserDataInterface } from '../../globalState/interfaces';
import { getChosenLocale } from '../../globalState/provider/LocaleProvider';
import '../../resources/styles/styles';
import './login.styles';
import useIsFirstVisit from '../../utils/useIsFirstVisit';
import { VALIDITY_INVALID } from '../registration/registrationHelpers';
import { buildRegistrationLink } from './groupChatRegistrationLink';
import { groupAppointmentRedirect } from './groupAppointmentRedirect';
import { resolveExistingSession } from './existingSessionLookup';
import { useGroupInviteEntryRedirect } from '../registration/groupInviteEntry/useGroupInviteEntryRedirect';
import {
	describeLoginTransport,
	EmailCodeResendResult,
	LOGIN_ERROR_KEYS,
	LoginErrorResolution,
	resolveEmailCodeResend,
	resolveLoginError
} from './loginErrorResolution';
import { recordLoginFailure } from '../../utils/observability/loginFailureTracker';
import { TwoFactorAuthResendMail } from '../twoFactorAuth/TwoFactorAuthResendMail';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../hooks/useAppConfig';
import {
	deleteCookieByName,
	getValueFromCookie,
	setValueInCookie
} from '../sessionCookie/accessSessionCookie';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { apiRequestMagicLinkLogin } from '../../api/apiRequestMagicLinkLogin';
import { apiConsumeMagicLinkLogin } from '../../api/apiConsumeMagicLinkLogin';
import { startTwoFactorRecommendationSignIn } from '../../services/twoFactorRecommendationState';
import { useSearchParam } from '../../hooks/useSearchParams';
import { normalizeLinkAgencyId } from '../../utils/linkAgencyId';
import {
	LOGIN_NOTICE_PARAM,
	isTemporaryAccountDeletedNotice
} from './temporaryAccountDeletedNotice';
import { getTenantSettings } from '../../utils/tenantSettingsHelper';
import { translateWithFallback } from '../../utils/translationFallback';
import { budibaseLogout } from '../budibase/budibaseLogout';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { UrlParamsContext } from '../../globalState/provider/UrlParamsProvider';
import { signInGrant } from '../auth/signInGrant';
import {
	Box,
	Button as MuiButton,
	IconButton,
	InputAdornment
} from '@mui/material';
import { OrisoTextField } from '../form/OrisoTextField';
import {
	clearAccountCreatedLogin,
	readAccountCreatedLogin
} from '../registration/accountCreatedLogin';
import { orisoInputColors } from '../form/orisoInputDesign';

// The same run four times: wider than the button, and the strip loops at
// half its width without a seam.
const BUTTON_SIGNS = '7K#a=Q2x/Ld8+Ns0e%'.repeat(4);

/**
 * "Zu den Beratungsthemen" inside the sheet (2e): the secondary next to the
 * primary "Anmelden", same 48 px height and pill radius.
 */
const registrationSheetButtonSx = {
	'minHeight': '48px',
	'borderRadius': '999px',
	'fontSize': '16px',
	'fontWeight': 700,
	'lineHeight': 1.2,
	'textTransform': 'none',
	'color': 'var(--m3-primary, #a5000a)',
	'borderColor': 'var(--m3-outline-variant, #c4c7c8)',
	'&:hover': {
		borderColor: 'var(--m3-primary, #a5000a)',
		backgroundColor: 'var(--m3-primary-container, #ffdad5)'
	}
} as const;

type LoginFieldLabelState = typeof VALIDITY_INVALID | null;

export const Login = () => {
	type LoginMethod = 'password' | 'magicLink';
	const settings = useAppConfig();
	const { t: translate } = useTranslation();
	const navigate = useNavigate();

	const { locale, initLocale } = useContext(LocaleContext);
	const { tenant } = useContext(TenantContext);
	const { reloadUserData } = useContext(UserDataContext);
	/* Started the moment the credentials are accepted, in parallel with the
	   Matrix token; postLogin picks it up instead of asking a second time. */
	const earlyUserDataRef = useRef<Promise<UserDataInterface> | null>(null);
	/* Set once postLogin hands over to the app with a document load: from
	   then on the handover screen must stay until the page is gone. */
	const leavingForAppRef = useRef(false);
	const { Stage } = useContext(GlobalComponentContext);
	const gcid = useSearchParam<string>('gcid');
	const appointmentSeriesId = useSearchParam<string>('seriesId');
	const returnTo = useSearchParam<string>('returnTo');
	const guestAccountWasDeleted = isTemporaryAccountDeletedNotice(
		useSearchParam<string>(LOGIN_NOTICE_PARAM)
	);
	const inviteAgencyId = normalizeLinkAgencyId(useSearchParam<string>('aid'));
	const openingGroupInviteEntry = useGroupInviteEntryRedirect();
	const registrationUrl = buildRegistrationLink(
		settings.urls.toRegistration,
		gcid,
		inviteAgencyId
	);
	const magicToken = useSearchParam<string>('magicToken');
	const isFirstVisit = useIsFirstVisit();

	const loginButton: ButtonItem = {
		label: translate('login.button.label'),
		type: BUTTON_TYPES.PRIMARY
	};

	const hasTenant = tenant != null;

	const { consultant, loaded: isReady } = useContext(UrlParamsContext);
	const [labelState, setLabelState] = useState<LoginFieldLabelState>(null);
	const [activeLoginMethod] = useState<LoginMethod>('password');
	/* Set when a registration created the account but could not log it in
	   and sent the person here (#1533): they are told so, and the User-ID
	   they just chose is already filled in. Read once, on the first render. */
	const [accountCreatedLogin] = useState(readAccountCreatedLogin);
	const [username, setUsername] = useState<string>(
		() => accountCreatedLogin?.username ?? ''
	);
	const [password, setPassword] = useState<string>('');
	const passwordInputRef = useRef<HTMLInputElement>(null);
	const [isPasswordVisible, setIsPasswordVisible] = useState(false);
	const [magicLinkUsername, setMagicLinkUsername] = useState<string>('');
	const [isButtonDisabled, setIsButtonDisabled] = useState<boolean>(
		username.length > 0 && password.length > 0
	);
	const [otp, setOtp] = useState<string>('');
	const [isOtpRequired, setIsOtpRequired] = useState<boolean>(false);
	const [twoFactorType, setTwoFactorType] = useState<TwoFactorType>(
		TWO_FACTOR_TYPES.NONE
	);
	const [showLoginError, setShowLoginError] = useState<string>('');
	/* #3064: the last login was refused because the account is deleted. The
	   person may have deleted it themselves and can then take that back. The
	   offer belongs to the user name and password it was made for: typing
	   another one takes it away. */
	const [accountRestoreFor, setAccountRestoreFor] = useState<{
		attempt: number;
		username: string;
		password: string;
	} | null>(null);
	const offerAccountRestore =
		accountRestoreFor?.username === username &&
		accountRestoreFor?.password === password;
	const [showMagicLinkError, setShowMagicLinkError] = useState<string>('');
	const [magicLinkSentToUsername, setMagicLinkSentToUsername] =
		useState<string>('');
	const [isRequestInProgress, setIsRequestInProgress] =
		useState<boolean>(false);
	// A late response must never take ownership from a restored or retried form.
	const loginAttemptRef = useRef(0);
	const loginFormRef = useRef<HTMLDivElement>(null);
	const [showFeedback, setShowFeedback] = useState(false);
	const restoreInputFocus = useRef(false);
	const matrixRunning = useLoginMatrixFeedback(loginFormRef, showFeedback);
	// How far the sign-in has really got (see `LOGIN_STEPS`).
	const [stepReached, setStepReached] = useState(0);
	const step = useLoginSteps(showFeedback, stepReached);
	const stepWord =
		step >= 0 ? String(translate(loginStepKey(LOGIN_STEPS[step]))) : '';
	const gathering = step >= 0;

	// The 2FA step: while the code is entered, the app's code downloads
	// (#2774). Only the download: running anything here would make typing
	// the code stutter on slow phones.
	useEffect(() => {
		if (isOtpRequired) prefetchAppChunks();
	}, [isOtpRequired]);

	const releaseScrollRef = useRef<(() => void) | null>(null);
	useEffect(() => {
		if (showFeedback) return;
		releaseScrollRef.current?.();
		releaseScrollRef.current = null;
	}, [showFeedback]);
	useEffect(() => () => releaseScrollRef.current?.(), []);

	useEffect(() => {
		if (showFeedback || !restoreInputFocus.current) return;
		restoreInputFocus.current = false;
		const input = loginFormRef.current?.querySelector<HTMLInputElement>(
			isOtpRequired ? '#otp' : '#passwordInput'
		);
		input?.focus({ preventScroll: true });
	}, [showFeedback, isOtpRequired]);

	useEffect(() => {
		const restoreLogin = (event: PageTransitionEvent) => {
			if (!event.persisted) return;
			loginAttemptRef.current += 1;
			earlyUserDataRef.current = null;
			leavingForAppRef.current = false;
			setShowFeedback(false);
			setIsRequestInProgress(false);
			// The offer belonged to the attempt that just ended (#3064).
			setAccountRestoreFor(null);
		};
		window.addEventListener('pageshow', restoreLogin);
		return () => window.removeEventListener('pageshow', restoreLogin);
	}, []);

	const existingSessionLookupRef = useRef(0);
	const [isMagicTokenLoginAttempted, setIsMagicTokenLoginAttempted] =
		useState<boolean>(false);
	const [isSecurityExplainerOpen, setIsSecurityExplainerOpen] =
		useState<boolean>(false);
	const securityTeaserRef = useRef<HTMLButtonElement>(null);
	const securityPaneRef = useRef<HTMLDivElement>(null);
	const wasSecurityExplainerOpen = useRef(false);
	const { featureToolsEnabled } = getTenantSettings();

	// Recover focus if the slide drops it, without overriding a user's next Tab.
	useEffect(() => {
		if (isSecurityExplainerOpen === wasSecurityExplainerOpen.current) {
			return;
		}
		wasSecurityExplainerOpen.current = isSecurityExplainerOpen;

		const target = isSecurityExplainerOpen
			? securityPaneRef.current?.querySelector<HTMLAnchorElement>(
					'a[href]'
				)
			: securityTeaserRef.current;
		if (!target) return;
		target.focus({ preventScroll: true });
		const pane = target.closest('.loginForm__pane');
		const pending = pane?.getAnimations?.() ?? [];
		let cancelled = false;
		void Promise.allSettled(
			pending.map((animation) => animation.finished)
		).then(() => {
			if (!cancelled && document.activeElement === document.body) {
				target.focus({ preventScroll: true });
			}
		});
		return () => {
			cancelled = true;
		};
	}, [isSecurityExplainerOpen]);

	useEffect(() => {
		/* One visit's worth: a reload or a later visit must not repeat it. */
		clearAccountCreatedLogin();
		if (accountCreatedLogin) {
			passwordInputRef.current?.focus();
		}
	}, [accountCreatedLogin]);

	useEffect(() => {
		setShowLoginError('');
		setShowMagicLinkError('');
		setLabelState(null);
		if (
			(!isOtpRequired && username && password) ||
			(isOtpRequired && username && password && otp)
		) {
			setIsButtonDisabled(false);
		} else {
			setIsButtonDisabled(true);
		}
	}, [username, password, otp, isOtpRequired]);

	useEffect(() => {
		setOtp('');
		setIsOtpRequired(false);
		setTwoFactorType(TWO_FACTOR_TYPES.NONE);
	}, [username]);

	useEffect(() => {
		if (!gcid && featureToolsEnabled) {
			budibaseLogout().catch(() => null);
		}
	}, [featureToolsEnabled, gcid]);

	// Every e-mail challenge from a password submit mailed a code; the resend
	// link restarts its wait for it (keyed by `id`). #1338
	const [emailCodeChallenge, setEmailCodeChallenge] = useState<{
		id: number;
		resendAvailableInSeconds?: number;
		/** No new mail went out: the limit is reached, the last code works. */
		limitReached?: boolean;
	}>({ id: 0 });

	const handleUsernameChange = (event) => {
		// Typing the name is the earliest sign of a sign-in: fetch the app's
		// code now, at the lowest priority, without running it (#2774).
		prefetchAppChunks();
		setAccountRestoreFor(null);
		setUsername(event.target.value);
		setShowMagicLinkError('');
		setMagicLinkSentToUsername('');
	};

	const handlePasswordChange = (event) => {
		setAccountRestoreFor(null);
		setPassword(event.target.value);
	};

	const handleMagicLinkUsernameChange = (event) => {
		setMagicLinkUsername(event.target.value);
		setShowMagicLinkError('');
		setMagicLinkSentToUsername('');
	};

	const handleOtpChange = (event) => {
		setOtp(event.target.value);
	};

	const showConsultantLoginBlockedError = useCallback(() => {
		setShowLoginError(translate('login.warning.failed.consultantBlocked'));
		setLabelState(VALIDITY_INVALID);
	}, [translate]);

	useEffect(() => {
		const lookupId = ++existingSessionLookupRef.current;
		// An appointment link is read-only. Unlike gcid, it must never ASSIGN a group.
		if ((gcid || appointmentSeriesId) && getValueFromCookie('keycloak')) {
			void resolveExistingSession({
				load: () => apiGetUserData([FETCH_ERRORS.CATCH_ALL]),
				isCurrent: () => existingSessionLookupRef.current === lookupId,
				onResolved: (freshUserData) => {
					if (
						appConfig.blockConsultantAppLogin &&
						hasUserAuthority(
							AUTHORITIES.CONSULTANT_DEFAULT,
							freshUserData
						)
					) {
						clearAuthSession();
						showConsultantLoginBlockedError();
						return;
					}
					const appointment = groupAppointmentRedirect(
						appointmentSeriesId,
						freshUserData
					);
					if (appointment) {
						// Entering the authenticated app is a cold document load.
						redirectToApp(undefined, appointment);
					} else if (gcid) {
						redirectToApp(gcid, { returnTo });
					}
				},
				onFailure: () => {
					if (appointmentSeriesId) {
						setShowLoginError(
							translate(LOGIN_ERROR_KEYS.UNAVAILABLE)
						);
					}
				}
			});
		}
		return () => {
			if (existingSessionLookupRef.current === lookupId) {
				existingSessionLookupRef.current += 1;
			}
		};
	}, [
		appointmentSeriesId,
		gcid,
		returnTo,
		showConsultantLoginBlockedError,
		translate
	]);

	useEffect(() => {
		if (consumeConsultantLoginBlocked()) {
			showConsultantLoginBlockedError();
		}
	}, [showConsultantLoginBlockedError]);

	useEffect(() => {
		deleteCookieByName('tenantId');
	}, []);

	const postLogin = useCallback(
		(isCurrent: () => boolean) =>
			(
				(() => {
					const early = earlyUserDataRef.current;
					earlyUserDataRef.current = null;
					return early ?? reloadUserData();
				})() as Promise<UserDataInterface>
			).then(async (userData: UserDataInterface) => {
				if (!isCurrent()) return;
				// A language the person chose on the login screen wins over the
				// stored profile language, which the app applies after the
				// redirect. A choice that equals the browser default counts too
				// (#1844); a merely detected language never overwrites the profile.
				const chosenOnScreen =
					locale !== initLocale || getChosenLocale() === locale;
				let patchedUserData = {};
				if (
					locale &&
					chosenOnScreen &&
					userData.preferredLanguage !== locale
				) {
					patchedUserData['preferredLanguage'] = locale;
				}

				if (
					appConfig.blockConsultantAppLogin &&
					hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
				) {
					clearAuthSession();
					showConsultantLoginBlockedError();
					throw new Error(CONSULTANT_LOGIN_BLOCKED_ERROR);
				}

				if (Object.keys(patchedUserData).length > 0) {
					await apiPatchUserData(patchedUserData).catch((error) => {
						// Not reported: the failure is ignored here.
					});
					if (!isCurrent()) return;
					await reloadUserData().catch((error) => {
						// Not reported: the failure is ignored here.
					});
				}

				if (!isCurrent()) return;
				const appointment = groupAppointmentRedirect(
					appointmentSeriesId,
					userData
				);
				if (appointment) {
					leavingForAppRef.current = true;
					persistLoginHandover();
					return redirectToApp(undefined, appointment);
				}

				if (
					!consultant ||
					!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)
				) {
					// #1193 Job 3: counsellors resume the session they last had open.
					const restorePath = hasUserAuthority(
						AUTHORITIES.CONSULTANT_DEFAULT,
						userData
					)
						? readLastOpenSession(userData.userId)
						: null;
					/* #1402: hand over with a document load, not a
					   client-side navigate. `navigate` swaps the route under
					   a React transition, so React keeps the *login screen*
					   painted while the lazy AuthenticatedApp chunk resolves
					   -- and when that handover does not complete, the URL
					   reads /app while the login form is still on screen, with
					   a perfectly valid session behind it. That is the bug
					   users work around by reloading. Registration keeps its
					   client-side nav; it has a handover animation to cover
					   the gap, and login does not. */
					leavingForAppRef.current = true;
					persistLoginHandover();
					return redirectToApp(gcid, { restorePath, returnTo });
				}
			}),
		[
			reloadUserData,
			appointmentSeriesId,
			locale,
			initLocale,
			consultant,
			gcid,
			returnTo,
			showConsultantLoginBlockedError
		]
	);

	useEffect(() => {
		if (!magicToken || isMagicTokenLoginAttempted) {
			return;
		}

		setIsMagicTokenLoginAttempted(true);
		existingSessionLookupRef.current += 1;
		setIsRequestInProgress(true);
		setShowLoginError('');
		setShowMagicLinkError('');

		const currentUrl = new URL(window.location.href);
		currentUrl.searchParams.delete('magicToken');
		window.history.replaceState(
			{},
			document.title,
			currentUrl.pathname + currentUrl.search + currentUrl.hash
		);

		const attempt = ++loginAttemptRef.current;
		const grant = signInGrant(() => attempt === loginAttemptRef.current);
		apiConsumeMagicLinkLogin(magicToken)
			.then(async (tokenResponse) => {
				if (!grant.isCurrent()) return;
				if (
					appConfig.blockConsultantAppLogin &&
					isConsultantAccessToken(tokenResponse.access_token)
				) {
					clearAuthSession();
					throw new Error(CONSULTANT_LOGIN_BLOCKED_ERROR);
				}

				if (!(await grant.accept(tokenResponse))) return;
				// ADR-047: like autoLogin, a new sign-in is the "later visit".
				startTwoFactorRecommendationSignIn();
				// Magic-token login is complete once tokens are set.
				// Continue directly into authenticated app bootstrap.
				return postLogin(grant.isCurrent);
			})
			.catch((error) => {
				setShowLoginError(
					translate('login.warning.failed.unauthorized.text')
				);
			})
			.finally(() => {
				setIsRequestInProgress(false);
			});
	}, [magicToken, isMagicTokenLoginAttempted, postLogin, translate, gcid]);

	/**
	 * `resendCode` is the "send new code" link: the same grant without a code.
	 * Its outage and rate-limit messages appear at the link, not in the form.
	 */
	const tryLogin = (
		otp?: string,
		purpose: 'submit' | 'resendCode' = 'submit'
	): Promise<LoginErrorResolution | null> => {
		existingSessionLookupRef.current += 1;
		setIsRequestInProgress(true);
		loginAttemptRef.current += 1;
		const attempt = loginAttemptRef.current;
		if (purpose === 'submit') {
			// Before the form turns inert: React's focus restore on the
			// disabled button must not scroll the page away (#2774).
			if (!releaseScrollRef.current && loginFormRef.current)
				releaseScrollRef.current = holdScroll(loginFormRef.current);
			// The first visit's stage slide ends now, so the form stands in
			// its final place while the signs run (#2774).
			settleLoginStage(loginFormRef.current?.closest('.stageLayout'));
			setShowFeedback(true);
			// Sent over the encrypted connection; Keycloak checks it next.
			setStepReached(1);
			restoreInputFocus.current = true;
		}
		const isLatestAttempt = () => attempt === loginAttemptRef.current;
		let ownsSignIn = isLatestAttempt;
		setAccountRestoreFor(null);
		const handleAutoLoginFailure = (
			error: unknown
		): LoginErrorResolution | null => {
			if (!isLatestAttempt()) {
				return null;
			}
			// autoLogin itself refuses a consultant token while the consultant
			// block is on: that has its own message and is not a login failure.
			if (
				(error as Error | null)?.message ===
				CONSULTANT_LOGIN_BLOCKED_ERROR
			) {
				showConsultantLoginBlockedError();
				return null;
			}

			const resolution = resolveLoginError(
				error as Parameters<typeof resolveLoginError>[0],
				Boolean(otp)
			);

			// Only terminal failures count; the OTP challenge is the normal
			// second step of a login whose password was accepted.
			setAccountRestoreFor(
				resolution.kind === 'message' &&
					resolution.outcome === 'account_disabled'
					? { attempt, username, password }
					: null
			);
			if (resolution.kind === 'message') {
				recordLoginFailure({
					outcome: resolution.outcome,
					transport: describeLoginTransport(
						error as Parameters<typeof describeLoginTransport>[0]
					),
					// The resend-mail path retries without a code while the OTP
					// step is active; the stage is the step, not the payload.
					stage: isOtpRequired || otp ? 'otp' : 'password'
				});
				const isShownAtResendLink =
					purpose === 'resendCode' &&
					(resolution.outcome === 'unavailable' ||
						resolution.outcome === 'rate_limited');
				if (!isShownAtResendLink) {
					// A refusal that named its wait says so, in the languages
					// that have that sentence; the others keep the untimed one.
					setShowLoginError(
						resolution.preciseMessage
							? translateWithFallback(
									translate,
									resolution.preciseMessage.key,
									translate(resolution.messageKey) as string,
									resolution.preciseMessage.values
								)
							: translate(resolution.messageKey)
					);
					// Only a credential problem marks the fields; an outage,
					// a rate limit or an unfinished account setup is not the
					// user's input being wrong, and must not leave a stale
					// mark behind.
					setLabelState(
						resolution.outcome === 'unavailable' ||
							resolution.outcome === 'rate_limited' ||
							resolution.outcome === 'setup_incomplete'
							? null
							: VALIDITY_INVALID
					);
				}
			} else if (resolution.kind === 'otpRequired') {
				setTwoFactorType(resolution.otpType);
				setIsOtpRequired(true);
				if (resolution.codeLimitReached) {
					recordLoginFailure({
						outcome: 'rate_limited',
						transport: describeLoginTransport(
							error as Parameters<
								typeof describeLoginTransport
							>[0]
						),
						stage: isOtpRequired || otp ? 'otp' : 'password'
					});
				}
				if (purpose === 'submit') {
					setEmailCodeChallenge((previous) => ({
						id: previous.id + 1,
						resendAvailableInSeconds:
							resolution.resendAvailableInSeconds,
						limitReached: resolution.codeLimitReached
					}));
				}
			}
			return resolution;
		};

		return (
			autoLogin({
				username: username,
				password: password,
				tenantData: tenant,
				isCurrentAttempt: isLatestAttempt,
				...(otp ? { otp } : {}),
				onCredentialsAccepted: () => {
					if (!isLatestAttempt()) return;
					// Profile and locale requests may outlive the Matrix login.
					ownsSignIn = signInGrant(isLatestAttempt).isCurrent;
					setStepReached(2);
					/* One calm screen from here until the app is ready,
					   instead of the login page flickering underneath the
					   tenant switch, the Matrix token and the user data. */
					leavingForAppRef.current = false;
					const stage =
						loginFormRef.current?.closest<HTMLElement>(
							'.stageLayout'
						);
					if (stage) {
						setShowFeedback(true);
						beginLoginHandover({
							curtain: captureLoginCurtain(stage)
						});
					} else {
						beginLoginHandover();
					}
					// The app's code and crypto engine download meanwhile,
					// unless typing the name already started that (#2774).
					prefetchAppChunks();
					warmCryptoEngine();
					// The app opens in the person's own colour scheme.
					rememberLoginHandoverScheme();
					const early = reloadUserData();
					early.catch(() => undefined);
					earlyUserDataRef.current = early;
				},
				onChatKeysReady: () => {
					if (isLatestAttempt()) setStepReached(3);
				}
			})
				// Two rejection paths on purpose: only `autoLogin` failures are
				// login failures. `postLogin` reports its own problems (e.g. the
				// consultant-blocked message) before it throws, and those must
				// neither be overwritten nor counted.
				.then(
					(result) => {
						if (!isLatestAttempt()) return null;
						if (result === false || !ownsSignIn()) {
							earlyUserDataRef.current = null;
							endLoginHandover();
							return null;
						}
						setStepReached(4);
						return postLogin(ownsSignIn)
							.catch((error: unknown) => {
								// The consultant block shows its own message before it
								// throws; anything else (e.g. the user-data reload
								// failing after a successful token) would otherwise
								// leave the form silent. Not a login failure, so it is
								// not counted.
								if (isLatestAttempt()) {
									leavingForAppRef.current = false;
								}
								if (
									isLatestAttempt() &&
									(error as Error | null)?.message !==
										CONSULTANT_LOGIN_BLOCKED_ERROR
								) {
									setShowLoginError(
										translate(LOGIN_ERROR_KEYS.UNAVAILABLE)
									);
								}
							})
							.then(() => {
								// Still here: the form has something to say.
								if (
									isLatestAttempt() &&
									!leavingForAppRef.current
								) {
									earlyUserDataRef.current = null;
									endLoginHandover();
								}
								return null;
							});
					},
					(error: unknown) => {
						// A newer attempt owns the screen and its user data.
						if (!isLatestAttempt()) return null;
						earlyUserDataRef.current = null;
						endLoginHandover();
						return handleAutoLoginFailure(error);
					}
				)
				.finally(() => {
					if (isLatestAttempt()) {
						if (!leavingForAppRef.current) setShowFeedback(false);
						setIsRequestInProgress(false);
					}
				})
		);
	};

	const handleLogin = () => {
		if (
			isRequestInProgress ||
			!username ||
			!password ||
			(isOtpRequired && !otp)
		) {
			return;
		}
		void tryLogin(otp);
	};

	/* #3064: the deletion is taken back and the login is on again. Log in
	   without the code used for the restore: an account with a second factor
	   is asked for a fresh one, as on any login. The code field closes until
	   that login asks for it, so a login that fails on the way (network,
	   server) can simply be sent again. */
	const handleAccountRestored = () => {
		setAccountRestoreFor(null);
		setShowLoginError('');
		setOtp('');
		setIsOtpRequired(false);
		setTwoFactorType(TWO_FACTOR_TYPES.NONE);
		void tryLogin();
	};

	const requestNewEmailCode = (): Promise<EmailCodeResendResult> =>
		tryLogin(undefined, 'resendCode').then(resolveEmailCodeResend);

	const handleMagicLinkLogin = async () => {
		const normalizedUsername = magicLinkUsername?.trim().toLowerCase();
		if (!normalizedUsername) {
			setShowMagicLinkError(
				translate('login.magicLink.usernameRequired')
			);
			return;
		}
		if (isRequestInProgress) {
			return;
		}
		setIsRequestInProgress(true);
		setShowMagicLinkError('');
		try {
			await apiRequestMagicLinkLogin(normalizedUsername);
			setValueInCookie(
				'KEYCLOAK_LOCALE',
				locale,
				endpoints.loginResetPasswordLink
					.split('/')
					.slice(0, -1)
					.join('/')
			);
			setMagicLinkSentToUsername(normalizedUsername);
		} catch (error) {
			if (
				error instanceof Error &&
				error.message === FETCH_ERRORS.FORBIDDEN
			) {
				setShowMagicLinkError(translate('login.magicLink.notEnabled'));
			} else {
				setShowMagicLinkError(
					translate('login.warning.failed.unauthorized.text')
				);
			}
		} finally {
			setIsRequestInProgress(false);
		}
	};

	const handleKeyUp = (e) => {
		if (e.key === 'Enter') {
			if (activeLoginMethod === 'magicLink') {
				handleMagicLinkLogin();
				return;
			}
			handleLogin();
		}
	};

	const onPasswordResetClick = () => {
		navigate('/password-reset');
	};

	if (openingGroupInviteEntry) {
		return null;
	}

	return (
		<>
			{showFeedback && (
				<span
					role="status"
					className={
						matrixRunning || stepWord
							? 'sr-only'
							: 'loginForm__wait'
					}
				>
					{stepWord || translate('app.wait')}
				</span>
			)}
			<StageLayout
				className="stageLayout--brandedArtwork"
				inert={showFeedback}
				stage={
					<Stage
						hasAnimation={isFirstVisit}
						isReady={isReady}
						claim={tenant?.content?.claim}
					/>
				}
				mobileClaim={tenant?.content?.claim}
				mobileHero="branding"
				showLegalLinks
				showRegistrationLink={hasTenant}
				registrationUrl={registrationUrl}
			>
				<div
					ref={loginFormRef}
					onFocusCapture={warmLoginMatrix}
					className={clsx('loginForm', {
						'loginForm--securityOpen': isSecurityExplainerOpen
					})}
				>
					<div
						className="loginForm__inner loginForm__pane loginForm__pane--login"
						aria-hidden={isSecurityExplainerOpen}
						inert={isSecurityExplainerOpen || showFeedback}
					>
						<div className="loginForm__headline">
							<h2>
								<span>{translate('login.headline')}</span>
								{stepWord && (
									<LoginStepWord
										key={stepWord}
										text={stepWord}
										lead={step === 0}
									/>
								)}
							</h2>
						</div>
						{accountCreatedLogin && (
							<div
								role="status"
								className="loginForm__notice"
								data-cy="login-account-created"
							>
								<Text
									text={translate(
										'registration.accountCreated.login'
									)}
									type="infoSmall"
								/>
							</div>
						)}

						<div className="loginForm__fields">
							{activeLoginMethod === 'magicLink' &&
							magicLinkSentToUsername ? (
								<Text
									className="loginForm__magicLinkInfo"
									text={translate(
										'login.magicLink.sentInfo',
										{
											username: magicLinkSentToUsername
										}
									)}
									type="infoSmall"
								/>
							) : (
								<OrisoTextField
									id={
										activeLoginMethod === 'password'
											? 'username'
											: 'magicLinkUsername'
									}
									name={
										activeLoginMethod === 'password'
											? 'username'
											: 'magicLinkUsername'
									}
									type="text"
									value={
										activeLoginMethod === 'password'
											? username
											: magicLinkUsername
									}
									onChange={
										activeLoginMethod === 'password'
											? handleUsernameChange
											: handleMagicLinkUsernameChange
									}
									onKeyUp={handleKeyUp}
									label={
										<span>
											{activeLoginMethod === 'password'
												? translate('login.user.label')
												: translate(
														'login.magicLink.usernameLabel'
													)}
										</span>
									}
									error={
										activeLoginMethod === 'password' &&
										labelState === VALIDITY_INVALID
									}
									fullWidth
									autoComplete="username"
									inputProps={{
										'aria-label':
											activeLoginMethod === 'password'
												? translate('login.user.label')
												: translate(
														'login.magicLink.usernameLabel'
													)
									}}
									InputProps={{
										startAdornment: (
											<InputAdornment position="start">
												<PersonOutlineIcon
													aria-hidden
													sx={{
														color: orisoInputColors.onSurfaceVariant
													}}
												/>
											</InputAdornment>
										)
									}}
									sx={{ mb: '20px' }}
								/>
							)}
							{activeLoginMethod === 'password' && (
								<>
									<OrisoTextField
										id="passwordInput"
										name="password"
										type={
											isPasswordVisible
												? 'text'
												: 'password'
										}
										value={password}
										onChange={handlePasswordChange}
										onKeyUp={handleKeyUp}
										label={
											<span>
												{translate(
													'login.password.label'
												)}
											</span>
										}
										error={labelState === VALIDITY_INVALID}
										fullWidth
										autoComplete="current-password"
										inputRef={passwordInputRef}
										inputProps={{
											'aria-label': translate(
												'login.password.label'
											)
										}}
										InputProps={{
											startAdornment: (
												<InputAdornment position="start">
													<VpnKeyOutlinedIcon
														aria-hidden
														sx={{
															color: orisoInputColors.onSurfaceVariant
														}}
													/>
												</InputAdornment>
											),
											endAdornment: (
												<InputAdornment position="end">
													<IconButton
														type="button"
														onMouseDown={(event) =>
															event.preventDefault()
														}
														onClick={() => {
															setIsPasswordVisible(
																(isVisible) =>
																	!isVisible
															);
															window.requestAnimationFrame(
																() =>
																	passwordInputRef.current?.focus()
															);
														}}
														edge="end"
														aria-label={translate(
															isPasswordVisible
																? 'login.password.hide'
																: 'login.password.show'
														)}
														title={translate(
															isPasswordVisible
																? 'login.password.hide'
																: 'login.password.show'
														)}
													>
														{isPasswordVisible ? (
															<HidePasswordIcon
																color={
																	orisoInputColors.onSurfaceVariant
																}
															/>
														) : (
															<ShowPasswordIcon
																color={
																	orisoInputColors.onSurfaceVariant
																}
															/>
														)}
													</IconButton>
												</InputAdornment>
											)
										}}
										sx={{ mb: '20px' }}
									/>
									<div
										className={clsx('loginForm__otp', {
											'loginForm__otp--active':
												isOtpRequired
										})}
										inert={!isOtpRequired}
									>
										<div className="loginForm__otpContent">
											{twoFactorType ===
												TWO_FACTOR_TYPES.EMAIL && (
												<Text
													className="loginForm__emailHint"
													type="infoLargeAlternative"
												>
													<span>
														{translate(
															'twoFactorAuth.activate.email.resend.hint'
														)}
													</span>
												</Text>
											)}
											<OrisoTextField
												id="otp"
												name="otp"
												type="text"
												autoComplete="one-time-code"
												value={otp}
												onChange={handleOtpChange}
												onKeyUp={handleKeyUp}
												label={
													<span>
														{translate(
															'twoFactorAuth.activate.otp.input.label.text'
														)}
													</span>
												}
												helperText={
													twoFactorType ===
													TWO_FACTOR_TYPES.APP
														? translate(
																`login.warning.failed.app.otp.missing`
															)
														: ''
												}
												fullWidth
												inputProps={{
													'aria-label': translate(
														'twoFactorAuth.activate.otp.input.label.text'
													),
													'maxLength': OTP_LENGTH,
													'tabIndex': isOtpRequired
														? 0
														: -1
												}}
												InputProps={{
													startAdornment: (
														<InputAdornment position="start">
															<VerifiedIcon
																color={
																	orisoInputColors.onSurfaceVariant
																}
															/>
														</InputAdornment>
													)
												}}
											/>
											{twoFactorType ===
												TWO_FACTOR_TYPES.EMAIL && (
												<TwoFactorAuthResendMail
													key={emailCodeChallenge.id}
													initialCooldownSeconds={
														emailCodeChallenge.resendAvailableInSeconds
													}
													initialNotice={
														emailCodeChallenge.limitReached
															? 'tooMany'
															: undefined
													}
													onResend={
														requestNewEmailCode
													}
												/>
											)}
										</div>
									</div>
								</>
							)}
						</div>

						{guestAccountWasDeleted && !showLoginError && (
							<div
								role="status"
								data-cy="login-temporary-account-deleted"
							>
								<Text
									text={translate(
										'temporaryAccount.signedOutNotice'
									)}
									type="infoSmall"
									className="loginForm__error"
								/>
							</div>
						)}
						{showLoginError && (
							<Text
								text={showLoginError}
								type="infoSmall"
								className="loginForm__error"
							/>
						)}
						{offerAccountRestore && accountRestoreFor && (
							<AccountRestoreOffer
								key={accountRestoreFor.attempt}
								isCurrent={() =>
									accountRestoreFor.attempt ===
									loginAttemptRef.current
								}
								username={username}
								password={password}
								otp={isOtpRequired ? otp : undefined}
								disabled={isRequestInProgress}
								onRestored={handleAccountRestored}
								onSecondFactorRequired={() =>
									setIsOtpRequired(true)
								}
							/>
						)}
						{showMagicLinkError && (
							<Text
								text={showMagicLinkError}
								type="infoSmall"
								className="loginForm__error"
							/>
						)}

						<div className="loginForm__actions">
							<Button
								type="button"
								item={loginButton}
								buttonHandle={
									activeLoginMethod === 'password'
										? handleLogin
										: handleMagicLinkLogin
								}
								disabled={
									activeLoginMethod === 'password'
										? isButtonDisabled ||
											isRequestInProgress
										: !magicLinkUsername?.trim() ||
											isRequestInProgress
								}
							>
								<span>
									{activeLoginMethod === 'password'
										? loginButton.label
										: translate(
												'login.magicLink.submitLabel'
											)}
								</span>
								{gathering && (
									// No step counter in the button (#2774):
									// it gathers into a small pill with
									// running signs, the curtain carries it on.
									<span
										className="loginButtonGather"
										aria-hidden="true"
										data-cy="login-button-gather"
									>
										<span>{BUTTON_SIGNS}</span>
									</span>
								)}
							</Button>
						</div>

						{/* The registration path (2e): inside the sheet on mobile,
						    where the header is not rendered. On desktop the
						    header carries it, so it only appears here when no
						    tenant supplies one. */}
						<Box
							className="loginForm__register"
							sx={{
								display: hasTenant
									? { xs: 'block', lg: 'none' }
									: 'block'
							}}
						>
							<div className="loginForm__register__separator">
								<span>
									{translate('login.register.separator')}
								</span>
							</div>
							<div className="loginForm__register__content">
								{/* The separator already says "Neu hier?"; the
								    old headline under it repeated the same
								    words. What is left is the action — a full
								    width secondary button, not a text link:
								    registration is the second path off this
								    screen, and 2e gives it a target you can hit
								    with a thumb. */}
								<MuiButton
									className="consulting-topics"
									onClick={() =>
										window.open(registrationUrl, '_self')
									}
									variant="outlined"
									fullWidth
									sx={registrationSheetButtonSx}
								>
									{translate('login.register.linkLabel')}
								</MuiButton>
							</div>
						</Box>

						{/* Password recovery is the exception, registration the
						    primary path for a new asker — so this sits below
						    the "Neu hier?" block. DOM order matches the visual
						    order at every width, so tab order and screen-reader
						    sequence follow the screen. */}
						{activeLoginMethod === 'password' &&
							!(twoFactorType === TWO_FACTOR_TYPES.EMAIL) && (
								<div className="loginForm__passwordReset">
									<button
										onClick={onPasswordResetClick}
										className="button-as-link"
										type="button"
									>
										{translate('login.resetPasswort.label')}
									</button>
								</div>
							)}

						<div className="loginForm__separator" />

						<button
							type="button"
							ref={securityTeaserRef}
							className="loginForm__securityTeaser"
							onClick={() => setIsSecurityExplainerOpen(true)}
							data-cy="login-security-teaser"
						>
							<LockIcon className="loginForm__securityTeaserIcon" />
							<span className="loginForm__securityTeaserText">
								{translate('login.security.teaser.text')}
							</span>
							<span className="loginForm__securityTeaserTextShort">
								{translate('login.security.teaser.textShort')}
							</span>
							<span className="loginForm__securityTeaserLink">
								{translate('login.security.teaser.link')}
							</span>
							<span className="loginForm__securityTeaserLinkShort">
								{translate('login.security.teaser.linkShort')}
							</span>
						</button>
					</div>

					<div
						ref={securityPaneRef}
						className="loginForm__inner loginForm__pane loginForm__pane--info"
						aria-hidden={!isSecurityExplainerOpen}
						inert={!isSecurityExplainerOpen}
					>
						<LoginSecurityExplainer
							onBack={() => setIsSecurityExplainerOpen(false)}
						/>
					</div>
				</div>
			</StageLayout>
		</>
	);
};
