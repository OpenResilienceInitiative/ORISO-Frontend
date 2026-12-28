import { getCounsellingDpaFailure } from '../../api/counsellingDpaFailure';
import React, {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
	Box,
	Button,
	IconButton,
	InputAdornment,
	Typography
} from '@mui/material';
import {
	isRedeemInviteLinkSessionResponse,
	pausedInviteReason,
	type PausedInviteReason,
	isTakenGuestName,
	redeemInviteLink,
	RedeemInviteLinkLegacyResponse
} from '../../api/apiRedeemInviteLink';
import { isBotCheckFailure } from '../../api/withBotCheck';
import { apiGetInviteLinkContext } from '../../api/apiGetInviteLinkContext';
import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import { isConsultantAccessToken } from '../auth/consultantLoginBlock';
import { hasActiveAuthSession } from '../auth/auth';
import { signInGrant } from '../auth/signInGrant';
import { hasPeerSession } from '../sessionCookie/protectedSession';
import { getValueFromCookie } from '../sessionCookie/accessSessionCookie';
import { LocaleContext, TenantContext } from '../../globalState';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { redirectToApp } from '../registration/autoLogin';
import { useRegisterThenLogin } from '../registration/useRegisterThenLogin';
import {
	applyRedeemSessionCredentials,
	assignInviteSessionDisplayName
} from './inviteLinkHelpers';
import { LiveChatEntryRoom } from '../anonymousChat/entryRoom/LiveChatEntryRoom';
import {
	mintInviteGuestCredentials,
	rerollInviteGuestUsername,
	type InviteGuestCredentials
} from './inviteLinkIdentity';
import {
	InviteSessionResumeError,
	rememberInviteSession,
	resolveReusableInviteSession
} from './inviteSessionReuse';
import { StageLayout } from '../stageLayout/StageLayout';
import { Loading } from '../app/Loading';
import { AnimalAvatar } from '../pseudonym/AnimalAvatar';
import { OrisoTextField } from '../form/OrisoTextField';
import genDiceIcon from '../../resources/img/registration-md3/icons/gen-dice.svg';
import {
	registrationMd3,
	registrationScreenIntroSx,
	registrationScreenTitleSx
} from '../registration/registrationDesign/registrationDesign';
import type { Pseudonym } from '../../utils/anonName/engine';
import {
	apiRequestDirectInvitationRenewal,
	directInvitationAccessError,
	isRoomNotEncryptedError,
	isExpiredDirectLinkError,
	isInactiveDirectLinkError,
	type DirectLinkConversation
} from '../../api/apiDirectLinks';
import {
	downloadInvitationIcs,
	InvitationBeforeStart,
	InvitationExpired,
	type NewLinkRequestState
} from '../directInvitation/InvitationEntryStates';
import {
	invitationEntryPhase,
	timerDelay
} from '../directInvitation/invitationModel';
import { invitationErrorEntry } from '../directInvitation/invitationErrorSnackbar';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import type { InviteLinkContext } from '../../api/apiGetInviteLinkContext';
import type { DirectLinkMedium } from '../conversationCreate/directLink/directLink';
import {
	directLinkCallsAllowed,
	directLinkMediumOf,
	loginPathForDirectLink,
	openDirectLinkConversation
} from '../directLinkEntry/directLinkEntryFlow';
import { DirectLinkCallEntry } from '../directLinkEntry/DirectLinkCallEntry';
import { StaffCallJoin, staffCallMediumOf } from './staffJoin/StaffCallJoin';
import {
	entryGuestAccountMode,
	withChosenAccount
} from '../guestAccountMode/guestAccountMode';
import { DirectLinkJoinConsent } from '../directLinkEntry/DirectLinkJoinConsent';
import { directLinkRegistration } from '../directLinkEntry/directLinkRegistration';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import {
	askerPictureToStore,
	keepAskerPicture
} from '../../utils/askerSetPicture';
import {
	asksDirectLinkPostcode,
	isDirectLinkPostcodeMissing
} from '../directLinkEntry/directLinkPostcode';
import { DirectLinkPostcodeField } from '../directLinkEntry/DirectLinkPostcodeField';

/* A rolled User-ID can be taken between roll and redeem (409): roll again a
   few times, like the entry room offers fresh names. */
const TAKEN_NAME_ATTEMPTS = 3;

/**
 * Redeem on arrival with a User-ID rolled by the shared generator (ADR-041).
 * Returns the roll that was accepted, so the courtesy display name is the
 * display spelling of the same identity, not a second independent roll.
 */
const redeemWithRolledName = async (
	token: string,
	locale: string
): Promise<{
	data: Awaited<ReturnType<typeof redeemInviteLink>>;
	rolled: Pick<InviteGuestCredentials, 'identity' | 'username'>;
}> => {
	let rolled: Pick<InviteGuestCredentials, 'identity' | 'username'> =
		mintInviteGuestCredentials(locale);
	for (let attempt = 1; ; attempt++) {
		try {
			const data = await redeemInviteLink(token, rolled.username);
			return { data, rolled };
		} catch (err) {
			if (!isTakenGuestName(err) || attempt >= TAKEN_NAME_ATTEMPTS)
				throw err;
			rolled = rerollInviteGuestUsername(rolled.identity, locale);
		}
	}
};

