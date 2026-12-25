import type {
	GroupChatItemInterface,
	ListItemInterface,
	SessionItemInterface,
	TopicSessionInterface
} from '../../globalState/interfaces';
import {
	type AvatarChoice,
	chosenAvatarOf,
	counsellorChoiceOf
} from '../../utils/avatarChoice';
import { resolvePersonName } from '../../utils/anonymousChatDisplayName';
import { decodeUsernameSafely } from '../../utils/encryptionHelpers';
import { isLoginOf } from '../../utils/isLoginOf';
import { cleanCallDisplayName } from './callIdentity';

export interface CallParty {
	name: string;
	avatar: {
		userId: string;
		username: string;
		displayName: string;
		avatarDisplayName?: string;
		choice: AvatarChoice | null;
	};
}

/** A session list item, or the active session with its session as `item`. */
export type CallConversation = Pick<
	ListItemInterface,
	'consultant' | 'user'
> & {
	session?: Partial<
		Pick<
			SessionItemInterface,
			| 'id'
			| 'askerMatrixUserId'
			| 'consultantMatrixUserId'
			// The call's kind and topic (callHostContext, FE#2233).
			| 'mainTopicId'
			| 'conversationType'
			| 'teamSession'
		>
	> & {
		/*
		 * The session's topic. The active session's item is typed as a
		 * session or a group chat, whose `topic` is a subject line (a
		 * string) — which is never a Beratungsthema.
		 */
		topic?: Partial<Pick<TopicSessionInterface, 'id' | 'name'>> | string;
	};
	/** Set for a group chat; its members say who counsels (see callCounsellors). */
	chat?: Partial<
		Pick<
			GroupChatItemInterface,
			// `topic`: the group chat's name, the call's title (FE#2233).
			| 'active'
			| 'conversationType'
			| 'repetitive'
			| 'repeatCount'
			| 'topic'
		>
	> &
		Pick<GroupChatItemInterface, 'id'>;
};

/**
 * A call participant, named and drawn as the session list shows them
 * (ORISO-Frontend#780): the incoming-call popup said "G" and "Someone is
 * calling…", and the call card said "Called by" the login name. The person
 * is matched to the conversation by Matrix id, so somebody who is neither
 * party (a group member, a supervisor) stays unnamed rather than borrowing
 * somebody else's name and animal.
 *
 * `counsellorLabel` is what a counsellor without a public name is called;
 * without it such a counsellor stays unnamed.
 */
export const callPartyOf = (
	conversation: CallConversation | null | undefined,
	userId: string | undefined,
	counsellorLabel = ''
): CallParty | null => {
	const item = conversation?.session;
	if (!item || !userId) return null;

	const consultant = conversation.consultant;
	if (consultant && userId === item.consultantMatrixUserId) {
		// The counsellor's public display name, never the legal name
		// (ADR-002) and never the login (#2934).
		const shown = cleanCallDisplayName(consultant.displayName);
		const publicName =
			shown && !isLoginOf(shown, { username: consultant.username })
				? shown
				: undefined;
		const name = publicName ?? counsellorLabel;
		return name
			? {
					name,
					avatar: {
						userId,
						username: consultant.username,
						displayName: name,
						avatarDisplayName: publicName,
						choice: counsellorChoiceOf(chosenAvatarOf(consultant))
					}
				}
			: null;
	}

	const user = conversation.user;
	if (user && userId === item.askerMatrixUserId) {
		// The advice seeker's User-ID as the chat header shows it (#1209).
		const name = resolvePersonName(user) || '';
		return name
			? {
					name,
					avatar: {
						userId,
						username: user.username,
						displayName: name,
						choice: chosenAvatarOf(user)
					}
				}
			: null;
	}

	return null;
};

/**
 * The other party of a one-to-one conversation, as seen from `ownUserId`:
 * whom a running call is with, for the minimized dock (FE#1904).
 */
export const counterpartOf = (
	conversation: CallConversation | null | undefined,
	ownUserId: string | undefined,
	counsellorLabel?: string
): CallParty | null => {
	const item = conversation?.session;
	if (!item || !ownUserId) return null;
	return callPartyOf(
		conversation,
		ownUserId === item.consultantMatrixUserId
			? item.askerMatrixUserId
			: item.consultantMatrixUserId,
		counsellorLabel
	);
};

/** The part of a Matrix room member the caller's name is read from. */
export interface CallerRoomMember {
	userId?: string;
	rawDisplayName?: string;
}

/**
 * The caller's own published name, from the call room's member list, for a
 * caller `callPartyOf` cannot match to the conversation (a group member, a
 * supervisor, a colleague who joined by link). The ringing card said
 * "Jemand ruft an…" for them although the room knows who rings.
 *
 * Only a name the person set counts: Matrix falls back to the user id when
 * there is none, the profile often holds the login, and a login is not a
 * name to show (ADR-002). An encoded name is decoded as the chat does.
 * Empty when there is no name, so the card keeps its generic line.
 */
export const callerNameOf = (
	member: CallerRoomMember | null | undefined,
	userId: string | undefined
): string => {
	if (!member || !userId) return '';
	return cleanCallDisplayName(
		decodeUsernameSafely((member.rawDisplayName || '').trim())
	);
};
