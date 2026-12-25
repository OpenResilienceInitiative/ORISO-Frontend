import { apiPutDeletedAskerArchive } from '../../api/apiPutDeletedAskerArchive';
import { announceDeletedAskerArchived } from './deletedAskerPath';

/**
 * Moves a deleted advice seeker's chat into the counsellor's archive — a
 * placeholder, or a chat whose advice seeker is only marked for deletion —
 * and tells the conversation list to reload, so the card leaves it and shows
 * under "Archiviert". Used by the card menu and the chat-room notice.
 * Rejects when the server refuses; nothing is announced then.
 */
export const archiveDeletedAsker = async (
	formerSessionId: number
): Promise<void> => {
	await apiPutDeletedAskerArchive(formerSessionId);
	announceDeletedAskerArchived(formerSessionId);
};
