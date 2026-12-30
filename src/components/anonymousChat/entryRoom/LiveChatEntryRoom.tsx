import { useGuestResumeWindow } from '../../sessionCookie/guestResumeWindow';
import { apiGetPublicTenantById } from '../../../api/apiGetTenantTheming';
import type { TenantDataInterface } from '../../../globalState/interfaces';
import { useTenant } from '../../../globalState/provider/TenantProvider';
import { isAskerDisplayNameTypingAllowed } from '../../../utils/askerAccountPolicy';
import { LiveChatEndedDialog } from '../../session/LiveChatEndedDialog';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { renderToString } from 'react-dom/server';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LocaleContext, UserDataContext } from '../../../globalState';
import { LegalLinksContext } from '../../../globalState/provider/LegalLinksProvider';
import LegalLinks from '../../legalLinks/LegalLinks';
import { apiGetAnonymousEnquiryDetails } from '../../../api/apiGetAnonymousEnquiryDetails';
import {
	useQueueInactivityWarning,
	queueIdleSeconds,
	useQueueReadyAnnouncement
} from '../queuePresence/useQueueInactivityWarning';
import { QueueIdleNotice } from '../queuePresence/QueueIdleNotice';
import {
	acceptedWhileAway,
	startQueueGuestPoll
} from '../queuePresence/queueGuestPoll';
import { isQueueGone, leaveExpiredQueue } from '../queuePresence/queueExpiry';
import { QueueExpiredNotice } from '../queuePresence/QueueExpiredNotice';
import { apiGetConsultantAvailability } from '../../../api/apiGetConsultantAvailability';
import { apiGetConsentText } from '../../../api/apiGetConsentText';
import { apiPatchUserData } from '../../../api/apiPatchUserData';
import { apiPutSessionConsent } from '../../../api/apiPutSessionConsent';
import { apiPutSessionData } from '../../../api/apiPutSessionData';
import { isTakenGuestName } from '../../../api/apiRedeemInviteLink';
import {
	DepartmentConsentState,
	resolveEntryRoomConsent,
	toDepartmentConsentState
} from './entryRoomConsent';
import { performLeaveQueueDelete } from '../../pseudonym/leaveQueueDelete';
import { toRegistrationUsername } from '../../registration/accountData/registrationUsername';
import {
	askerIdentityInSet,
	namingSetOf,
	askerPictureToStore,
	keepAskerPicture,
	newAskerIdentity
} from '../../../utils/askerSetPicture';
import { activeAskerAvatarSet } from '../../../utils/avatarSets';
import type { Pseudonym } from '../../../utils/anonName/engine';
import { redirectToInviteSession } from '../../invite/inviteLinkHelpers';
import { translateWithFallback } from '../../../utils/translationFallback';
import { normalizePreferredLanguage } from '../../../utils/normalizePreferredLanguage';
import { EntryRoomShell } from './EntryRoomShell';
import { LiveChatAccess } from './LiveChatAccess';
import { LiveChatWaitingRoom } from './LiveChatWaitingRoom';
import { LiveChatClosed } from './LiveChatClosed';
import { LiveChatChecking } from './LiveChatChecking';
import { useLiveChatAccount } from '../../liveChatConversion/lastingLiveChatAccount';
import { mailTarget } from '../../liveChatConversion/mailTarget';
import { EntryRoomView } from './EntryRoomView';
import {
	readConfirmedEntryName,
	rememberConfirmedEntryName
} from './entryRoomIdentity';
import {
	CLOSED_CONFIRMATION_POLLS,
	createSingleFlightPoll,
	isNobodyLiveConfirmed,
	nextUnavailablePollCount
} from './liveChatAvailability';
import { useConsentContext } from '../../waitingRoom/useConsentContext';

export interface LiveChatEntryRoomProps {
	/** The anonymous session this browser already has for the link. Tokens are set. */
	sessionId?: number;
	/**
	 * A link that has not been redeemed yet. The room asks who is live first
	 * and only redeems — a fresh account, a place in the queue — once the guest
	 * has picked a name. Nobody live: closed, and nothing was created.
	 */
	invite?: {
		/** Unknown while the page still reads the link; the room keeps looking. */
		topicId?: number;
		tenantId?: number | null;
		consultingTypeId?: number;
		/** Redeems the link under `userId` — the User-ID on the chosen card
		 *  becomes the login — sets its tokens, and returns the new session. */
		redeem: (userId: string) => Promise<number>;
	};
	/** The topic slug from the link, for the heading. */
	topicSlug?: string;
}

const POLL_MS = 4000;
/* The details endpoint deliberately maps a transient availability lookup
   failure to zero. One sample is therefore not enough to call the room
   closed; a second consecutive poll confirms that nobody is live
   (`CLOSED_CONFIRMATION_POLLS`, shared with the legacy session dialog). */
