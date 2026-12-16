import { useState } from 'react';

import {
	useSessionPassageReplies,
	type UseSessionPassageRepliesOptions
} from './useSessionPassageReplies';

export interface UseThreadPassageRepliesOptions
	extends Omit<UseSessionPassageRepliesOptions, 'threadRootId'> {
	/** The thread whose panel is open, null while no thread panel is. */
	openThreadRootId: string | null | undefined;
}

type ThreadTarget = { roomId: string | null | undefined; rootId: string };

/**
 * Selection reply in the thread panel (#2841): answers to passages marked in
 * a thread collect in the thread's composer and leave into that thread.
 *
 * The last opened thread stays the target while its panel is closed (the
 * bar's "In Supervision antworten" hops to the supervision panel), so what
 * was collected there waits for the thread. Opening another thread or
 * another conversation changes the target; answers never cross into it.
 */
export const useThreadPassageReplies = ({
	matrixRoomId,
	openThreadRootId,
	...options
}: UseThreadPassageRepliesOptions) => {
	const [last, setLast] = useState<ThreadTarget | null>(
		openThreadRootId
			? { roomId: matrixRoomId, rootId: openThreadRootId }
			: null
	);
	// Follow the open thread while rendering (React's "adjust state when a
	// prop changes"); no effect, so the target is right on the first render.
	if (
		openThreadRootId &&
		(last?.rootId !== openThreadRootId || last?.roomId !== matrixRoomId)
	) {
		setLast({ roomId: matrixRoomId, rootId: openThreadRootId });
	}

	const lastOfThisRoom =
		last && last.roomId === matrixRoomId ? last.rootId : null;
	const threadRootId = openThreadRootId || lastOfThisRoom;

	return useSessionPassageReplies({
		...options,
		matrixRoomId: threadRootId ? matrixRoomId : null,
		threadRootId
	});
};
