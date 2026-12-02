import { apiPutGroupChat, GROUP_CHAT_API } from '../../api';
import type { OverlayItem } from '../overlay/Overlay';
import { getModality, Modality, ModalityInput } from '../session/getModality';
import { stopGroupChatSecurityOverlayItem } from '../sessionMenu/sessionMenuHelpers';
import {
	getStoppedGroupChatRemovalIds,
	StoppedGroupChatItem
} from './groupChatHelpers';
import { clearSelfLeave, markSelfLeave } from './selfLeaveGuard';

/**
 * The "Chat beenden" confirmation. A series says it rolls on; a single chat
 * says it is deleted. Returns a fresh item: the shared one stays untouched.
 */
export const stopGroupChatConfirmation = (
	session: ModalityInput,
	translate: (key: string) => string
): OverlayItem => ({
	...stopGroupChatSecurityOverlayItem,
	copy:
		getModality(session) === Modality.SELF_HELP
			? translate('groupChat.stopChat.securityOverlay.copyRepeat')
			: translate('groupChat.stopChat.securityOverlay.copySingle')
});

/**
 * Stops a group chat — the one transition behind the chat header's menu and
 * the list card's menu. Resolves with the ids to drop from the session list
 * (null: a series stays). Callers decide when to dispatch them, because the
 * card's overlay unmounts with the card.
 *
 * `guardSelfLeave` marks the room so the stopper's own Matrix leave event is
 * not read as "this group was stopped"; it is cleared again on failure.
 */
export const stopGroupChat = async (
	item: StoppedGroupChatItem,
	{ guardSelfLeave = false }: { guardSelfLeave?: boolean } = {}
): Promise<string[] | number[] | null> => {
	const roomId = guardSelfLeave ? item.matrixRoomId : null;
	if (roomId) markSelfLeave(roomId);
	try {
		await apiPutGroupChat(item.id, GROUP_CHAT_API.STOP);
	} catch (error) {
		if (roomId) clearSelfLeave(roomId);
		throw error;
	}
	return getStoppedGroupChatRemovalIds(item);
};
