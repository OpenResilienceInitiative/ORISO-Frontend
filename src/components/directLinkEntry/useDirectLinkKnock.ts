import { useCallback, useEffect, useRef, useState } from 'react';
import {
	apiCancelOwnCallKnock,
	apiGetOwnCallKnock,
	apiStartDirectLinkConversation,
	CallKnockStatus,
	isInactiveDirectLinkError,
	isPausedDirectLinkError
} from '../../api/apiDirectLinks';
import {
	KnockWaitPhase,
	nextKnockWaitPhase
} from '../knockWaitDialog/knockWaitPhase';
import {
	forgetPendingKnock,
	PendingKnock,
	pendingKnockFrom,
	rememberPendingKnock
} from './directLinkEntryFlow';
import {
	isQuietAfterDecline,
	KNOCK_UNANSWERED_AFTER_MS,
	MessageOffer,
	messageOffer as offerFor,
	rememberKnockDecline,
	signedInAccount
} from '../call/knockFallback/knockFallback';
import { focusChatComposer } from '../call/askerCallInfo/focusChatComposer';
import {
	recordKnockFallbackChosen,
	recordKnockFallbackOffered
} from '../../utils/observability/knockFallbackTracker';

export interface DirectLinkKnockDeps {
	getKnock: typeof apiGetOwnCallKnock;
	cancelKnock: typeof apiCancelOwnCallKnock;
	/** "Erneut anklopfen" opens the link again, which knocks anew. */
	start: typeof apiStartDirectLinkConversation;
	/** Whose refusal this device remembers (B14): the signed-in account. */
	account: () => string | null;
	/** "Nachricht hinterlassen": the cursor goes into the conversation. */
	focusComposer: () => boolean;
}

const DEFAULT_DEPS: DirectLinkKnockDeps = {
	getKnock: apiGetOwnCallKnock,
	cancelKnock: apiCancelOwnCallKnock,
	start: apiStartDirectLinkConversation,
	account: signedInAccount,
	focusComposer: focusChatComposer
};

/** The dialog polls; the counsellor's answer usually comes within seconds. */
export const KNOCK_POLL_MS = 3_000;

export const phaseForKnockStatus = (
	status: CallKnockStatus | null | undefined
): KnockWaitPhase =>
	status === 'ADMITTED'
		? 'admitted'
		: status === 'DECLINED'
			? 'declined'
			: 'waiting';

export interface DirectLinkKnockState {
	/** The knock waited on now; "Erneut anklopfen" replaces it. */
	knockId: number;
	phase: KnockWaitPhase;
	/** The knock was withdrawn (here or elsewhere): the dialog goes. */
	gone: boolean;
	/** Knocking again was refused because the link was switched off (410). */
	inactive: boolean;
	/** That refusal named the direct link as paused (`DIRECT_LINK_INACTIVE`). */
	paused: boolean;
	cancel: () => void;
	knockAgain: () => void;
	close: () => void;
	/**
	 * B14: why the dialog offers "Nachricht hinterlassen" now — after a
	 * refusal, after a minute without an answer, or at once when the person
	 * knocks again right after a refusal. `null`: not (yet).
	 */
	messageOffer: MessageOffer;
	/**
	 * "Nachricht hinterlassen": withdraws a knock that still waits, closes
	 * the dialog and puts the cursor into the person's own conversation with
	 * the counsellor, which the dialog sits over.
	 */
	leaveMessage: () => void;
}

/**
 * The person's knock on their own direct-link conversation
 * (ORISO-UserService#1479): polls `GET /users/call-knocks/mine/{id}` while
 * waiting and maps the answer onto the knock dialog's phases (#1834). The
 * phase machine is the dialog's own, so a late answer can never skip a step.
 */
