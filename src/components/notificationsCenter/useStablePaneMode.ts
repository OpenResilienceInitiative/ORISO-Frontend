import { useEffect, useState } from 'react';

/** What the Activity detail pane shows for the selected card. */
export type PaneMode = 'details' | 'pending' | 'conversation';

export interface PaneModeInput {
	/** The selected card; a decision never outlives its card. */
	selectedId: string | null;
	/** The card shows its conversation unless the person chose the text view. */
	wantsConversation: boolean;
	/**
	 * Call and appointment cards keep their text view when the conversation
	 * would be hidden (#2226). Message cards keep the conversation pane and
	 * its notice instead.
	 */
	keepsDetailWhenHidden: boolean;
	/** Every lookup behind the preview has answered. */
	settled: boolean;
	/** The preview hides the conversation (not joined, curtained, foreign). */
	hidesContent: boolean;
	/** Why it hides it; shown as the text view's hint. */
	hiddenReason?: string | null;
}

export interface StablePane {
	mode: PaneMode;
	/** The reason behind a held text view; null for every other pane. */
	hiddenReason: string | null;
}

type Decided = Exclude<PaneMode, 'pending'>;

/**
 * Longest wait for the lookups. Measured on Dev they settle within 1.2 s; a
 * request that hangs must not keep the pane empty, so after this the pane
 * falls back to the conversation, as it did before #2924.
 */
export const PANE_PENDING_LIMIT_MS = 2000;

/**
 * #2924 R: the detail pane changes once per click.
 *
 * The preview's lookups (session, supervisors, case handover, group) answer
 * one after another and run again on every refresh. The pane used to follow
 * each intermediate answer: one click on a call card went conversation →
 * hidden → conversation, and a case-handover offer showed four states in
 * 1.2 s (Dev, 2026-12-09). Here the pane waits until the lookups have
 * settled, then keeps that decision for the card while later refreshes make
 * them unsettled again. A refresh that settles with another answer (a knock
 * accepted, access revoked) still changes the pane, once.
 */
export const useStablePaneMode = ({
	selectedId,
	wantsConversation,
	keepsDetailWhenHidden,
	settled,
	hidesContent,
	hiddenReason = null
}: PaneModeInput): StablePane => {
	const settledMode: Decided =
		keepsDetailWhenHidden && hidesContent ? 'details' : 'conversation';
	const settledReason = settledMode === 'details' ? hiddenReason : null;
	const [held, setHeld] = useState<{
		forId: string | null;
		mode: Decided;
		hiddenReason: string | null;
	} | null>(null);

	// Updated during render, not in an effect, so a settled answer and the
	// pane it decides paint in the same frame (same pattern as
	// useActivityTimeline's conversation toggle).
	if (
		settled &&
		wantsConversation &&
		(held?.forId !== selectedId ||
			held.mode !== settledMode ||
			held.hiddenReason !== settledReason)
	) {
		setHeld({
			forId: selectedId,
			mode: settledMode,
			hiddenReason: settledReason
		});
	}

	const waiting =
		wantsConversation &&
		keepsDetailWhenHidden &&
		!settled &&
		held?.forId !== selectedId;
	const [expiredFor, setExpiredFor] = useState<string | null>(null);
	useEffect(() => {
		if (!waiting) return undefined;
		const timer = window.setTimeout(
			() => setExpiredFor(selectedId),
			PANE_PENDING_LIMIT_MS
		);
		return () => window.clearTimeout(timer);
	}, [waiting, selectedId]);

	if (!wantsConversation) return { mode: 'details', hiddenReason: null };
	// Message cards always keep the conversation pane: nothing to wait for.
	if (!keepsDetailWhenHidden)
		return { mode: 'conversation', hiddenReason: null };
	if (settled) return { mode: settledMode, hiddenReason: settledReason };
	if (held?.forId === selectedId)
		return { mode: held.mode, hiddenReason: held.hiddenReason };
	return expiredFor === selectedId
		? { mode: 'conversation', hiddenReason: null }
		: { mode: 'pending', hiddenReason: null };
};