/**
 * Landing page for invite links.
 *
 * New topic-based links (External Inbounds): redeem creates an anonymous
 * session and returns tokens — user goes straight to the waiting room.
 *
 * Legacy agency links: redeem returns agency/consultingType; guest confirms a
 * rolled User-ID, then we register an asker and redirect into the app.
 */
/** A counsellor session this browser still holds — expired cookies do not count. */
const holdsCounsellorSession = (): boolean =>
	hasActiveAuthSession() &&
	isConsultantAccessToken(getValueFromCookie('keycloak'));

/**
 * A redeem whose response is discarded because a counsellor signed in while it
 * ran: the POST already created the guest and a queue entry. Finish that
 * session with the guest's own token — never the counsellor's, and without
 * storing the guest's anywhere — so no phantom waits in the queue.
 */
const withdrawDiscardedGuest = (data: {
	sessionId: number;
	accessToken: string;
}) => {
	void apiFinishAnonymousConversation(data.sessionId, data.accessToken).catch(
		() => undefined
	);
};

const inviteErrorText = (
	error: unknown,
	translate: (key: string) => string
) => {
	/* ORISO-UserService#1563: a link switched off while the page was open
	   answers 410 on the registration too, not only on the context lookup. */
	if (isInactiveDirectLinkError(error)) {
		return translate('directLink.entry.inactive');
	}
	const failure = getCounsellingDpaFailure(error);
	if (failure) {
		return translate(
			failure.retryable
				? 'counselling.dpa.unavailable.inviteText'
				: `${failure.key}.text`
		);
	}
	return error instanceof Error
		? error.message
		: translate('inviteLink.error.generic');
};
/**
 * #2252: who may enter decides the account the page creates. Guests only:
 * always a temporary one; accounts only: always a permanent one; both: the
 * link's default, with "Anmelden" as the other way.
 */
const withAccessMode = (context: InviteLinkContext): InviteLinkContext => {
	switch (context.accessMode) {
		case 'GUESTS_ONLY':
			return { ...context, temporaryAccount: true };
		case 'ACCOUNTS_ONLY':
			return {
				...context,
				temporaryAccount: false,
				hidePasswordField: false
			};
		default:
			return context;
	}
};

/** #2252: the waiting room is not open yet (the server's `callOpensAt`). */
const callOpensLater = (context: InviteLinkContext | null) =>
	Boolean(context?.appointmentStartTime && context?.appointmentEndTime) &&
	invitationEntryPhase(new Date(), {
		callOpensAt: context?.callOpensAt
	}) === 'beforeStart';

const statusOf = (error: unknown) =>
	error instanceof Response ? error.status : undefined;

/**
 * #2252: the text of a refusal the invitation itself gives: a 403 that names
 * the only way in, a 1:1 that is not encrypted (409), or a conversation
 * Matrix could not reach (502/503), which the person may simply try again.
 */
const accessErrorText = async (
	error: unknown,
	translate: (key: string) => string
) => {
	const only = await directInvitationAccessError(error);
	if (only === 'guests')
		return translate('directInvitation.entry.access.guestsOnly');
	if (only === 'accounts')
		return translate('directInvitation.entry.access.accountsOnly');
	if (await isRoomNotEncryptedError(error))
		return translate('directInvitation.entry.roomNotEncrypted');
	const status = statusOf(error);
	if (status === 502 || status === 503)
		return translate('directInvitation.entry.roomUnavailable');
	return null;
};