export const useDirectLinkKnock = (
	knock: PendingKnock,
	deps: Partial<DirectLinkKnockDeps> = {},
	pollMs = KNOCK_POLL_MS
): DirectLinkKnockState => {
	const { getKnock, cancelKnock, start, account, focusComposer } = {
		...DEFAULT_DEPS,
		...deps
	};
	const [current, setCurrent] = useState(knock);
	const [phase, setPhase] = useState<KnockWaitPhase>(() =>
		phaseForKnockStatus(knock.status)
	);
	const [gone, setGone] = useState(false);
	const [inactive, setInactive] = useState(false);
	const [paused, setPaused] = useState(false);
	const knockingAgain = useRef(false);
	/* B14: when this knock went out, and whether it follows a refusal that
	   this device saw a moment ago (then the counsellor hears it silently). */
	const [knockedAt, setKnockedAt] = useState(() => Date.now());
	const [quiet, setQuiet] = useState(() =>
		isQuietAfterDecline(account(), knock.sessionId)
	);
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (phase !== 'waiting' || gone) return;
		const left = knockedAt + KNOCK_UNANSWERED_AFTER_MS - Date.now();
		if (left <= 0) return;
		const timer = window.setTimeout(() => setNow(Date.now()), left);
		return () => window.clearTimeout(timer);
	}, [gone, knockedAt, phase]);
	/* The refusal is remembered here too, so knocking again right after it
	   says at once that the counsellor cannot talk now. */
	useEffect(() => {
		if (phase === 'declined')
			rememberKnockDecline(account(), knock.sessionId);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- per refusal
	}, [phase]);

	useEffect(() => {
		if (phase !== 'waiting' || gone) return;
		let cancelled = false;
		const poll = async () => {
			try {
				const answer = await getKnock(current.knockId);
				if (cancelled) return;
				if (answer.status === 'CANCELLED') {
					forgetPendingKnock();
					setGone(true);
					return;
				}
				if (
					answer.status === 'ADMITTED' ||
					answer.status === 'DECLINED'
				) {
					setPhase((now) =>
						nextKnockWaitPhase(
							now,
							answer.status === 'ADMITTED'
								? 'admitted'
								: 'declined'
						)
					);
				}
			} catch {
				/* A missed poll is not an answer; the next one asks again. */
			}
		};
		void poll();
		const timer = window.setInterval(poll, pollMs);
		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, [current.knockId, getKnock, gone, phase, pollMs]);

	const cancel = useCallback(() => {
		forgetPendingKnock();
		setGone(true);
		void cancelKnock(current.knockId).catch(() => undefined);
	}, [cancelKnock, current.knockId]);

	const close = useCallback(() => {
		forgetPendingKnock();
		setGone(true);
	}, []);

	const knockAgain = useCallback(() => {
		if (knockingAgain.current) return;
		// Without the link (a knock adopted from another device) or when the
		// link refuses, there is nothing to wait for: the dialog goes.
		if (!current.token) {
			close();
			return;
		}
		knockingAgain.current = true;
		start(current.token)
			.then((conversation) => {
				const fresh = pendingKnockFrom(current.token, conversation);
				if (!fresh) {
					// DIRECT: the link lets the person in without a knock now.
					setPhase((now) =>
						nextKnockWaitPhase(
							nextKnockWaitPhase(now, 'knockAgain'),
							'admitted'
						)
					);
					return;
				}
				const next = {
					...fresh,
					joinExisting: current.joinExisting,
					joinCall: current.joinCall
				};
				rememberPendingKnock(next);
				setCurrent(next);
				setKnockedAt(Date.now());
				setNow(Date.now());
				setQuiet(isQuietAfterDecline(account(), next.sessionId));
				setPhase((now) => {
					const waiting = nextKnockWaitPhase(now, 'knockAgain');
					return next.status === 'ADMITTED'
						? nextKnockWaitPhase(waiting, 'admitted')
						: waiting;
				});
			})
			.catch(async (error) => {
				/* The dialog goes either way; a switched-off link says why,
				   so the reason is read before it goes. */
				const refusedAsPaused = await isPausedDirectLinkError(error);
				setInactive(isInactiveDirectLinkError(error));
				setPaused(refusedAsPaused);
				close();
			})
			.finally(() => {
				knockingAgain.current = false;
			});
	}, [
		account,
		close,
		current.joinCall,
		current.joinExisting,
		current.token,
		start
	]);

	const offer = offerFor({
		phase,
		waitedMs: gone ? null : now - knockedAt,
		quiet
	});
	/* Measured once per knock and reason, however often this renders. */
	const offered = useRef(new Set<string>());
	useEffect(() => {
		if (!offer) return;
		const key = `${current.knockId}:${offer}`;
		if (offered.current.has(key)) return;
		offered.current.add(key);
		recordKnockFallbackOffered(offer);
	}, [current.knockId, offer]);

	const leaveMessage = useCallback(() => {
		if (offer) recordKnockFallbackChosen(offer);
		if (phase === 'waiting') cancel();
		else close();
		/* After the dialog has gone, so the focus is not trapped in it. */
		window.setTimeout(() => focusComposer(), 0);
	}, [cancel, close, focusComposer, offer, phase]);

	return {
		knockId: current.knockId,
		phase,
		gone,
		inactive,
		paused,
		cancel,
		knockAgain,
		close,
		messageOffer: offer,
		leaveMessage
	};
};
