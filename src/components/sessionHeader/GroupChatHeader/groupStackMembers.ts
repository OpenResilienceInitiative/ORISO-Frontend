import { decodeUsernameSafely } from '../../../utils/encryptionHelpers';
import { groupMemberAvatarOf } from '../../../utils/groupMemberAvatar';
import type { StackMember } from '../MemberAvatarStack';

interface MatrixMemberLike {
	userId?: string;
	name?: string;
}

/**
 * The group header's faces, in the caller's order (#1193). Each member is
 * joined to the userservice member list by the exact Matrix id, so the
 * header draws the same face as the session list and the chat (#1849 §3):
 * an advice seeker's pick or the animal their username names, a counsellor's
 * motif or initials. Someone the list does not know keeps the old fallback,
 * the Matrix localpart.
 */
export const toGroupStackMembers = (
	members: readonly MatrixMemberLike[],
	chatMembers: readonly UserService.Schemas.ChatMemberResponseDTO[] = []
): StackMember[] =>
	members.map((member) => {
		const userId = member.userId || '';
		const parsedUsername = userId.split(':')[0]?.replace('@', '') || userId;
		const known = groupMemberAvatarOf(member.userId, chatMembers);
		// The member list's public name first: a Matrix profile can hold the
		// login, and a counsellor's initials would spell it.
		const publicName = chatMembers
			.find((entry) => entry._id === member.userId)
			?.displayName?.trim();
		return {
			userId: member.userId || parsedUsername,
			displayName:
				publicName ||
				decodeUsernameSafely(member.name || parsedUsername),
			...known,
			username: known.username ?? parsedUsername
		};
	});
