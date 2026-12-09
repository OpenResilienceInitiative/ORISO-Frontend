import { useEffect, useMemo, useState } from 'react';
import type { ConversationPreviewAccess } from './ConversationPreview';

/**
 * #2924: how long the pane may wait for its lookups before it shows the
 * fail-closed result anyway. Dev measured at most 1.2 s.
 */
export const PREVIEW_SETTLE_FALLBACK_MS = 2000;

/** Same decision: what the pane may do, for the same conversation. */
const sameDecision = (
	a: ConversationPreviewAccess,
	b: ConversationPreviewAccess
) => {
	if (a.session?.item?.id !== b.session?.item?.id) return false;
	if (a.caseHandoverStatus !== b.caseHandoverStatus) return false;
	const ca = a.capabilities;
	const cb = b.capabilities;
	if (!ca || !cb) return ca === cb;
	return (
		ca.composer === cb.composer &&
		ca.react === cb.react &&
		ca.manageOwn === cb.manageOwn &&
		ca.threadReply === cb.threadReply &&
		ca.readOnlyReason === cb.readOnlyReason &&
		ca.contentHidden === cb.contentHidden
	);
};

/**
 * #2924: what the conversation pane shows while its lookups run.
 *
 * - The first answer for a card is waited for with a quiet pane.
 * - Once the card has an answer, a re-run of the lookups (a session reload,
 *   a refresh) keeps that answer on screen. The pane changes only when the
 *   lookups settle with a different answer.
 * - Either wait ends after `PREVIEW_SETTLE_FALLBACK_MS`: then the fail-closed
 *   result is shown, so a hung lookup can neither leave the pane blank nor
 *   keep an old answer (and its composer) on screen.
 *
 * `roomKey` names the card. Selecting another card drops the latch, so a
 * later visit never brings back an answer from an earlier one.
 */
export const useSettledPreviewAccess = <
	Access extends ConversationPreviewAccess
>(
	roomKey: string | null,
	access: Access | undefined,
	/** `null` waits without a bound (Storybook pins the pending pane). */
	fallbackMs: number | null = PREVIEW_SETTLE_FALLBACK_MS
): Access | undefined => {
	const pending = access?.settled === false;

	// Render-phase updates (React's "store information from previous renders"
	// pattern), so the latch holds on the very render that turns pending.
	const [latched, setLatched] = useState<{
		roomKey: string | null;
		access: Access;
	} | null>(null);
	if (access && !pending) {
		if (
			latched?.roomKey !== roomKey ||
			!sameDecision(latched.access, access)
		) {
			setLatched({ roomKey, access });
		}
	} else if (latched && latched.roomKey !== roomKey) {
		setLatched(null);
	}

	// One timer per wait: it restarts with the card and resets once settled.
	const [expiredKey, setExpiredKey] = useState<{
		roomKey: string | null;
	} | null>(null);
	if (expiredKey && (!pending || expiredKey.roomKey !== roomKey)) {
		setExpiredKey(null);
	}
	useEffect(() => {
		if (!pending || fallbackMs === null) return undefined;
		const timer = setTimeout(() => setExpiredKey({ roomKey }), fallbackMs);
		return () => clearTimeout(timer);
	}, [pending, roomKey, fallbackMs]);
	const expired = pending && expiredKey?.roomKey === roomKey;

	const fallback = useMemo(
		(): Access | null =>
			expired && access ? { ...access, settled: undefined } : null,
		[expired, access]
	);
	if (fallback) return fallback;
	if (pending && latched?.roomKey === roomKey) return latched.access;
	return access;
};
