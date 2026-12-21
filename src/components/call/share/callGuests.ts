import { isTechnicalMatrixUser } from '../../../utils/systemMatrixUsers';
import { callerNameOf } from '../callParty';

/**
 * Somebody in the running call who is not part of its conversation: a guest
 * who came through the call's share link or a direct invitation
 * (UserService#1477, #1487). They sit in the call room only.
 */
export interface CallGuest {
	matrixUserId: string;
	/** The name the guest chose; `null` when the room only knows the login. */
	name: string | null;
}

/** The part of a Matrix room member this list reads. */
export interface CallRoomMember {
	userId?: string;
	membership?: string;
	rawDisplayName?: string;
}

const present = (member: CallRoomMember) =>
	member.membership === 'join' || member.membership === 'invite';

/**
 * The guests of a call, from the two member lists the counsellor's own
 * client already has. The server keeps no list to ask for; what it offers is
 * "remove this Matrix user from the call" (`guests/remove`), and it refuses
 * anybody who is not a guest. So a wrong entry here cannot remove a member
 * of the conversation.
 *
 * An invited guest counts: the seat exists from the invitation on.
 *
 * Service accounts are no guests (review of #3057): every call room holds
 * the MatrixRTC membership reader, which the app itself invites
 * (`CallManager`), and it showed up with "Entfernen" in every call. It is
 * passed in as `serviceUserIds`; the platform's other technical accounts
 * are left out by `isTechnicalMatrixUser`.
 */
export const callGuestsOf = ({
	callMembers,
	conversationMembers,
	ownUserId,
	serviceUserIds = []
}: {
	callMembers: readonly CallRoomMember[];
	conversationMembers: readonly CallRoomMember[];
	ownUserId: string | null | undefined;
	/** Accounts the deployment puts into call rooms; empty ids are ignored. */
	serviceUserIds?: readonly string[];
}): CallGuest[] => {
	const inConversation = new Set(
		conversationMembers.filter(present).map((member) => member.userId)
	);
	const services = new Set(serviceUserIds.filter(Boolean));
	return callMembers
		.filter(present)
		.filter(
			(member): member is CallRoomMember & { userId: string } =>
				!!member.userId &&
				member.userId !== ownUserId &&
				!services.has(member.userId) &&
				!isTechnicalMatrixUser(member.userId) &&
				!inConversation.has(member.userId)
		)
		.map((member) => ({
			matrixUserId: member.userId,
			name: callerNameOf(member, member.userId) || null
		}))
		.sort((left, right) => {
			if (left.name && right.name)
				return (
					left.name.localeCompare(right.name) ||
					left.matrixUserId.localeCompare(right.matrixUserId)
				);
			if (left.name) return -1;
			if (right.name) return 1;
			return left.matrixUserId.localeCompare(right.matrixUserId);
		});
};

/**
 * The call's own room, when it has one apart from the conversation. A call
 * that runs in the conversation room has no guests to tell apart.
 */
export const mediaRoomOf = (
	call:
		| { roomId?: string; elementCallRoomId?: string; signalRoomId?: string }
		| null
		| undefined
): string | null => {
	const room = call?.elementCallRoomId || call?.roomId;
	return room && room !== call?.signalRoomId ? room : null;
};
