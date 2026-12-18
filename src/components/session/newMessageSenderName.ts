import type { MessageItem } from '../message/MessageItemComponent';
import {
	formatMessagePersonName,
	resolveIncomingConsultantNameForAsker
} from '../message/messageNameUtils';
import { resolveAssignedAskerDisplayName } from '../../utils/anonymousChatDisplayName';
import {
	isPublishableCounsellorName,
	publicCounsellorName
} from './assignedConsultantLabel';

type Translate = (key: string, values?: Record<string, string>) => string;

type SessionNames = {
	isGroup?: boolean;
	user?: { displayName?: string | null; username?: string | null } | null;
	consultant?: {
		displayName?: string | null;
		username?: string | null;
	} | null;
	item?: {
		askerMatrixUserId?: string | null;
		consultantMatrixUserId?: string | null;
		moderators?: string[] | null;
	} | null;
};

/**
 * Who a screen reader names when a message arrives (#2871). Follows the
 * bubble's rules (`MessageItemComponent`), so the announcement never names
 * anyone the chat itself does not:
 *
 *   - the session's asker by the session alias, or "Gast (gelöscht)";
 *   - for an advice seeker, a counsellor by the public name the session
 *     publishes, or the neutral label: never a login (ADR-002, #2934);
 *   - everyone else by display name, then User-ID, decoded (`enc.` names).
 */
export const newMessageSenderName = ({
	sender,
	session,
	viewerIsAsker,
	askerDeleted,
	translate
}: {
	sender: Pick<MessageItem, 'userId' | 'displayName' | 'username'>;
	session: SessionNames;
	viewerIsAsker: boolean;
	askerDeleted: boolean;
	translate: Translate;
}): string => {
	const askerMatrixUserId = session.item?.askerMatrixUserId;
	const isSessionAsker =
		Boolean(askerMatrixUserId) && sender.userId === askerMatrixUserId;
	if (isSessionAsker) {
		if (askerDeleted) return translate('temporaryAccount.deletedGuest');
		const alias = resolveAssignedAskerDisplayName(session.user);
		if (alias) return alias;
	}
	// Like the bubble's isUserMessage: group members who are not moderators
	// are advice seekers too.
	const senderIsAsker =
		isSessionAsker ||
		Boolean(
			session.isGroup &&
				!session.item?.moderators?.includes(sender.userId)
		);
	if (viewerIsAsker && !senderIsAsker) {
		const consultantMatrixUserId = session.item?.consultantMatrixUserId;
		const neutralLabel = translate('consultant.label');
		return (
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: publicCounsellorName(
					session.consultant
				),
				senderIsAssignedConsultant: consultantMatrixUserId
					? sender.userId === consultantMatrixUserId
					: !session.isGroup,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel,
				eventDisplayName: sender.displayName,
				username: sender.username,
				senderMatrixUserId: sender.userId
			}).displayName || neutralLabel
		);
	}
	return formatMessagePersonName(sender.displayName, sender.username);
};
