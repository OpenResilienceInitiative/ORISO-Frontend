import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { captureRoomOwner } from '../../utils/captureRoomOwner';

type Sender = {
	userId?: string | null;
	tenantId?: number | null;
	practice: boolean;
};

type Visit = {
	sender: Sender;
	ownsRooms: () => boolean;
	redirect?: ReturnType<typeof setTimeout>;
};

/** A send can outlive its chat. Only the original visit can change the visible UI. */
export function useComposerVisit({
	userId,
	tenantId,
	practice,
	conversation,
	roomId,
	draftKey,
	listPath
}: Sender & {
	conversation: symbol;
	roomId?: string | null;
	draftKey: string | null;
	listPath?: string | null;
}) {
	const sender = useMemo(
		() => ({ userId, tenantId, practice }),
		[userId, tenantId, practice]
	);
	const current = useRef<Visit | null>(null);
	useLayoutEffect(() => {
		// A second tab can change the login before this one receives a click.
		const visit: Visit = { sender, ownsRooms: captureRoomOwner() };
		current.current = visit;
		return () => {
			current.current = null;
			clearTimeout(visit.redirect);
		};
	}, [sender, conversation, roomId, draftKey, listPath]);

	return useCallback(() => {
		const visit = current.current;
		const canSend = () =>
			visit !== null &&
			current.current?.sender === visit.sender &&
			visit.ownsRooms();
		const isCurrent = () => current.current === visit && canSend();
		const navigateAfterRefresh = (navigate: () => void) => {
			if (!visit || !isCurrent()) return;
			clearTimeout(visit.redirect);
			visit.redirect = setTimeout(() => {
				if (isCurrent()) navigate();
			}, 1000);
		};

		return { canSend, isCurrent, navigateAfterRefresh };
	}, []);
}
