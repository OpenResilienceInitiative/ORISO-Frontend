import { decodeUsername } from '../../../utils/encryptionHelpers';
import { groupMemberAvatarOf } from '../../../utils/groupMemberAvatar';
import type { StackMember } from '../MemberAvatarStack';

interface MatrixMemberLike {
	userId?: string;
	name?: string;
}

/**
 * The group header's faces (#1193 order kept by the caller). Each member is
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
		return {
			userId: member.userId || parsedUsername,
			displayName: decodeUsername(member.name || parsedUsername),
			...known,
			username: known.username ?? parsedUsername
		};
	});
