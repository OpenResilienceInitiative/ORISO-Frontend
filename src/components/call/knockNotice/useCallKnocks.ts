import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Snackbar } from '../../m3Snackbar/M3Snackbar';
import {
	appSnackbarStack,
	SnackbarStack
} from '../../m3Snackbar/snackbarStack';
import { playEventSound } from '../../../utils/notificationSettings/soundPlayback';
import { recordKnockRing } from '../../../utils/observability/knockFallbackTracker';
import {
	CallKnock,
	CallKnockScope,
	KnockingPerson,
	knockerName,
	newKnockIds,
	scopeQuery
} from './callKnockModel';
import {
	CallKnockTransport,
	httpCallKnockTransport
} from './callKnockTransport';
import {
	canDeclineWithMessage,
	clockTime,
	DeclinePreference,
	knockBlockedUntil,
	quietUntil,
	readDeclinePreference,
	rememberDeclinePreference,
	rememberKnockBlock,
	signedInAccount
} from '../knockFallback/knockFallback';
import { apiSendMessage } from '../../../api/apiSendMessage';
import type { DeclineReply } from '../declineReply/declineReply';
import { sendDeclineReply } from '../declineReply/sendDeclineReply';

/**
 * B14: the counsellor's message from a refusal, as an ordinary encrypted
 * chat message of theirs in the person's conversation.
 */
export const sendDeclineMessageToChat = async (
	knock: CallKnock,
	message: string
): Promise<void> => {
	if (knock.sessionId === undefined) return;
	await apiSendMessage(message, knock.sessionId, true, true, knock.sessionId);
};

/** A short, quiet chime — the counsellor is talking to somebody. */
export const playKnockSound = (): void => playEventSound('chime', 0.6);

const FAILURE_MS = 8000;

export type CallKnockBusy = number | 'all' | null;

export interface UseCallKnocksOptions {
	/** Only while the counsellor is in a call. */
	enabled: boolean;
	/**
	 * The call the knocks belong to. Without one nothing is asked: the notice
	 * and "Alle einlassen" must never reach the counsellor's other calls.
	 */
	scope: CallKnockScope | null;
	transport?: CallKnockTransport;
	playSound?: () => void;
	/** Where a failed decision is reported. */
	snackbarStack?: SnackbarStack;
	/**
	 * The signed-in counsellor (default: the signed-in Matrix account). A
	 * block chosen with "Störungen verhindern" and the last decline are
	 * kept for it on this device (B14).
	 */
	account?: string | null;
	/** Where the message from a refusal goes; default: the person's chat. */
	sendDeclineMessage?: (knock: CallKnock, message: string) => Promise<void>;
	/**
	 * The people knocking are advice seekers (Direkteinladung): only then may
	 * the emergency note go along (Frank, 8 Dec 2026).
	 */
	adviceSeekers?: boolean;
}

export interface CallKnocksState {
	people: KnockingPerson[];
	busy: CallKnockBusy;
	admit: (knockId: number) => Promise<void>;
	/**
	 * Without a decision, a plain dismissal. With one (B14): its message goes
	 * to the person's chat, its minutes block the conversation, and both are
	 * offered again next time.
	 */
	decline: (
		knockId: number,
		decision?: DeclinePreference,
		/**
		 * FE#2584: a quick reply. It belongs to this one knock, so it goes
		 * along whoever else is waiting; the chat gets it too where a message
		 * may go there.
		 */
		reply?: DeclineReply
	) => Promise<void>;
	admitAll: () => Promise<void>;
	/** B14: "Ton aus" for this knock; pressed again, the sound is back. */
	mute: (knockId: number) => void;
	/**
	 * B14: a message and a quiet time are offered — exactly one person
	 * knocks, in a conversation of their own (`canDeclineWithMessage`).
	 */
	messageAllowed: boolean;
	/** B14: the emergency note may go along (advice seekers only). */
	emergencyAllowed: boolean;
	/** B14: the last message and minutes, offered again. */
	declinePreference: DeclinePreference;
	/** B14: the server keeps the block (else the minutes only keep it silent). */
	blockSupported: boolean;
}

/**
 * The people knocking on the counsellor's current call
 * (ORISO-Frontend#1892): who they are, a chime for every new one, and the
 * three decisions. A decision takes the person off the list as soon as the
 * server confirms it. One decision at a time: a second one waits until the
 * first has landed, so two can never contradict each other.
 */