export const InviteLink = () => {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { token, topicSlug } = useParams<{
		token: string;
		topicSlug?: string;
	}>();
	const tenantContext = useContext(TenantContext);
	const localeContext = useContext(LocaleContext);
	const { Stage } = useContext(GlobalComponentContext);
	const tenant = tenantContext?.tenant;
	const locale = localeContext?.locale ?? 'de';
	const [status, setStatus] = useState<
		| 'loading'
		| 'identity'
		| 'joinConsent'
		| 'registering'
		| 'error'
		| 'paused'
		| 'room'
		| 'invite'
		| 'staff'
		| 'directCall'
		| 'directOpening'
		| 'beforeStart'
		| 'expired'
	>('loading');
	/* ORISO-UserService#2035: a cancelled appointment is not a pause. */
	const [appointmentCancelled, setAppointmentCancelled] = useState(false);
	const showRefused = useCallback((reason: PausedInviteReason) => {
		setAppointmentCancelled(reason === 'DIRECT_LINK_APPOINTMENT_CANCELLED');
		setStatus('paused');
	}, []);
	/* #2252: "Neuen Link anfragen" on the expired page. */
	const [newLinkRequest, setNewLinkRequest] =
		useState<NewLinkRequestState>('idle');
	/* #2252: the person chose the chat before the call opens, or the time came. */
	const pastBeforeStartRef = useRef(false);
	/* #2252: "Zum Chat" before a call opens: the chat, never the call's
	   device check, for a person without a session. */
	const chatFirstRef = useRef(false);
	/* #1795: a counsellor's direct link. Chat guests use the identity step
	   below; call guests the call entry; signed-in people go straight in. */
	/* #2356: a Direkteinladung's call a signed-in counsellor can join. */
	const [staffCall, setStaffCall] = useState<'AUDIO' | 'VIDEO' | null>(null);
	const [directLink, setDirectLink] = useState<{
		context: InviteLinkContext;
		medium: DirectLinkMedium;
		signedIn?: boolean;
	} | null>(null);
	/* A live-chat link the room opens before it is redeemed. */
	const [liveTopic, setLiveTopic] = useState<{
		topicId: number;
		tenantId: number | null;
		consultingTypeId?: number;
	} | null>(null);
	const [roomSessionId, setRoomSessionId] = useState<number | null>(null);
	const [errorMessage, setErrorMessage] = useState('');
	const [dpaFailure, setDpaFailure] =
		useState<ReturnType<typeof getCounsellingDpaFailure>>(null);
	const [legacyRedeem, setLegacyRedeem] =
		useState<RedeemInviteLinkLegacyResponse | null>(null);
	const [identity, setIdentity] = useState<Pseudonym | null>(null);
	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');
	const [postcode, setPostcode] = useState('');
	const [postcodeTried, setPostcodeTried] = useState(false);
	const registerThenLogin = useRegisterThenLogin();
	/* The account exists and only the login after it failed (#1533). The
	   identity stays on screen as it was — it is now the account's — and
	   "continue" only tries the login again. */
	const [loginRetry, setLoginRetry] = useState(false);
	/* UserService#1662: under GUEST_CHOOSES the guest picks the account
	   here ("Ohne Konto beitreten" is the default); TEMPORARY and PERMANENT
	   fix it. Password field, postcode and registration read the choice. */
	const [temporaryChosen, setTemporaryChosen] = useState(true);
	const guestChooses = Boolean(
		directLink &&
			!loginRetry &&
			entryGuestAccountMode(directLink.context) === 'GUEST_CHOOSES'
	);
	const accountContext = useMemo(
		() =>
			directLink
				? withChosenAccount(directLink.context, temporaryChosen)
				: null,
		[directLink, temporaryChosen]
	);
	const hidePasswordField = Boolean(
		accountContext?.temporaryAccount && accountContext.hidePasswordField
	);
	/* #1795: a registered direct-link account enters a postcode (statistics
	   only); a temporary one keeps the placeholder. After the account exists
	   the step only retries the login. */
	const askPostcode = Boolean(
		accountContext && !loginRetry && asksDirectLinkPostcode(accountContext)
	);
	const hasRunRef = useRef(false);
	/* Whether the page is still on screen. The lookups before a redeem can take
	   seconds; leaving meanwhile must not create a guest behind the person's
	   back. A ref (not the effect's own cleanup) so React's development
	   double-mount, which reruns nothing because of `hasRunRef`, keeps going. */
	const mountedRef = useRef(true);
	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);
	const [resumeAttempt, setResumeAttempt] = useState(0);
	const [resumeFailed, setResumeFailed] = useState(false);
	/* #2252, decision B: a person in a shared conversation agrees for
	   themselves before it opens. The opening waits on this promise; a
	   person who does not agree stays on the consent and never enters. */
	const [joinConsent, setJoinConsent] = useState<{
		sessionId: number;
		agreed: () => void;
		/* Asked from the call entry room: the room stays mounted under the
		   consent, so its waiting and "not let in" state survive it. */
		overCallEntry: boolean;
	} | null>(null);
	// The call entry can request consent before the first passive effect.
	// Its caller knows whether the waiting room must stay mounted.
	const askJoinConsent = useCallback(
		(conversation: DirectLinkConversation, overCallEntry = false) =>
			new Promise<void>((agreed) => {
				if (!mountedRef.current) return;
				setJoinConsent({
					sessionId: conversation.sessionId,
					overCallEntry,
					agreed: () => {
						/* After "Agree" the person waits where they came from:
						   the entry room says "waiting to be let in", any other
						   path shows the opening, never the consent again. */
						if (mountedRef.current) {
							setJoinConsent(null);
							if (!overCallEntry) setStatus('directOpening');
						}
						agreed();
					}
				});
				if (!overCallEntry) setStatus('joinConsent');
			}),
		[]
	);

	useEffect(() => {
		if (!token) {
			setStatus('error');
			setErrorMessage(t('inviteLink.error.missingToken'));
			return;
		}
		if (hasRunRef.current) return;
		hasRunRef.current = true;

		(async () => {
			try {
				// The public context can report a paused link without creating an
				// account or showing an existing waiting room or staff notice.
				let expired = false;
				const read = await apiGetInviteLinkContext(token).catch(
					async (error) => {
						if (await pausedInviteReason(error)) throw error;
						/* #2252: an expired or replaced invitation has its own page. */
						expired = await isExpiredDirectLinkError(error);
						return null;
					}
				);
				if (!mountedRef.current) return;
				if (expired) {
					setStatus('expired');
					return;
				}
				const context = read ? withAccessMode(read) : read;
				setStaffCall(staffCallMediumOf(context));
				if (holdsCounsellorSession()) {
					setStatus('staff');
					return;
				}

				/* A reload must not cost a second place in the queue. Redeem
				   mints a fresh anonymous account and a fresh queue entry
				   every time it is called — right for a second guest, wrong
				   for the same guest coming back, who then waits behind
				   their own abandoned entry (#1404). If this browser already
				   holds a live session for this link, walk back into it. */
				const reusableSessionId =
					await resolveReusableInviteSession(token);
				if (reusableSessionId !== null) {
					if (!mountedRef.current) return;
					if (holdsCounsellorSession()) {
						setStatus('staff');
						return;
					}
					setRoomSessionId(reusableSessionId);
					setStatus('room');
					return;
				}

				if (context?.linkKind === 'CALL') {
					if (!mountedRef.current) return;
					if (holdsCounsellorSession()) {
						setStatus('staff');
						return;
					}
					if (
						context.chatType !== 'AUDIO' &&
						context.chatType !== 'VIDEO'
					) {
						setStatus('error');
						setErrorMessage(t('directLink.entry.inactive'));
						return;
					}
					setDirectLink({
						context,
						medium: context.chatType,
						signedIn: hasActiveAuthSession()
					});
					setStatus('directCall');
					return;
				}
				const directMedium = directLinkMediumOf(context);
				if (context && directMedium) {
					if (!mountedRef.current) return;
					if (holdsCounsellorSession()) {
						setStatus('staff');
						return;
					}
					setDirectLink({ context, medium: directMedium });
					/* #2252: before the waiting room opens, the date and the
					   calendar entry first; the chat is one click away. */
					if (
						!pastBeforeStartRef.current &&
						callOpensLater(context)
					) {
						setStatus('beforeStart');
						return;
					}
					if (hasActiveAuthSession()) {
						/* Signed in: the own conversation, then the app. */
						setStatus('directOpening');
						await openDirectLinkConversation(token, {
							chatFirst: chatFirstRef.current,
							consent: askJoinConsent
						});
						return;
					}
					/* A person without a session, at an audio or video link of a
					   counselling without calls: say so now instead of at
					   "Beitreten" (#2012). A signed-in asker and a counsellor keep
					   their flow above; the server decides for them. */
					if (directMedium !== 'CHAT' && !chatFirstRef.current) {
						const callsAllowed =
							await directLinkCallsAllowed(context);
						if (!mountedRef.current) return;
						/* Someone may have signed in in another tab meanwhile; the
						   call entry would register a guest over that session. */
						if (holdsCounsellorSession()) {
							setStatus('staff');
							return;
						}
						if (hasActiveAuthSession()) {
							setStatus('directOpening');
							await openDirectLinkConversation(token, {
								consent: askJoinConsent
							});
							return;
						}
						if (!callsAllowed) {
							setStatus('error');
							setErrorMessage(
								t('directLink.entry.callsDisabled')
							);
							return;
						}
						setStatus('directCall');
						return;
					}
					const minted = mintInviteGuestCredentials(locale);
					setLegacyRedeem({
						tenantId: context.tenantId ?? 0,
						agencyId: context.agencyId ?? 0,
						consultingTypeId: context.consultingTypeId,
						topicId: context.topicId
					});
					setIdentity(minted.identity);
					setUsername(minted.username);
					setPassword(minted.password);
					setStatus('identity');
					return;
				}
				if (
					context?.chatType === 'LIVE_CHAT' &&
					typeof context.topicId === 'number'
				) {
					setLiveTopic({
						topicId: context.topicId,
						tenantId: context.tenantId,
						consultingTypeId: context.consultingTypeId ?? undefined
					});
					setStatus('invite');
					return;
				}

				/* The lookups above can take seconds; a counsellor may have signed
				   in in another tab meanwhile. Same check as before the room's
				   redeem, so no path overwrites her. */
				if (!mountedRef.current) return;
				if (holdsCounsellorSession()) {
					setStatus('staff');
					return;
				}
				/* ADR-041 (ORISO-Frontend#2346): only the Frontend rolls guest
				   names. Whatever this link turns out to be, an account-creating
				   redeem must carry a User-ID from the shared generator — the
				   server refuses one without it and never rolls `anon_…`. */
				if (hasPeerSession())
					throw new Error(t('inviteLink.error.generic'));
				const grant = signInGrant(() => mountedRef.current);
				const { data, rolled } = await redeemWithRolledName(
					token,
					locale
				);

				if (isRedeemInviteLinkSessionResponse(data)) {
					/* Left the page while the POST ran: the guest exists now, so
					   withdraw it rather than install it on another page. */
					if (!mountedRef.current) {
						withdrawDiscardedGuest(data);
						return;
					}
					if (holdsCounsellorSession()) {
						withdrawDiscardedGuest(data);
						setStatus('staff');
						return;
					}
					/* Tokens first, then the entry room on this very page —
					   no hard redirect into the session's gates any more.
					   The room hands over to the session itself once a
					   counsellor has accepted and consent is given. */
					try {
						await applyRedeemSessionCredentials(data, grant);
					} catch {
						withdrawDiscardedGuest(data);
						if (!mountedRef.current) return;
						throw new Error(t('inviteLink.error.generic'));
					}
					rememberInviteSession(token, data.sessionId);
					/* ORISO-Admin#1527: a picture of the admin-chosen set is
					   not in the User-ID; store it now that the guest is
					   signed in. Not awaited, like the name below. */
					void keepAskerPicture(
						(id) => apiPatchUserData({ avatarId: id }),
						askerPictureToStore(rolled.identity.avatar)
					);
					/* #2988: the alias is the login itself, exactly as
					   redeemed — one identity, never a second display name.
					   Not awaited: the room must not wait up to five seconds
					   on a courtesy write, and it offers no other name. */
					void assignInviteSessionDisplayName(data, rolled.username);
					setRoomSessionId(data.sessionId);
					setStatus('room');
					return;
				}

				const minted = mintInviteGuestCredentials(locale);
				setLegacyRedeem(data);
				setIdentity(minted.identity);
				setUsername(minted.username);
				setPassword(minted.password);
				setStatus('identity');
			} catch (err: unknown) {
				if (await isExpiredDirectLinkError(err)) {
					if (mountedRef.current) setStatus('expired');
					return;
				}
				const paused = await pausedInviteReason(err);
				if (paused) {
					if (mountedRef.current) showRefused(paused);
					return;
				}
				const failure = getCounsellingDpaFailure(err);
				setDpaFailure(failure);
				/* ORISO-Helm#99: nothing is wrong with the link, so offer to try again. */
				setResumeFailed(
					err instanceof InviteSessionResumeError ||
						(err instanceof Response && isBotCheckFailure(err))
				);
				setStatus('error');
				setErrorMessage(
					(await accessErrorText(err, t)) ?? inviteErrorText(err, t)
				);
			}
		})();
	}, [token, locale, resumeAttempt, t, askJoinConsent, showRefused]);

	const redeemForRoom = useCallback(
		async (userId: string): Promise<number> => {
			if (!token) throw new Error(t('inviteLink.error.missingToken'));
			/* Again here, not only on arrival: cookies are shared across tabs, and a
		   counsellor may have signed in elsewhere while this tab waited. */
			if (holdsCounsellorSession()) {
				setStatus('staff');
				throw new Error('A counsellor is signed in in this browser');
			}
			if (hasPeerSession())
				throw new Error(t('inviteLink.error.generic'));
			const grant = signInGrant(() => mountedRef.current);
			let data;
			try {
				data = await redeemInviteLink(token, userId);
				if (!isRedeemInviteLinkSessionResponse(data)) {
					throw new Error(
						'Invite link did not open a live-chat session'
					);
				}
			} catch (err) {
				/* Somebody took the rolled name meanwhile: the link is fine, the room
			   offers fresh names. */
				if (isTakenGuestName(err)) throw err;
				const paused = await pausedInviteReason(err);
				if (paused) {
					if (mountedRef.current) showRefused(paused);
					throw err;
				}
				const failure = getCounsellingDpaFailure(err);
				setDpaFailure(failure);
				/* The link itself failed — consumed, withdrawn, or unreachable. Retrying
			   the name cannot fix that, so this is the unusable-invite page the
			   on-arrival flow showed, not the room's "name not saved". */
				setResumeFailed(
					err instanceof Response && isBotCheckFailure(err)
				);
				setErrorMessage(inviteErrorText(err, t));
				setStatus('error');
				throw err;
			}
			/* Left the page after "Zum Warteraum" while the POST ran: the guest
		   exists now, so withdraw it rather than install it on another page. */
			if (!mountedRef.current) {
				withdrawDiscardedGuest(data);
				throw new Error(
					'The invite page was left while the redeem ran'
				);
			}
			/* And once more after the POST returns: it takes time, and the guest's
		   tokens must not land over a counsellor who signed in meanwhile. */
			if (holdsCounsellorSession()) {
				withdrawDiscardedGuest(data);
				setStatus('staff');
				throw new Error(
					'A counsellor signed in while the invite was redeemed'
				);
			}
			try {
				await applyRedeemSessionCredentials(data, grant);
			} catch {
				withdrawDiscardedGuest(data);
				throw new Error(t('inviteLink.error.generic'));
			}
			rememberInviteSession(token, data.sessionId);
			return data.sessionId;
		},
		[token, t, showRefused]
	);

	const handleReroll = useCallback(() => {
		if (!identity) return;
		const next = rerollInviteGuestUsername(identity, locale);
		setIdentity(next.identity);
		setUsername(next.username);
	}, [identity, locale]);

	const handleContinue = useCallback(async () => {
		if (!legacyRedeem || !username || !password) return;
		if (isDirectLinkPostcodeMissing(askPostcode, postcode)) {
			setPostcodeTried(true);
			return;
		}
		setStatus('registering');
		try {
			await registerThenLogin.submit(
				/* ORISO-UserService#1486: a direct-link registration carries the
				   link and its temporary flag (one builder for chat and call);
				   the server then creates no enquiry. */
				(accountContext && token
					? directLinkRegistration(
							accountContext,
							{ username, password, postcode },
							locale,
							token
						)
					: {
							username,
							password,
							agencyId: String(legacyRedeem.agencyId),
							postcode: '00000',
							/* ORISO-UserService#1050: the request says itself
							   that it wants an anonymous-style chat; the
							   placeholder postcode no longer decides that. */
							anonymousStyle: true,
							termsAccepted: 'true',
							preferredLanguage: locale,
							consultingType:
								legacyRedeem.consultingTypeId != null
									? String(legacyRedeem.consultingTypeId)
									: '0',
							...(legacyRedeem.topicId != null
								? { mainTopicId: String(legacyRedeem.topicId) }
								: {})
						}) as any,
				false,
				tenant as any
			);
			/* ORISO-Admin#1527: a picture of the admin-chosen set is not in
			   the User-ID; store it before any view reads the account. */
			await keepAskerPicture(
				(id) => apiPatchUserData({ avatarId: id }),
				askerPictureToStore(identity?.avatar)
			);
			if (directLink && token) {
				/* The account exists and is signed in: the own conversation
				   with the counsellor, not a new enquiry. "Zum Chat" stays the
				   chat, not the call's knock (#2252). */
				await openDirectLinkConversation(token, {
					chatFirst: chatFirstRef.current,
					consent: askJoinConsent
				});
				return;
			}
			redirectToApp(undefined, { navigate });
		} catch (err: unknown) {
			if (await isExpiredDirectLinkError(err)) {
				if (mountedRef.current) setStatus('expired');
				return;
			}
			const paused = await pausedInviteReason(err);
			if (paused) {
				if (mountedRef.current) showRefused(paused);
				return;
			}
			const accessText = await accessErrorText(err, t);
			if (accessText) {
				setStatus('error');
				setErrorMessage(accessText);
				return;
			}
			/* The account exists, so a failed login is retried on the identity
			   step — but not when the link was switched off meanwhile (410):
			   no retry can open it, and the person is told so (#2012). */
			if (
				registerThenLogin.accountCreated() &&
				!isInactiveDirectLinkError(err)
			) {
				setLoginRetry(true);
				setStatus('identity');
				return;
			}
			const failure = getCounsellingDpaFailure(err);
			setDpaFailure(failure);
			setStatus('error');
			setErrorMessage(inviteErrorText(err, t));
		}
	}, [
		showRefused,
		legacyRedeem,
		identity,
		username,
		password,
		locale,
		tenant,
		navigate,
		t,
		registerThenLogin,
		directLink,
		accountContext,
		token,
		askPostcode,
		postcode,
		askJoinConsent
	]);

	/* #2252: on to the chat (or, once it opens, the waiting room). */
	const continuePastBeforeStart = useCallback(() => {
		pastBeforeStartRef.current = true;
		hasRunRef.current = false;
		setStatus('loading');
		setResumeAttempt((attempt) => attempt + 1);
	}, []);
	/* The chat works before the call (decision 10): no device check. */
	const continueToChat = useCallback(() => {
		chatFirstRef.current = true;
		continuePastBeforeStart();
	}, [continuePastBeforeStart]);

	/* #2252: only a person already in the conversation may ask. A person
	   with an account signs in first and comes back to this page; a guest
	   whose temporary account is not signed in here cannot ask (the page
	   says so). */
	const signInForNewLink = useCallback(() => {
		if (token) window.location.assign(loginPathForDirectLink(token));
	}, [token]);
	const requestNewLink = useCallback(async () => {
		if (!token) return;
		setNewLinkRequest('sending');
		try {
			await apiRequestDirectInvitationRenewal(token);
			if (mountedRef.current) setNewLinkRequest('sent');
		} catch {
			if (!mountedRef.current) return;
			setNewLinkRequest('idle');
			appSnackbarStack.enqueue(
				invitationErrorEntry({
					id: 'direct-invitation-request-failed',
					title: t('directInvitation.entry.expired.failedTitle'),
					text: t('directInvitation.entry.expired.failed'),
					t
				})
			);
		}
	}, [t, token]);

	const diceLabel = t('anonymousChat.pseudonym.changeName');

	if (status === 'invite') {
		return (
			<LiveChatEntryRoom
				invite={{
					topicId: liveTopic?.topicId,
					tenantId: liveTopic?.tenantId,
					consultingTypeId: liveTopic?.consultingTypeId,
					redeem: redeemForRoom
				}}
				topicSlug={topicSlug}
			/>
		);
	}

	if (status === 'loading' || status === 'directOpening') {
		return <Loading />;
	}

	if (status === 'directCall' && directLink && token) {
		const consentOver = joinConsent?.overCallEntry ? joinConsent : null;
		return (
			<>
				{consentOver && (
					<DirectLinkJoinConsent
						context={directLink.context}
						sessionId={consentOver.sessionId}
						onAgreed={consentOver.agreed}
					/>
				)}
				{/* Hidden, not unmounted, while the consent is on screen. */}
				<div
					data-testid="direct-call-entry-holder"
					style={{ display: consentOver ? 'none' : 'contents' }}
				>
					<DirectLinkCallEntry
						token={token}
						context={directLink.context}
						modality={
							directLink.medium === 'VIDEO' ? 'video' : 'audio'
						}
						signedIn={directLink.signedIn}
						deps={{
							open: (value, entryWait) =>
								openDirectLinkConversation(value, {
									...entryWait,
									consent: (conversation) =>
										askJoinConsent(conversation, true)
								})
						}}
					/>
				</div>
			</>
		);
	}

	if (status === 'joinConsent' && joinConsent && directLink) {
		return (
			<DirectLinkJoinConsent
				context={directLink.context}
				sessionId={joinConsent.sessionId}
				onAgreed={joinConsent.agreed}
			/>
		);
	}

	if (status === 'beforeStart' && directLink && token) {
		return (
			<InvitationBeforeStartPage
				context={directLink.context}
				token={token}
				onContinue={continuePastBeforeStart}
				onOpenChat={continueToChat}
			/>
		);
	}

	if (status === 'expired' && token) {
		return (
			<>
				<InvitationExpired
					requestState={newLinkRequest}
					signedIn={hasActiveAuthSession()}
					onRequestNewLink={requestNewLink}
					onSignIn={signInForNewLink}
				/>
				{/* The public page has no app shell: its pop-ups need a host. */}
				<M3SnackbarHost />
			</>
		);
	}

	/* #2356: the counsellor joins the call only, with their own account;
	   other links keep the notice below. */
	if (status === 'staff' && staffCall && token) {
		return <StaffCallJoin token={token} medium={staffCall} />;
	}

	if (status === 'room' && roomSessionId !== null) {
		return (
			<LiveChatEntryRoom
				sessionId={roomSessionId}
				topicSlug={topicSlug}
			/>
		);
	}

	return (
		<StageLayout
			stage={<Stage hasAnimation={false} isReady={true} />}
			showLegalLinks
			showRegistrationLink={false}
		>
			<Box sx={{ maxWidth: 480, mx: 'auto', my: '40px', px: 2 }}>
				{status === 'paused' && (
					<Typography
						component="h1"
						role="alert"
						sx={registrationScreenTitleSx}
					>
						{t(
							appointmentCancelled
								? 'inviteLink.appointmentCancelled'
								: 'inviteLink.paused'
						)}
					</Typography>
				)}
				{status === 'staff' && (
					<Box role="alert" data-cy="invite-staff-session">
						<Typography
							component="h1"
							sx={{ mb: 1, ...registrationScreenTitleSx }}
						>
							{t('liveChat.entry.staff.headline')}
						</Typography>
						<Typography sx={registrationScreenIntroSx}>
							{t('liveChat.entry.staff.text')}
						</Typography>
					</Box>
				)}
				{status === 'registering' && (
					<p>{t('registration.registering')}</p>
				)}
				{status === 'identity' && identity && (
					<Box>
						<Typography
							component="h1"
							sx={{ mb: 1, ...registrationScreenTitleSx }}
						>
							{t('registration.account.headline')}
						</Typography>
						<Typography
							sx={{ mb: 3, ...registrationScreenIntroSx }}
						>
							{t('registration.account.subline')}
						</Typography>
						<Box
							sx={{
								display: 'flex',
								alignItems: 'center',
								gap: 2,
								mb: 1
							}}
						>
							<AnimalAvatar avatar={identity.avatar} size={48} />
							<Typography
								variant="body2"
								sx={{ color: registrationMd3.onSurfaceVariant }}
							>
								{identity.displayName}
							</Typography>
						</Box>
						<OrisoTextField
							value={username}
							placeholder={t(
								'registration.account.username.label'
							)}
							helperText={t('registration.account.username.info')}
							fullWidth
							autoComplete="username"
							inputProps={{
								'aria-label': t(
									'registration.account.username.label'
								),
								'readOnly': true
							}}
							InputProps={{
								readOnly: true,
								endAdornment: !loginRetry && (
									<InputAdornment position="end">
										<IconButton
											edge="end"
											onClick={handleReroll}
											aria-label={diceLabel}
											title={diceLabel}
											sx={{
												'color':
													registrationMd3.onSurfaceVariant,
												'&:hover': {
													backgroundColor:
														registrationMd3.focusLayer
												},
												'&:focus-visible': {
													outline: `2px solid ${registrationMd3.focus}`,
													outlineOffset: 2
												}
											}}
										>
											<Box
												component="img"
												src={genDiceIcon}
												alt=""
												sx={{ width: 20, height: 20 }}
											/>
										</IconButton>
									</InputAdornment>
								)
							}}
						/>
						{/* #1486: the platform may hide a temporary guest's
						    password; the account still gets the generated one. */}
						{!hidePasswordField && (
							<OrisoTextField
								value={password}
								placeholder={t(
									'registration.account.password.label'
								)}
								helperText={t('anonymousChat.password.warning')}
								fullWidth
								autoComplete="new-password"
								inputProps={{
									'aria-label': t(
										'registration.account.password.label'
									),
									'readOnly': true
								}}
								InputProps={{
									readOnly: true
								}}
							/>
						)}
						{guestChooses && (
							<Box
								data-testid="invite-account-choice"
								sx={{ mt: 2 }}
							>
								<Typography sx={registrationScreenIntroSx}>
									{t(
										temporaryChosen
											? 'guestAccountMode.entry.temporaryNote'
											: 'guestAccountMode.entry.accountNote'
									)}
								</Typography>
								<Button
									variant="text"
									onClick={() =>
										setTemporaryChosen(
											(current) => !current
										)
									}
									sx={{
										'mt': 1,
										'textTransform': 'none',
										'color': registrationMd3.primaryText,
										'&:focus-visible': {
											outline: `2px solid ${registrationMd3.focus}`,
											outlineOffset: 2
										}
									}}
								>
									{t(
										temporaryChosen
											? 'guestAccountMode.entry.withAccount'
											: 'guestAccountMode.entry.withoutAccount'
									)}
								</Button>
							</Box>
						)}
						{askPostcode && (
							<DirectLinkPostcodeField
								value={postcode}
								onChange={setPostcode}
								showError={postcodeTried}
							/>
						)}
						{loginRetry && (
							<Typography
								role="status"
								sx={{
									mt: 3,
									...registrationScreenIntroSx
								}}
							>
								{t('registration.accountCreated.retry')}
							</Typography>
						)}
						<Button
							fullWidth
							variant="contained"
							onClick={handleContinue}
							sx={{
								'mt': 3,
								'textTransform': 'none',
								'backgroundColor': registrationMd3.primary,
								'color': registrationMd3.onPrimary,
								'&:hover': {
									backgroundColor: registrationMd3.primaryDark
								},
								'&:focus-visible': {
									outline: `2px solid ${registrationMd3.focus}`,
									outlineOffset: 2
								}
							}}
						>
							{t('anonymousChat.pseudonym.continueWithSelection')}
						</Button>
						{directLink &&
							token &&
							!loginRetry &&
							directLink.context.accessMode !== 'GUESTS_ONLY' && (
								<Button
									fullWidth
									href={loginPathForDirectLink(token)}
									data-cy="direct-link-login"
									sx={{
										mt: 1,
										textTransform: 'none',
										color: registrationMd3.primaryText
									}}
								>
									{t('directLink.entry.haveAccount')}
								</Button>
							)}
					</Box>
				)}
				{status === 'error' && (
					<div>
						<h3>
							{t(
								dpaFailure
									? `${dpaFailure.key}.title`
									: resumeFailed
										? 'inviteLink.resume.title'
										: 'inviteLink.error.title'
							)}
						</h3>
						<p>
							{resumeFailed
								? t('inviteLink.resume.message')
								: errorMessage}
						</p>
						{(resumeFailed || dpaFailure?.retryable) && (
							<Button
								onClick={() => {
									hasRunRef.current = false;
									setResumeFailed(false);
									setDpaFailure(null);
									setStatus('loading');
									setResumeAttempt((attempt) => attempt + 1);
								}}
							>
								{t('inviteLink.resume.retry')}
							</Button>
						)}
					</div>
				)}
			</Box>
		</StageLayout>
	);
};

