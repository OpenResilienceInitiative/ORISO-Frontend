import { askerNameOf } from './askerName';
import type { AvatarIdentity } from './avatarChoice';

type ChatMember = UserService.Schemas.ChatMemberResponseDTO;

export interface GroupMemberAvatar extends AvatarIdentity {
	/** An advice seeker's generated username, which names their animal. */
	username?: string;
	isAsker?: boolean;
	isCounsellor?: boolean;
}

/**
 * What a group surface needs to draw one member the way the rest of the app
 * does (#1849 §3, decision "Tier aus Username überall", Frank 1 Dec 2026).
 *
 * The group header and the call card only know a member's Matrix id. Without
 * this, the animal was derived from that id (or from the display name), so
 * it differed from the session list; a counsellor got an animal instead of
 * their motif or initials, and a profile pick was ignored. The member list
 * from the userservice (`GET /users/chat/{id}/members`) carries the username,
 * the pick and the role, matched by the exact Matrix id as everywhere else.
 */
export const groupMemberAvatarOf = (
	userId: string | null | undefined,
	members: readonly ChatMember[] = []
): GroupMemberAvatar => {
	if (!userId) return {};
	const member = members.find((entry) => entry._id === userId);
	if (!member) return {};
	const fields: GroupMemberAvatar = {
		avatarKind: member.avatarKind,
		avatarId: member.avatarId,
		isAsker: member.role === 'ADVICE_SEEKER',
		isCounsellor: member.role === 'CONSULTANT'
	};
	// Only an advice seeker's username is public (it names their animal);
	// a counsellor's login stays hidden, as on the call card's names.
	const username = fields.isAsker ? askerNameOf(member.username) : '';
	if (username) fields.username = username;
	return fields;
};