export const useCallKnocks = ({
	enabled,
	scope,
	transport = httpCallKnockTransport,
	playSound = playKnockSound,
	snackbarStack = appSnackbarStack,
	account = null,
	sendDeclineMessage = sendDeclineMessageToChat,
	adviceSeekers = false
}: UseCallKnocksOptions): CallKnocksState => {
	const { t, i18n } = useTranslation();
	const locale = i18n?.language;
	const [knocks, setKnocks] = useState<CallKnock[]>([]);
	const knocksRef = useRef<CallKnock[]>([]);
	knocksRef.current = knocks;
	const [busy, setBusy] = useState<CallKnockBusy>(null);
	const busyRef = useRef<CallKnockBusy>(null);
	const known = useRef<Set<number>>(new Set());
	const playRef = useRef(playSound);
	playRef.current = playSound;
	const accountRef = useRef(account);
	accountRef.current = account;
	const who = () => accountRef.current ?? signedInAccount();
	/* B14: blocked with "Störungen verhindern" — shown, but silent. */
	const blockedUntil = useCallback(
		(knock: CallKnock) => knockBlockedUntil(who(), knock.sessionId),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs
		[]
	);
	const [muted, setMuted] = useState<ReadonlySet<number>>(new Set());
	const [declinePreference, setDeclinePreference] = useState(() =>
		readDeclinePreference(who())
	);
	/* The account may be known only later (the Matrix client starts after
	   the hook), or change: then offer that account's last decline
	   (CodeRabbit review). */
	const resolvedAccount = who();
	const shownFor = useRef(resolvedAccount);
	useEffect(() => {
		if (shownFor.current === resolvedAccount) return;
		shownFor.current = resolvedAccount;
		setDeclinePreference(readDeclinePreference(resolvedAccount));
	}, [resolvedAccount]);
	const sendRef = useRef(sendDeclineMessage);
	sendRef.current = sendDeclineMessage;

	// The scope object may be new on every render; its query is what counts.
	const scopeKey = scope ? scopeQuery(scope) : null;
	const scopeRef = useRef(scope);
	scopeRef.current = scope;

	useEffect(() => {
		setKnocks([]);
		known.current = new Set();
		const current = scopeRef.current;
		if (!enabled || !current) return undefined;
		return transport.watchPending(current, (next) => {
			const fresh = new Set(newKnockIds(known.current, next));
			const arrived = next.filter((k) => fresh.has(k.id));
			// B14: somebody knocking again right after "Ablehnen" does not ring.
			const silent = arrived.map((k) => blockedUntil(k) !== null);
			silent.forEach((blocked) =>
				recordKnockRing({ blocked, audible: !blocked })
			);
			if (silent.includes(false)) playRef.current();
			known.current = new Set(next.map((k) => k.id));
			setKnocks(next);
		});
	}, [enabled, scopeKey, transport, blockedUntil]);

	const notify = useCallback(
		(message: string) => {
			snackbarStack.enqueue({
				announcement: message,
				autoHideDuration: FAILURE_MS,
				render: ({ dismiss }) =>
					React.createElement(M3Snackbar, {
						placement: 'inline',
						role: 'status',
						message,
						onClose: dismiss,
						closeLabel: t('app.close'),
						sx: { maxWidth: 'none' }
					})
			});
		},
		[snackbarStack, t]
	);
	const failed = useCallback(
		() => notify(t('groupChat.joinRequest.failed')),
		[notify, t]
	);

	const decide = useCallback(
		async (
			key: Exclude<CallKnockBusy, null>,
			request: () => Promise<void>
		) => {
			if (busyRef.current !== null) return;
			// Only who was on the list when asked: a later arrival still waits.
			const decided =
				key === 'all' ? knocksRef.current.map((k) => k.id) : [key];
			busyRef.current = key;
			setBusy(key);
			try {
				await request();
				setKnocks((current) =>
					current.filter((k) => !decided.includes(k.id))
				);
			} catch {
				// Still waiting: the next poll shows the true state.
				failed();
			} finally {
				busyRef.current = null;
				setBusy(null);
			}
		},
		[failed]
	);

	const admit = useCallback(
		(knockId: number) => decide(knockId, () => transport.admit(knockId)),
		[decide, transport]
	);
	const decline = useCallback(
		(
			knockId: number,
			decision?: DeclinePreference,
			reply?: DeclineReply
		) => {
			const knock = knocksRef.current.find((k) => k.id === knockId);
			return decide(knockId, async () => {
				const now = Date.now();
				/* Resolved once, before any await: the block and the text
				   belong to whoever declined (CodeRabbit review). */
				const account = who();
				/* Kept before the request, so a failed decline does not lose
				   what was typed: it is offered again next time. */
				if (decision) {
					rememberDeclinePreference(account, decision);
					setDeclinePreference(decision);
				}
				/* Review (9 Dec 2026): with several people knocking, or in a
				   shared conversation, the block and the message would reach
				   somebody else — then a decline stays plain. */
				const ownChat =
					canDeclineWithMessage(knocksRef.current) &&
					// …and that one person is the one being declined.
					knocksRef.current[0]?.id === knockId;
				const allowed = ownChat ? decision : undefined;
				/* Somebody knocked meanwhile: the decline still goes, the
				   message and the minutes do not — and the counsellor is
				   told so, never silently (review, 9 Dec 2026). */
				const hasContent =
					decision !== undefined &&
					(decision.message !== '' ||
						decision.emergency ||
						decision.choice !== 0);
				const dropped = hasContent && allowed === undefined;
				const until = allowed ? quietUntil(allowed.choice, now) : null;
				/* The block goes to the server only where it can keep one
				   (UserService, B14); this device keeps it either way. */
				const options = {
					...(until !== null &&
						transport.supportsBlock && {
							blockedUntil: new Date(until).toISOString()
						}),
					...(reply && { reply })
				};
				const declined = await transport.decline(
					knockId,
					Object.keys(options).length > 0 ? options : undefined
				);
				/* Let in or withdrawn meanwhile: no refusal message and no
				   block for that person (Codex review, 9 Dec 2026). */
				/* Settled meanwhile (a colleague let the person in, or they
				   stopped waiting): not "Abgelehnt" — nothing was sent. */
				if ((hasContent || reply) && !declined)
					notify(t('calls.knock.declineAlreadySettled'));
				else if (dropped)
					notify(t('calls.knock.declineMessageDropped'));
				if (!declined || !knock) return;
				/* The person already has the reply where they wait; the
				   conversation keeps it for later. */
				if (reply && ownChat && knock.sessionId !== undefined)
					await sendDeclineReply(
						{ sessionId: knock.sessionId },
						reply,
						t,
						locale
					).catch(() =>
						notify(t('calls.knock.declineMessageFailed'))
					);
				if (!allowed) return;
				if (until !== null)
					rememberKnockBlock(account, knock.sessionId, until, now);
				/* Frank, 8 Dec 2026: the emergency numbers go along when the
				   box is ticked, in the first answer's words. */
				const text = [
					allowed.message,
					allowed.emergency && adviceSeekers
						? t('erstantwort.emergencyNumbers.body')
						: ''
				]
					.filter(Boolean)
					.join('\n\n');
				if (text)
					// The refusal stands; the counsellor learns the message did
					// not arrive. Nothing to retry: the person has gone.
					await sendRef
						.current(knock, text)
						.catch(() =>
							notify(t('calls.knock.declineMessageFailed'))
						);
			});
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `who` reads refs
		[decide, transport, t, locale, notify, adviceSeekers]
	);
	const mute = useCallback(
		(knockId: number) =>
			setMuted((current) => {
				const next = new Set(current);
				if (!next.delete(knockId)) next.add(knockId);
				return next;
			}),
		[]
	);
	/* Re-render when the earliest block ends, so "stumm bis" goes away. */
	const [tick, setTick] = useState(0);
	useEffect(() => {
		const ends = knocks
			.map((k) => blockedUntil(k))
			.filter((until): until is number => until !== null);
		if (ends.length === 0) return undefined;
		const wait = Math.max(0, Math.min(...ends) - Date.now()) + 50;
		const timer = window.setTimeout(() => setTick((n) => n + 1), wait);
		return () => window.clearTimeout(timer);
	});
	const admitAll = useCallback(async () => {
		const current = scopeRef.current;
		// No scope, no "admit all": the server would refuse it (400) anyway.
		if (!current) return;
		await decide('all', () => transport.admitAll(current));
	}, [decide, transport]);

	const people = useMemo(
		() =>
			knocks.map((k) => ({
				id: k.id,
				name: knockerName(k),
				medium: k.medium,
				requestedAt: k.requestedAt,
				avatarId: k.avatarId ?? null,
				muted: muted.has(k.id),
				blockedUntil: ((until) =>
					until === null ? null : clockTime(until))(blockedUntil(k))
			})),
		// `tick`: a block that just ended no longer shows "stumm bis".
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[knocks, muted, blockedUntil, tick]
	);

	return {
		people,
		busy,
		admit,
		decline,
		admitAll,
		mute,
		messageAllowed: canDeclineWithMessage(knocks),
		emergencyAllowed: adviceSeekers,
		declinePreference,
		blockSupported: Boolean(transport.supportsBlock)
	};
};
