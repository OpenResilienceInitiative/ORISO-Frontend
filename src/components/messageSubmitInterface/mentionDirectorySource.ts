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
 * - `none`: an advice seeker writing, or an anonymous live chat (its side
 *   rooms included, as the centre list has no source there either).
 *   Mentions are a counsellor tool, so the list stays silent.
 * - `colleagues`: no advice seeker reads along — an internal colleague chat,
 *   or a side room of a session (supervision, team discussion). The
 *   counselling centre's list stays available there.
 * - `participants`: a group with advice seekers (Gesprächskreis). Only
 *   people currently in the conversation; never a colleague from outside,
 *   who would be named in front of the advice seekers.
 * - `counterpart`: a 1:1 counselling conversation, threads included (they
 *   live in the same room). The counsellor may name the advice seeker and
 *   nobody else.
 */
export type MentionScope =
	| 'none'
	| 'colleagues'
	| 'participants'
	| 'counterpart';

export const mentionScope = ({
	isAskerOnly,
	modality,
	isSideRoom
}: {
	isAskerOnly: boolean;
	modality: Modality;
	/** The composer writes to a session's side room (supervision, team). */
	isSideRoom: boolean;
}): MentionScope => {
	if (isAskerOnly || modality === Modality.LIVE_CHAT) {
		return 'none';
	}
	if (isSideRoom || modality === Modality.INTERNAL_GROUP) {
		return 'colleagues';
	}
	if (modality === Modality.SELF_HELP) {
		return 'participants';
	}
	return 'counterpart';
};
