import { CallKnock, CallKnockScope, scopeQuery } from './callKnockModel';
import type { CallKnockTransport } from './callKnockTransport';
import type { DeclineReply } from '../declineReply/declineReply';

export interface FakeCallKnockTransport extends CallKnockTransport {
	/** Somebody new knocks (or the list is replaced), as a poll would report it. */
	setPending: (knocks: CallKnock[]) => void;
	/** What the counsellor decided, in order — for assertions. */
	decisions: string[];
	/** Who is still waiting, in every conversation — for assertions. */
	pending: () => CallKnock[];
	/** B14: blocks the counsellor asked for when declining — for assertions. */
	blocks: { knockId: number; blockedUntil: string }[];
	/** FE#2584: quick replies sent with a refusal — for assertions. */
	replies: { knockId: number; reply: DeclineReply }[];
}

/**
 * In-memory transport for stories and tests: no server, no timers. Like the
 * server, it limits the list and "admit all" to the call's scope; a decision
 * removes the knock at once, as the next poll would.
 *
 * `rooms` maps a conversation's Matrix room to its session id, so a scope by
 * `matrixRoomId` works as it does on the server.
 */
export const createFakeCallKnockTransport = (
	initial: CallKnock[] = [],
	rooms: Record<string, number> = {},
	{ supportsBlock = true }: { supportsBlock?: boolean } = {}
): FakeCallKnockTransport => {
	let pending = [...initial];
	/* `null`: a listener for everybody waiting, in every conversation. */
	const listeners = new Map<
		(knocks: CallKnock[]) => void,
		CallKnockScope | null
	>();
	const decisions: string[] = [];
	const blocks: { knockId: number; blockedUntil: string }[] = [];
	const replies: FakeCallKnockTransport['replies'] = [];
	const inScope = (scope: CallKnockScope) => (knock: CallKnock) =>
		knock.sessionId ===
		(scope.sessionId !== undefined
			? scope.sessionId
			: rooms[scope.matrixRoomId]);
	const publish = () =>
		listeners.forEach((scope, listener) =>
			listener(scope ? pending.filter(inScope(scope)) : [...pending])
		);
	const remove = (knockId: number) => {
		pending = pending.filter((k) => k.id !== knockId);
		publish();
	};

	return {
		decisions,
		blocks,
		replies,
		supportsBlock,
		pending: () => [...pending],
		setPending: (knocks) => {
			pending = [...knocks];
			publish();
		},
		watchPending: (scope, onChange) => {
			listeners.set(onChange, scope);
			onChange(pending.filter(inScope(scope)));
			return () => listeners.delete(onChange);
		},
		watchAllPending: (onChange) => {
			listeners.set(onChange, null);
			onChange([...pending]);
			return () => listeners.delete(onChange);
		},
		admit: async (knockId) => {
			decisions.push(`admit:${knockId}`);
			remove(knockId);
		},
		decline: async (knockId, options) => {
			decisions.push(`decline:${knockId}`);
			// Like the server: a knock nobody waits on any more is settled.
			const waiting = pending.some((knock) => knock.id === knockId);
			if (options?.blockedUntil && waiting)
				blocks.push({ knockId, blockedUntil: options.blockedUntil });
			if (options?.reply && waiting)
				replies.push({ knockId, reply: options.reply });
			remove(knockId);
			return waiting;
		},
		admitAll: async (scope) => {
			decisions.push(`admit-all:${scopeQuery(scope)}`);
			const admitted = inScope(scope);
			pending = pending.filter((knock) => !admitted(knock));
			publish();
		}
	};
};