/* Before a name the loader is on screen anyway, so the confirming second look
   comes after a second rather than a full poll: closed has to feel immediate. */
const CLOSED_CONFIRMATION_MS = 1000;
/* A rejection is unknown and must not block the person (the endpoint's own
   contract). An outage that persists this many samples opens the door as it
   was before the pre-check; the waiting room's poll takes over from there. */
const UNKNOWN_FALLBACK_FAILURES = 3;

const isEndedStatus = (status: string | undefined): boolean =>
	status === 'DONE' || status === 'IN_ARCHIVE';
/* Per sample. A server that accepts and never answers would otherwise hold
   each one for fetchData's 30 s default, and the fallback above by minutes. */
const AVAILABILITY_SAMPLE_TIMEOUT_MS = 5000;

/**
 * One answer to "who is live for this topic": the number, or `null` when the
 * request failed or timed out — unknown, which never counts as closed.
 */
const askWhoIsLive = (
	topicId: number,
	consultingTypeId: number | undefined,
	request: AbortController
): Promise<number | null> => {
	const deadline = window.setTimeout(
		() => request.abort(),
		AVAILABILITY_SAMPLE_TIMEOUT_MS
	);
	return apiGetConsultantAvailability(
		topicId,
		consultingTypeId,
		request.signal
	)
		.finally(() => window.clearTimeout(deadline))
		.then(
			/* Only a reported count is an answer; an empty or odd body says
			   nothing about who is live. */
			(d) =>
				typeof d?.numAvailableConsultants === 'number'
					? d.numAvailableConsultants
					: null,
			() => null
		);
};

/** How many names the door offers at once (Frank: „drei vier varianten"). */
const NAME_CHOICES = 4;

/**
 * One offer: a picture and the User-ID that goes with it. The User-ID is an
 * animal one under every avatar set; the picture is the admin-chosen set's
 * (ORISO-Admin#1527).
 *
 * The door shows the **User-ID**, not the three-word display name (Frank,
 * 2026-09-10: „wichtig ist, dass wir die User IDs nutzen"). Two reasons. It is
 * the string the guest meets everywhere else in the app, so nothing is minted
 * behind their back; and the display name carried a grammar bug that four
 * names at once made unmissable — the engine appends the adjective without the
 * animal's gender („stilles Löwe"). A User-ID has no adjective and no umlaut:
 * `loewe_shin_4211`.
 */
export interface GuestName {
	identity: Pseudonym;
	/** `animal_name_1234`, umlauts spelled out — what the session stores. */
	userId: string;
}

/**
 * A fresh set of offers. The engine draws with replacement, so the same name
 * can come up twice in four draws; a set with a double in it looks like a bug,
 * hence the dedupe — on the User-ID, because that is what the guest compares.
 * The attempt cap keeps a small language pack from spinning here: a short set
 * is better than a hung door.
 */
const rollGuestNames = (
	locale: string,
	exclude: readonly string[] = []
): GuestName[] => {
	const picked: GuestName[] = [];
	const seen = new Set<string>(exclude);
	for (
		let attempt = 0;
		attempt < NAME_CHOICES * 10 && picked.length < NAME_CHOICES;
		attempt++
	) {
		const identity = newAskerIdentity(locale);
		const userId = toRegistrationUsername(identity);
		if (seen.has(userId)) continue;
		seen.add(userId);
		picked.push({ identity, userId });
	}
	return picked;
};

/**
 * The live chat's entry room — the room before the chat.
 *
 * Replaces the gates that used to live inside `SessionItemComponent`
 * (consent dialog, pseudonym card, waiting-queue bar, closed modal) with one
 * page on the stage. The session component still owns the chat itself: this
 * room leaves the three per-session `sessionStorage` marks it reads
 * (`anonymous-pseudonym-*`, `anonymous-inquiry-consent-*`,
 * `anonymous-waiting-dismissed-*`) and the user-level consent flag on the
 * server, then hands over. Nothing about the chat is re-implemented here.
 *
 * State: `checking` (no session yet: who is live?) → `access` (a name; the
 * link is redeemed on continue) → `waiting` (poll every 4 s: people ahead,
 * available counsellors, status) → `accepted` (status IN_PROGRESS: consent
 * slides in) → hand-over. `closed` is a view of `waiting` while no
 * counsellor is available; it steps back the moment one is.
 */
export const LiveChatEntryRoom = (props: LiveChatEntryRoomProps) => (
	<LiveChatEntryRoomContent key={props.sessionId ?? 'invite'} {...props} />
);

