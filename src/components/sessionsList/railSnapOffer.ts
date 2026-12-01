/**
 * When may the session list snap to the icon rail beside an open side pane?
 *
 * D10 (`chatStage/stageLayout.ts`): when a side pane opens and the chat card
 * cannot host two 520 px panes, the list column snaps to the 80 px rail.
 *
 * P0 (Frank, 01.12.2026): selecting a conversation must never collapse the
 * list. Opening a conversation re-opens its remembered or first-visit side
 * pane by itself (`decideAutoOpen`, `utils/channelRoute.ts`), so the snap
 * fired on a plain click in the list — the top card with a supervision
 * collapsed the list, the next card without one expanded it again.
 *
 * The rule now: the snap is an offer only for a pane the reader opens in
 * the conversation they are already in (the channel route PUSHes a history
 * entry for that, `channelRoute.ts`). A pane that arrives together with the
 * conversation — list click, deep link, auto-open — leaves the list at the
 * width the reader chose; the panel-aware maximum still keeps both panes at
 * their drag floor.
 */

import type { ChatStageOpenPanel } from '../chatStage/ChatStagePanelContext';

export type RailSnapNavigationType = 'PUSH' | 'REPLACE' | 'POP';

/**
 * Was the navigation that produced the current location a PUSH that stayed
 * in the same conversation (same path, only the side-pane query changed)?
 */
export const isInPlacePush = ({
	navigationType,
	previousPath,
	path
}: {
	navigationType: RailSnapNavigationType;
	previousPath: string | null;
	path: string;
}): boolean =>
	navigationType === 'PUSH' && previousPath !== null && previousPath === path;

/** The next snap offer after the open pane or the conversation changed. */
export const nextRailSnapOffer = ({
	offer,
	previousPanel,
	panel,
	conversationChanged,
	openedInPlace
}: {
	offer: boolean;
	previousPanel: ChatStageOpenPanel;
	panel: ChatStageOpenPanel;
	/** The reader switched to another conversation. */
	conversationChanged: boolean;
	/** The current location came from an in-place PUSH (`isInPlacePush`). */
	openedInPlace: boolean;
}): boolean => {
	if (conversationChanged || panel === null) return false;
	// A pane appeared: only the reader's own open in this conversation snaps.
	if (previousPanel === null) return openedInPlace;
	// Switching from one open pane to another keeps what was decided.
	return offer;
};