/**
 * #2252: the entry page before the call waiting room opens. It moves on by
 * itself at `callOpensAt` for a call; the chat is open at once.
 */
const InvitationBeforeStartPage = ({
	context,
	token,
	onContinue,
	onOpenChat
}: {
	context: InviteLinkContext;
	token: string;
	/** The waiting room opened: on to the call (or the chat). */
	onContinue: () => void;
	/** The person chose the chat before the call opens. */
	onOpenChat: () => void;
}) => {
	const start = new Date(context.appointmentStartTime ?? NaN);
	const end = new Date(context.appointmentEndTime ?? NaN);
	const opensAtMs = Date.parse(context.callOpensAt ?? '');
	const isCall = context.chatType === 'AUDIO' || context.chatType === 'VIDEO';
	useEffect(() => {
		if (!isCall || !Number.isFinite(opensAtMs)) return undefined;
		const opens = new Date(opensAtMs);
		let timer: number;
		/* setTimeout fires at once beyond ~24.8 days: wait in capped steps. */
		const arm = () => {
			if (Date.now() >= opensAtMs) {
				onContinue();
				return;
			}
			timer = window.setTimeout(arm, timerDelay(opens));
		};
		timer = window.setTimeout(arm, timerDelay(opens));
		return () => window.clearTimeout(timer);
	}, [opensAtMs, isCall, onContinue]);
	return (
		<InvitationBeforeStart
			slot={{ start, end }}
			callOpensAt={new Date(opensAtMs)}
			onAddToCalendar={() =>
				downloadInvitationIcs({ slot: { start, end }, token })
			}
			onOpenChat={onOpenChat}
		/>
	);
};
