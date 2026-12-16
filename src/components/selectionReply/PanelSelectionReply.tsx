import * as React from 'react';
import { useCallback } from 'react';

import {
	SelectionReplyLayer,
	type SelectionReplyLayerProps,
	type SideRoomTarget
} from './SelectionReplyLayer';
import type { useSessionPassageReplies } from './useSessionPassageReplies';

type PanelReplies = Pick<
	ReturnType<typeof useSessionPassageReplies>,
	'enabled' | 'collect' | 'sendNow' | 'recorder' | 'pending'
>;

export interface PanelSelectionReplyProps
	extends Pick<
		SelectionReplyLayerProps,
		| 'authorFor'
		| 'onReplyInSideRoom'
		| 'onBlurPassage'
		| 'onRemoveBlur'
		| 'blurredByFor'
		| 'focusComposer'
	> {
	/**
	 * The panel's own answers (`useSessionPassageReplies` for the thread or
	 * side room): what is marked here collects in this panel's composer.
	 */
	replies: PanelReplies;
	/**
	 * This layer's handle on a microphone shared with another layer
	 * (`shareRecorder`); defaults to the replies' own recorder.
	 */
	recorder?: SelectionReplyLayerProps['recorder'];
	/** How many answers wait in a side room's composer (stack number). */
	sideRoomCount?: (target: SideRoomTarget) => number;
	children: React.ReactNode;
}

/**
 * The selection bar inside a side panel (thread, supervision): the same bar
 * as in the client chat, but every answer goes to the panel's own composer.
 * "Start thread" is never offered here: a panel is already a thread or a
 * room without threads.
 */
export const PanelSelectionReply = ({
	replies,
	recorder,
	authorFor,
	onReplyInSideRoom,
	sideRoomCount,
	onBlurPassage,
	onRemoveBlur,
	blurredByFor,
	focusComposer,
	children
}: PanelSelectionReplyProps) => {
	const pendingHere = replies.pending.length;
	const collectedCount = useCallback(
		(target: SideRoomTarget | null) =>
			target === null ? pendingHere : (sideRoomCount?.(target) ?? 0),
		[pendingHere, sideRoomCount]
	);

	return (
		<SelectionReplyLayer
			enabled={replies.enabled || !!onBlurPassage || !!onReplyInSideRoom}
			authorFor={authorFor}
			onAddToComposer={replies.collect}
			onSendNow={replies.sendNow}
			canReplyHere={replies.enabled}
			onReplyInSideRoom={onReplyInSideRoom}
			collectedCount={collectedCount}
			recorder={recorder ?? replies.recorder}
			onBlurPassage={onBlurPassage}
			onRemoveBlur={onRemoveBlur}
			blurredByFor={blurredByFor}
			focusComposer={focusComposer}
		>
			{children}
		</SelectionReplyLayer>
	);
};
