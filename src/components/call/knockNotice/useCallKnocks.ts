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
	isQuietAfterDecline,
	rememberKnockDecline,
	signedInAccount
} from '../knockFallback/knockFallback';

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
	 * The signed-in counsellor (default: the signed-in Matrix account).
	 * "Ablehnen" is remembered for it on this device, and the same
	 * conversation knocking again within the quiet time arrives without
	 * sound (B14). Without any account every knock rings, as before.
	 */
	account?: string | null;
}

export interface CallKnocksState {
	people: KnockingPerson[];
	busy: CallKnockBusy;
	admit: (knockId: number) => Promise<void>;
	decline: (knockId: number) => Promise<void>;
	admitAll: () => Promise<void>;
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
	account = null
}: UseCallKnocksOptions): CallKnocksState => {
	const { t } = useTranslation();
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
	const quiet = useCallback(
		(knock: CallKnock) => isQuietAfterDecline(who(), knock.sessionId),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs
		[]
	);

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
			const arrived = next.filter((k) =>
				newKnockIds(known.current, next).includes(k.id)
			);
			// B14: somebody knocking again right after "Ablehnen" does not ring.
			const silent = arrived.map(quiet);
			silent.forEach((afterDecline) =>
				recordKnockRing({ afterDecline, audible: !afterDecline })
			);
			if (silent.includes(false)) playRef.current();
			known.current = new Set(next.map((k) => k.id));
			setKnocks(next);
		});
	}, [enabled, scopeKey, transport, quiet]);

	const failed = useCallback(() => {
		const message = t('groupChat.joinRequest.failed');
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
	}, [snackbarStack, t]);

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
		(knockId: number) => {
			const sessionId = knocksRef.current.find(
				(k) => k.id === knockId
			)?.sessionId;
			return decide(knockId, async () => {
				await transport.decline(knockId);
				rememberKnockDecline(who(), sessionId);
			});
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `who` reads refs
		[decide, transport]
	);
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
				quiet: quiet(k)
			})),
		[knocks, quiet]
	);

	return { people, busy, admit, decline, admitAll };
};
