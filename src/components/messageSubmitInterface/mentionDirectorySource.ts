import { Modality } from '../session/getModality';

/**
 * Where the composer's @-mention list takes its names from.
 *
 * - `none`: mentions are a counsellor tool; advice seekers and anonymous live
 *   chats have no list by design, not by failure.
 * - `room`: an internal colleague chat belongs to no counselling centre, so
 *   its own members are the list (FE#1211).
 * - `agency`: the counselling centre's consultant list.
 * - `missing`: a conversation that should have a centre but carries none.
 */
export type MentionDirectorySource = 'none' | 'room' | 'agency' | 'missing';

export const mentionDirectorySource = ({
	isAskerOnly,
	modality,
	agencyId
}: {
	isAskerOnly: boolean;
	modality: Modality;
	agencyId: string;
}): MentionDirectorySource => {
	if (isAskerOnly || modality === Modality.LIVE_CHAT) {
		return 'none';
	}
	if (modality === Modality.INTERNAL_GROUP) {
		return 'room';
	}
	return agencyId ? 'agency' : 'missing';
};

/**
 * Whom the @-mention list may name, by who can read the conversation.
 *
 * - `colleagues`: no advice seeker reads along — an internal colleague chat,
 *   or a side room of a session (supervision, team discussion). The
 *   counselling centre's list stays available there.
 * - `participants`: a group with advice seekers (Gesprächskreis). Only
 *   people already in the conversation; never a colleague from outside, who
 *   would be named in front of the advice seekers.
 * - `counterpart`: a 1:1 counselling conversation, threads included (they
 *   live in the same room). The counsellor may name the advice seeker and
 *   nobody else.
 */
export type MentionScope = 'colleagues' | 'participants' | 'counterpart';

export const mentionScope = ({
	modality,
	isSideRoom
}: {
	modality: Modality;
	/** The composer writes to a session's side room (supervision, team). */
	isSideRoom: boolean;
}): MentionScope => {
	if (isSideRoom || modality === Modality.INTERNAL_GROUP) {
		return 'colleagues';
	}
	if (modality === Modality.SELF_HELP) {
		return 'participants';
	}
	return 'counterpart';
};