const LiveChatEntryRoomContent = ({
	sessionId: givenSessionId,
	invite,
	topicSlug
}: LiveChatEntryRoomProps) => {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const localeContext = useContext(LocaleContext);
	const locale = localeContext?.locale ?? 'de';
	const tenant = useTenant();
	const inviteTenantId = invite?.tenantId;
	const [inviteTenant, setInviteTenant] =
		useState<TenantDataInterface | null>(null);
	useEffect(() => {
		if (!inviteTenantId || inviteTenantId === tenant?.id) return;
		let current = true;
		void apiGetPublicTenantById(inviteTenantId)
			.then((resolved) => {
				if (current && resolved?.id === inviteTenantId)
					setInviteTenant(resolved);
			})
			.catch(() => undefined);
		return () => {
			current = false;
		};
	}, [inviteTenantId, tenant?.id]);
	const nameSettings =
		!invite || inviteTenantId === tenant?.id
			? tenant?.settings
			: inviteTenant?.id === inviteTenantId
				? inviteTenant?.settings
				: undefined;
	const nameEditable = isAskerDisplayNameTypingAllowed(
		nameSettings,
		'LIVE_CHAT'
	);
	const legalLinks = useContext(LegalLinksContext);
	const tr = useCallback(
		(key: string, fallback: string) =>
			translateWithFallback(t, `liveChat.entry.${key}`, fallback),
		[t]
	);

	const [sessionId, setSessionId] = useState<number | null>(
		givenSessionId ?? null
	);
	const [confirmedName] = useState(() =>
		givenSessionId === undefined
			? null
			: readConfirmedEntryName(givenSessionId)
	);
	/* #2988: a session that already exists (redeemed on arrival, or walked
	   back into after a reload) has its login, and that is the guest's one
	   name: no names to offer, straight on to the queue. */
	const [stage, setStage] = useState<'checking' | 'access' | 'waiting'>(() =>
		givenSessionId === undefined ? 'checking' : 'waiting'
	);
	useEffect(() => {
		if (confirmedName && sessionId !== null)
			rememberConfirmedEntryName(sessionId, confirmedName);
	}, [confirmedName, sessionId]);
	/* #2988: what "Weiter" did for an existing session besides the name. The
	   chat behind the room must not ask for a second name, and the account
	   keeps the language the guest reads (the redeem stores German). Best
	   effort: a failed PATCH must not keep the guest out of the queue. */
	useEffect(() => {
		if (givenSessionId === undefined || confirmedName) return;
		try {
			sessionStorage.setItem(
				`anonymous-pseudonym-${givenSessionId}`,
				'1'
			);
		} catch {
			/* storage restrictions must not block the queue */
		}
		apiPatchUserData({
			preferredLanguage: normalizePreferredLanguage(locale)
		}).catch(() => undefined);
	}, []); // eslint-disable-line react-hooks/exhaustive-deps
	/* 3 Dec 2026: a guest who closes the browser while waiting keeps their
	   place for 15 minutes (`guestResumeWindow`). */
	useGuestResumeWindow(stage === 'waiting' && sessionId !== null);
	const [rolledNames, setNames] = useState<GuestName[]>(() =>
		rollGuestNames(locale)
	);
	/* The tenant may resolve after the names were rolled: the pictures follow
	   its set, and under geometry or persons so does the User-ID (colour +
	   shape or colour + given name, ORISO-Admin#1527). Such a name is never
	   taken back: sign-in
	   drops the tenant for a moment, and the card must keep showing the
	   name the guest chose. */
	const avatarSet = activeAskerAvatarSet();
	/* The cards as they were when the guest pressed join: the tenant may
	   resolve while the join waits, and the login, the saved name and the
	   card must stay the one the guest chose. */
	const [joiningNames, setJoiningNames] = useState<GuestName[] | null>(null);
	const mappedNames = useMemo(
		() =>
			rolledNames.map((name) => {
				const identity = askerIdentityInSet(
					name.identity,
					avatarSet,
					locale
				);
				if (identity === name.identity) return name;
				return namingSetOf(identity) === namingSetOf(name.identity)
					? { ...name, identity }
					: { identity, userId: toRegistrationUsername(identity) };
			}),
		[rolledNames, avatarSet, locale]
	);
	const names = joiningNames ?? mappedNames;
	const [selectedIndex, setSelectedIndex] = useState(0);
	const [customDisplayName, setCustomDisplayName] = useState<string | null>(
		null
	);
	const selectedName =
		nameEditable && customDisplayName !== null
			? customDisplayName
			: (names[selectedIndex]?.userId ?? '');
	const [busy, setBusy] = useState(false);
	const [ahead, setAhead] = useState<number | null>(null);
	const [available, setAvailable] = useState<number | null>(null);
	const [availabilityUnknown, setAvailabilityUnknown] = useState(false);
	const [consecutiveUnavailablePolls, setConsecutiveUnavailablePolls] =
		useState(0);
	const [accepted, setAccepted] = useState(false);
	const [ended, setEnded] = useState(false);
	/* The same for a start that is on its way when the chat ends (#3108). */
	const hasEnded = useRef(false);
	const showEnded = useCallback(() => {
		hasEnded.current = true;
		setEnded(true);
	}, []);
	/* A guest who leaves by themselves is signed out; no ended dialog. */
	const leaving = useRef(false);
	const [department, setDepartment] = useState<{
		agencyId: number;
		topicId: number;
	} | null>(null);
	const [closedDismissed, setClosedDismissed] = useState(false);
	const [startFailed, setStartFailed] = useState(false);
	const [leaveFailed, setLeaveFailed] = useState(false);
	const [continueFailed, setContinueFailed] = useState(false);
	/* #2988: the User-ID this room redeemed the link under — the login. A
	   retry after a failed name save keeps it; no other card may become a
	   second name. */
	const redeemedLogin = useRef<GuestName | null>(null);
	const [redeemedLoginKnown, setRedeemedLoginKnown] = useState(false);
	/* Names rolled before the tenant resolved to geometry or persons were
	   renamed to colour + shape or colour + given name above; keep those, so a later fallback cannot bring the
	   animal names back. Adjusted while rendering, not in an effect, and
	   never once a login was redeemed. */
	if (
		avatarSet !== 'animals' &&
		!redeemedLoginKnown &&
		joiningNames === null &&
		rolledNames.some((name) => namingSetOf(name.identity) !== avatarSet)
	)
		setNames(names);
	const cancelled = useRef(false);
	useEffect(
		() => () => {
			cancelled.current = true;
		},
		[]
	);

	const topicName = useMemo(
		() =>
			topicSlug
				? decodeURIComponent(topicSlug).replace(/-/g, ' ').trim()
				: '',
		[topicSlug]
	);
	const kicker = topicName
		? `${tr('kicker', 'Live-Chat')} · ${topicName}`
		: tr('kicker', 'Live-Chat');

	/* The link markup the sentence's `{{legal_links}}` token is replaced with.
	   The backend cannot render it: the targets come from this frontend's
	   deployment configuration (ADR-021 decision 5). */
	const legalLinksHtml = useMemo(
		() =>
			renderToString(
				<LegalLinks
					legalLinks={legalLinks}
					filter={(l) => l.registration}
					/* The parameters the dialog lookup uses, so every legal
					   anchor in the sentence is recognised as one. */
					params={{ aid: null }}
					/* Without it the two links glue into
					   "DatenschutzerklärungImpressum" — the sanitizer
					   drops `class`, so a CSS separator cannot survive.
					   Same delimiter the registration's consent sentence
					   passes. */
					delimiter={', '}
				/>
			),
		[legalLinks]
	);

	/* The platform's consent sentence, exactly as the old gate built it. It is
	   the right text only when the department has no wording of its own; a
	   department that does have one governs the advice seeker instead. */
	const platformConsentHtml = useMemo(
		() =>
			t('anonymousConsent.label.text', {
				interpolation: { escapeValue: false },
				legal_links: legalLinksHtml
			}),
		[legalLinksHtml, t]
	);

	/* Product-owned fallback for an agency without a usable published policy.
	   It is intentionally a warning rather than a gate: the customer sees the
	   missing-policy risk, the configured legal links and the cookie disclosure,
	   and decides whether to continue with the existing checkbox. */
	const missingPolicyHtml = useMemo(
		() =>
			t('anonymousConsent.label.missingPolicy', {
				interpolation: { escapeValue: false },
				legal_links: legalLinksHtml
			}),
		[legalLinksHtml, t]
	);

	/**
	 * The department's own consent sentence, resolved from (agencyId, topicId).
	 *
	 * `idle` while the coordinate is unknown — the enquiry carries no agency,
	 * or the backend predates ORISO-UserService#1141 and does not send one.
	 * An absent or unavailable policy uses the fixed risk warning. An unavailable
	 * response keeps retrying in the background, but never blocks the customer.
	 */
	const [departmentConsent, setDepartmentConsent] =
		useState<DepartmentConsentState>({ status: 'idle' });

	const consentNames = useConsentContext(department);
	const consent = useMemo(() => {
		const resolved = resolveEntryRoomConsent({
			hasDepartment: department !== null,
			department: departmentConsent,
			platformHtml: platformConsentHtml,
			missingPolicyHtml,
			legalLinksHtml,
			locale,
			context: consentNames.context
		});
		return {
			...resolved,
			readable: resolved.readable && !consentNames.pending
		};
	}, [
		consentNames.context,
		consentNames.pending,
		department,
		departmentConsent,
		legalLinksHtml,
		locale,
		missingPolicyHtml,
		platformConsentHtml
	]);

	const storageKey = (name: string) => `anonymous-${name}-${sessionId}`;
	const mark = (name: string, value = '1') => {
		try {
			sessionStorage.setItem(storageKey(name), value);
		} catch {
			/* ignore */
		}
	};

	/* A → B: persist the session alias; account PATCH only preserves locale.
	   Asker displayName on account PATCH is not a supported persistence path. */
	const handleContinue = useCallback(async () => {
		if (busy) return;
		const chosen = redeemedLogin.current ?? names[selectedIndex];
		const alias = (
			nameEditable && customDisplayName !== null
				? customDisplayName
				: (chosen?.userId ?? '')
		).trim();
		if (!chosen || !alias || alias.length > 255) return;
		setJoiningNames(names);
		setBusy(true);
		setContinueFailed(false);
		try {
			/* The link is redeemed here, not on arrival: an account and a place
			   in the queue only for somebody who has chosen to wait. A retry
			   after a failed name keeps the session the first attempt made. */
			let id = sessionId;
			if (id === null) {
				if (!invite) return;
				/* The last positive sample can be seconds old. Ask once more
				   right before an account and a queue entry are created; an
				   answered zero is closed, an unknown answer does not block. */
				if (invite.topicId !== undefined) {
					const ask = () =>
						askWhoIsLive(
							invite.topicId as number,
							invite.consultingTypeId,
							new AbortController()
						);
					let liveNow = await ask();
					/* One zero may be the server's own failed lookup: here too it
					   takes a second one, a second later, to turn somebody away. */
					if (liveNow === 0 && !cancelled.current) {
						await new Promise((resolve) =>
							window.setTimeout(resolve, CLOSED_CONFIRMATION_MS)
						);
						liveNow = await ask();
					}
					if (cancelled.current) return;
					if (liveNow === 0) {
						/* Say so — also after "Ich warte", which had dismissed it. */
						setClosedDismissed(false);
						/* A real answer ends the outage fallback: "Ich warte" waits
						   for the next one instead of reopening the names. */
						setAvailabilityUnknown(false);
						setAvailable(0);
						setConsecutiveUnavailablePolls(
							CLOSED_CONFIRMATION_POLLS
						);
						return;
					}
				}
				/* The User-ID on the card is the login, not a label on a
				   server-minted `anon_N` account (ORISO-Frontend#2346). */
				id = await invite.redeem(chosen.userId);
				if (cancelled.current) return;
				/* #2988: from here only the login can be the name. */
				redeemedLogin.current = chosen;
				setRedeemedLoginKnown(true);
				setNames([chosen]);
				setJoiningNames([chosen]);
				setSelectedIndex(0);
				setSessionId(id);
				/* Door samples describe the door, not this session: from here
				   only the session's own enquiry details may call it closed. */
				setAvailable(null);
				setConsecutiveUnavailablePolls(0);
				/* ORISO-Admin#1527: a picture of the admin-chosen set is not
				   in the User-ID; store it now that the guest is signed in. */
				await keepAskerPicture(
					(avatarId) => apiPatchUserData({ avatarId }),
					askerPictureToStore(chosen.identity.avatar)
				);
				if (cancelled.current) return;
			}
			/* One name, everywhere: the counsellor's queue shows the same
			   string the guest just picked. */
			await apiPutSessionData(id, {
				displayName: alias
			});
			if (cancelled.current) return;
			/* The redeem creates the account without a language, so the server
			   stores German; keep the one the guest is reading, or the app
			   switches to German when it boots after the gate. The server only
			   takes ISO codes: 'de@informal' would fail the whole PATCH. */
			await apiPatchUserData({
				preferredLanguage: normalizePreferredLanguage(locale)
			});
			if (cancelled.current) return;
			rememberConfirmedEntryName(id, alias);
			if (!cancelled.current) setStage('waiting');
		} catch (error) {
			/* Somebody took the rolled User-ID between offer and Join: nothing
			   was created, so offer fresh names and let the guest pick again. */
			if (isTakenGuestName(error)) {
				if (!cancelled.current) {
					setJoiningNames(null);
					setNames(rollGuestNames(locale, [chosen.userId]));
					setSelectedIndex(0);
					setContinueFailed(true);
				}
				return;
			}
			/* Without this the door swallowed the failure: the stage stayed on
			   `access` and nothing said why. */
			console.error('live chat entry: could not store the name', error);
			if (!cancelled.current) setContinueFailed(true);
		} finally {
			if (!cancelled.current) {
				setBusy(false);
				/* After the redeem only the login is offered, as it is. */
				if (redeemedLogin.current === null) setJoiningNames(null);
			}
		}
	}, [
		busy,
		names,
		selectedIndex,
		nameEditable,
		customDisplayName,
		sessionId,
		invite,
		locale
	]); // eslint-disable-line react-hooks/exhaustive-deps

	/* Before any session: who is live for this topic, on the public endpoint
	   that needs no account. An answered zero needs a second look, because the
	   server reports its own failed lookup as nobody. A rejected request is
	   unknown and changes nothing — the waiting room's poll has always ignored
	   rejections — so the room keeps looking rather than calling it closed. */
	const topicId = invite?.topicId;
	const consultingTypeId = invite?.consultingTypeId;
	useEffect(() => {
		if (sessionId !== null || topicId === undefined) return undefined;
		let stop = false;
		let timer: number | undefined;
		let zeros = 0;
		let failures = 0;
		let inFlight: AbortController | undefined;
		const sample = (): Promise<number | null> => {
			inFlight = new AbortController();
			return askWhoIsLive(topicId, consultingTypeId, inFlight);
		};
		const run = async () => {
			const next = await sample();
			if (stop) return;
			if (next === null) {
				failures += 1;
				if (failures === UNKNOWN_FALLBACK_FAILURES)
					setAvailabilityUnknown(true);
			} else {
				failures = 0;
				setAvailabilityUnknown(false);
				zeros = nextUnavailablePollCount(zeros, next);
				setAvailable(next);
				setConsecutiveUnavailablePolls(zeros);
			}
			timer = window.setTimeout(
				run,
				zeros === 1 ? CLOSED_CONFIRMATION_MS : POLL_MS
			);
		};
		void run();
		return () => {
			stop = true;
			window.clearTimeout(timer);
			inFlight?.abort();
		};
	}, [sessionId, topicId, consultingTypeId]);

	/* Somebody is live — or nobody can tell — : the names step in. */
	useEffect(() => {
		if (
			stage === 'checking' &&
			((available !== null && available > 0) || availabilityUnknown)
		)
			setStage('access');
	}, [stage, available, availabilityUnknown]);

	const queueInactivity = useQueueInactivityWarning(
		stage === 'waiting' && !accepted && !ended && sessionId !== null
	);
	useQueueReadyAnnouncement(accepted && !ended);

	/* B: the queue, every 4 s — same endpoint and cadence the session used. */
	useEffect(() => {
		if (stage !== 'waiting' || accepted || ended || sessionId === null)
			return undefined;
		let stop = false;
		/* One poll in flight: overlapping answers could land out of order and
		   feed the confirmed-zero rule non-consecutive samples (#1270). */
		const pollOnce = createSingleFlightPoll();
		const fetchPoll = (signal: AbortSignal) =>
			apiGetAnonymousEnquiryDetails(sessionId, signal, queueIdleSeconds())
				.then((d) => {
					/* A poll given up on after 15 s is stale: keep the last
					   known state. */
					if (stop || signal.aborted) return;
					// Too long inactive: thrown out, back to the start.
					if (isQueueGone({ answer: d })) {
						stop = true;
						void leaveExpiredQueue(sessionId);
						return;
					}
					if (typeof d?.peopleAhead === 'number')
						setAhead(d.peopleAhead);
					const nextAvailable =
						typeof d?.numAvailableConsultants === 'number'
							? d.numAvailableConsultants
							: null;
					setAvailable(nextAvailable);
					setConsecutiveUnavailablePolls((previous) =>
						nextUnavailablePollCount(previous, nextAvailable)
					);
					/* The department coordinate is bound at registration, so it
					   arrives on the very first poll — the sentence is fetched
					   while the person waits and is ready long before anyone
					   accepts. Set once; the enquiry does not move department. */
					const agencyId = d?.agencyId;
					const topicId = d?.mainTopicId;
					if (
						typeof agencyId === 'number' &&
						typeof topicId === 'number'
					) {
						setDepartment((prev) => prev ?? { agencyId, topicId });
					}
					if (d?.status === 'IN_PROGRESS') setAccepted(true);
					if (isEndedStatus(d?.status) && !leaving.current)
						showEnded();
				})
				.catch((error: Error) => {
					// The access is deleted: the place ran out meanwhile.
					if (stop || !isQueueGone({ error })) return;
					stop = true;
					void leaveExpiredQueue(sessionId);
				});
		// Hidden page: no sign of life, so the server calls the guest asleep
		// after 15 seconds and the warning tells them (Staging demo, Dec 2026).
		const stopPolling = startQueueGuestPoll({
			poll: () => pollOnce(fetchPoll),
			intervalMs: POLL_MS,
			checkWhileAway: () =>
				void acceptedWhileAway(sessionId).then((yes) => {
					if (yes && !stop) pollOnce(fetchPoll);
				})
		});
		return () => {
			stop = true;
			stopPolling();
		};
	}, [stage, accepted, ended, sessionId, showEnded]);

	/* #3108: accepted, but not started yet. The counsellor may end the chat
	   meanwhile; the room must not go on saying that they are waiting. Also
	   while the page is hidden: the guest's sign-in ends with the chat. A
	   failed poll says nothing and is ignored. */
	useEffect(() => {
		if (!accepted || ended || sessionId === null) return undefined;
		let stop = false;
		const pollOnce = createSingleFlightPoll();
		const timer = window.setInterval(
			() =>
				pollOnce((signal) =>
					apiGetAnonymousEnquiryDetails(sessionId, signal)
						.then((d) => {
							if (
								!stop &&
								!leaving.current &&
								isEndedStatus(d?.status)
							)
								showEnded();
						})
						.catch(() => undefined)
				),
			POLL_MS
		);
		return () => {
			stop = true;
			window.clearInterval(timer);
		};
	}, [accepted, ended, sessionId, showEnded]);

	/* Fetch as soon as the coordinate is known. A transient failure shows the
	   non-blocking warning immediately and keeps retrying, so published wording
	   can replace it if the service recovers while the customer is waiting. */
	useEffect(() => {
		if (!department || departmentConsent.status === 'ok') return undefined;
		let stop = false;
		const load = () =>
			apiGetConsentText(department.agencyId, department.topicId)
				.then((result) => {
					if (stop) return;
					setDepartmentConsent(toDepartmentConsentState(result));
				})
				.catch(() => {
					if (!stop) setDepartmentConsent({ status: 'unavailable' });
				});
		load();
		const timer = window.setInterval(load, POLL_MS);
		return () => {
			stop = true;
			window.clearInterval(timer);
		};
	}, [department, departmentConsent.status]);

	/* Closed steps back the moment someone is available again. */
	useEffect(() => {
		if (available && available > 0) setClosedDismissed(false);
	}, [available]);

	/* B′ → chat: consent on the account, the three marks for the session
	   component, then the hand-over — a full load, as the redeem did before,
	   so the app boots with the tokens the redeem set. */
	const handleAccept = useCallback(async () => {
		if (sessionId === null) return false;
		if (busy) return false;
		setStartFailed(false);
		setBusy(true);
		try {
			/* #2988: the language rides along with the consent, so a guest
			   whose room skipped "Weiter" (an existing session) keeps it even
			   if the best-effort save on mount failed; this one is retried. */
			await apiPatchUserData({
				dataPrivacyConfirmation: true,
				termsAndConditionsConfirmation: true,
				preferredLanguage: normalizePreferredLanguage(locale)
			});
			/* Ended meanwhile: the ended dialog is up, and going on to the
			   chat would take it away again. */
			if (hasEnded.current) return false;
			/* Pin the agreement to the exact wording that was on screen
			   (ADR-022 decision 2). The account-level flag above records only
			   *that* somebody agreed; without this pointer a Träger publishing
			   new wording would not invalidate the acceptance, which is what
			   ADR-021 gave the legal texts a version history for. Only the
			   department levels carry a version — Träger and platform wording
			   lives in TenantService and has none, so there is nothing to pin
			   and the account flag stands alone, exactly as before.

			   Best-effort on purpose: the consent is already recorded on the
			   account, so a failure here must not strand somebody in the entry
			   room over a pointer the server treats as a refinement. */
			if (typeof consent.versionId === 'number') {
				try {
					await apiPutSessionConsent(sessionId, consent.versionId);
				} catch {
					/* keep going — the account-level confirmation carries it */
				}
			}
			if (hasEnded.current) return false;
			mark('inquiry-consent');
			mark('waiting-dismissed');
			redirectToInviteSession(sessionId);
			/* The page is being replaced: the closing animation keeps its
			   cover on until it is, instead of opening onto this room again,
			   and hands it to the next document as the page goes
			   (closingHandover), which reveals onto the message field. */
			return new Promise<void>(() => undefined);
		} catch {
			if (!cancelled.current) {
				setBusy(false);
				setStartFailed(true);
			}
			// The person stays: the closing animation need not wait for a chat.
			return false;
		}
	}, [busy, sessionId, consent, locale]); // eslint-disable-line react-hooks/exhaustive-deps

	const handleLeave = useCallback(async () => {
		if (sessionId === null) return;
		setBusy(true);
		setLeaveFailed(false);
		leaving.current = true;
		await performLeaveQueueDelete(sessionId, {
			onFailure: () => {
				leaving.current = false;
				if (!cancelled.current) {
					setLeaveFailed(true);
					setBusy(false);
				}
			}
		});
	}, [sessionId]);

	/* Before redemption "write instead" is a new registration. Afterwards it
	   keeps the guest account, so only where the tenant allows that (FE#2798). */
	const entryUserId = useContext(UserDataContext)?.userData?.userId;
	const { conversionPageUseful } = useLiveChatAccount(
		sessionId !== null,
		entryUserId
	);
	const mailOffered = sessionId === null || conversionPageUseful;

	const goToMail = useCallback(() => {
		if (sessionId === null) navigate(mailTarget(null));
		else
			navigate(mailTarget(sessionId), {
				state: { topicId: department?.topicId ?? invite?.topicId }
			});
	}, [navigate, sessionId, department?.topicId, invite?.topicId]);

	const nobodyLive = isNobodyLiveConfirmed(
		available,
		consecutiveUnavailablePolls
	);
	const closed =
		nobodyLive &&
		!closedDismissed &&
		(sessionId === null
			? stage !== 'waiting' && !busy
			: stage === 'waiting' && !accepted && !ended);
	/* "Ich warte" with a session dismisses the closed page, but the room that is
	   left must not pretend a counsellor is about to answer (#1270). Driven by
	   the same confirmed signal as `closed`, so it clears itself the moment the
	   poll sees somebody live again. */
	const waitingNobodyLive =
		nobodyLive && stage === 'waiting' && sessionId !== null && !accepted;
	const statusLine = ended
		? t('liveChat.ended.title')
		: closed
			? tr('status.closed', 'Gerade geschlossen')
			: stage === 'checking'
				? closedDismissed
					? tr(
							'status.waitingForLive',
							'Wir warten, bis jemand live ist'
						)
					: tr('status.checking', 'Wer ist gerade live?')
				: stage === 'access'
					? tr('status.access', 'Ihr Zugang für dieses Gespräch')
					: accepted
						? tr(
								'status.accepted',
								'Eine Beraterin hat Ihr Gespräch angenommen'
							)
						: waitingNobodyLive
							? tr('status.nobodyLive', 'Gerade ist niemand live')
							: tr(
									'status.waiting',
									'Warteraum — freie Beraterin wird gesucht'
								);

	return (
		<EntryRoomShell
			kicker={kicker}
			statusLine={statusLine}
			/* No department: the room's legal links stay the platform's; the
			   accepting centre's documents come with the consent sheet
			   (Gate 2, ADR-022; Frank, 2026-10-28). */
		>
			{/* One view at a time slides in; the frame and the stage stay. */}
			<EntryRoomView key={closed ? 'closed' : stage}>
				{stage === 'checking' && !closed && (
					<LiveChatChecking
						text={
							closedDismissed
								? tr(
										'checking.waiting',
										'Wir warten mit Ihnen, bis jemand live ist …'
									)
								: tr(
										'checking.text',
										'Wir schauen, wer gerade live ist …'
									)
						}
					/>
				)}
				{stage === 'access' && !closed && (
					<LiveChatAccess
						names={names}
						selectedIndex={selectedIndex}
						busy={busy}
						failed={continueFailed}
						displayName={selectedName}
						editable={nameEditable}
						onDisplayNameChange={setCustomDisplayName}
						onSelect={(index) => {
							setSelectedIndex(index);
							setCustomDisplayName(null);
						}}
						rerollDisabled={redeemedLoginKnown}
						onReroll={() => {
							/* #2988: the link is redeemed under its login
							   already; a new set would be a second name. */
							if (redeemedLogin.current) return;
							/* A new set, and the first of it taken: the way on
						   must never need a second click. */
							setNames(rollGuestNames(locale));
							setSelectedIndex(0);
							setCustomDisplayName(null);
						}}
						onContinue={() => {
							void handleContinue();
						}}
					/>
				)}
				{closed && (
					<LiveChatClosed
						onMailCounselling={mailOffered ? goToMail : undefined}
						onLater={() => {
							/* "Ich warte": without a session there is no queue to
						   wait in, so the room waits here and steps on by itself. */
							if (sessionId === null) setStage('checking');
							setClosedDismissed(true);
						}}
					/>
				)}
				{/* Ended: nothing left to agree to or to leave (#3108). */}
				{stage === 'waiting' && !closed && !ended && (
					<LiveChatWaitingRoom
						ahead={ahead}
						nobodyLive={waitingNobodyLive}
						/* Held only while the department lookup is still in flight —
					   a poll that reports the coordinate and IN_PROGRESS together
					   would otherwise show "no policy" for a centre that has one,
					   and let the hand-off record a consent pinning no version.
					   A *failed* lookup never holds; `resolveEntryRoomConsent`
					   owns that distinction. */
						accepted={consent.readable && accepted}
						consentHtml={consent.html}
						department={department}
						busy={busy}
						startFailed={startFailed}
						leaveFailed={leaveFailed}
						onAccept={() => handleAccept()}
						onLeave={handleLeave}
						onMailCounselling={mailOffered ? goToMail : undefined}
					/>
				)}
			</EntryRoomView>
			{/* Back here after being too long inactive in the queue. */}
			<QueueExpiredNotice />
			{ended && <LiveChatEndedDialog endedBy={null} />}
			<QueueIdleNotice
				notice={queueInactivity.notice}
				minutesLeft={queueInactivity.minutesLeft}
				muted={queueInactivity.muted}
				onClose={queueInactivity.dismissNotice}
				onToggleMute={queueInactivity.toggleMute}
			/>
		</EntryRoomShell>
	);
};
