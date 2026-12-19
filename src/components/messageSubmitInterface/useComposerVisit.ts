import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { getAccountRevision } from '../sessionCookie/accessSessionCookie';
import { captureRoomOwner } from '../../utils/captureRoomOwner';

type Sender = {
	userId?: string | null;
	tenantId?: number | null;
	practice: boolean;
};

type Visit = {
	sender: Sender & { ownsRooms: () => boolean };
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
	// Changing rooms or threads must not rebind this sender to a different
	// login that another tab has written behind the still-visible account.
	const sender = useMemo(
		() => ({ userId, tenantId, practice, ownsRooms: captureRoomOwner() }),
		[userId, tenantId, practice]
	);
	const current = useRef<Visit | null>(null);
	const lastSender = useRef(sender);
	useLayoutEffect(() => {
		const visit: Visit = { sender };
		lastSender.current = sender;
		current.current = visit;
		return () => {
			current.current = null;
			clearTimeout(visit.redirect);
		};
	}, [sender, conversation, roomId, draftKey, listPath]);

	return useCallback(() => {
		const visit = current.current;
		// Only interrupt work that was already in progress. A fresh press
		// after the original account returns is a new decision to send.
		const revision = getAccountRevision();
		const isVisible = () => visit !== null && current.current === visit;
		// An attachment already handed off to Matrix can outlive a closed
		// editor. Its notification still belongs to the original login.
		const ownsUpload = () =>
			visit !== null &&
			lastSender.current === visit.sender &&
			revision === getAccountRevision() &&
			visit.sender.ownsRooms();
		const canSend = () => current.current !== null && ownsUpload();
		const isCurrent = () => isVisible() && canSend();
		// Work that was already accepted before an account round trip can
		// be acknowledged in its original view, without starting a new send.
		const canConfirm = () => isVisible() && visit.sender.ownsRooms();
		const navigateAfterRefresh = (navigate: () => void) => {
			if (!visit || !isCurrent()) return;
			clearTimeout(visit.redirect);
			visit.redirect = setTimeout(() => {
				if (isCurrent()) navigate();
			}, 1000);
		};

		return {
			canSend,
			ownsUpload,
			canConfirm,
			isCurrent,
			isVisible,
			navigateAfterRefresh
		};
	}, []);
}
