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
	knockBlockedUntil,
	MessageOffer,
	messageOffer as offerFor,
	rememberKnockBlock,
	signedInAccount
} from '../call/knockFallback/knockFallback';
import {
	DeclineReply,
	declineReplyFrom
} from '../call/declineReply/declineReply';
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
	 * B14: why the dialog offers "Nachricht hinterlassen" now — while
	 * waiting (from the first second), after a refusal, or while the
	 * counsellor blocks knocks. `null`: not here.
	 */
	messageOffer: MessageOffer;
	/** Until when the counsellor blocks knocks; `null` when not. */
	blockedUntilMs: number | null;
	/** FE#2584: the counsellor's quick reply with the refusal. */
	reply: DeclineReply | null;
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
	const [reply, setReply] = useState<DeclineReply | null>(null);
	const knockingAgain = useRef(false);
	/* B14: a refusal with "Störungen verhindern" blocks knocks until a
	   time. The server's answer says so; this device remembers it, so a
	   reopened dialog knows before any answer. */
	const [blockedUntilMs, setBlockedUntilMs] = useState(() =>
		knockBlockedUntil(account(), knock.sessionId)
	);
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (blockedUntilMs === null) return;
		const left = blockedUntilMs - Date.now();
		if (left <= 0) return;
		const timer = window.setTimeout(() => setNow(Date.now()), left + 1);
		return () => window.clearTimeout(timer);
	}, [blockedUntilMs]);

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
				const until = answer.blockedUntil
					? Date.parse(answer.blockedUntil)
					: Number.NaN;
				if (answer.status === 'DECLINED' && until > Date.now()) {
					rememberKnockBlock(account(), current.sessionId, until);
					setBlockedUntilMs(until);
				}
				if (answer.status === 'DECLINED')
					setReply(declineReplyFrom(answer));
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
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `account` is a lookup
	}, [current.knockId, current.sessionId, getKnock, gone, phase, pollMs]);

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
				setReply(null);
				setNow(Date.now());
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
	}, [close, current.joinCall, current.joinExisting, current.token, start]);

	const offer = gone
		? null
		: offerFor({
				phase,
				blockedUntilMs,
				nowMs: Math.max(now, Date.now())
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
		reply,
		blockedUntilMs: offer === 'blocked' ? blockedUntilMs : null,
		leaveMessage
	};
};
