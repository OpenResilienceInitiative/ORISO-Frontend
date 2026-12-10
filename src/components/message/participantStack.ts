/**
 * Pure rules behind the participant avatar stack of a chat room header
 * (Figma "Room Header All" → "Avatar Group", ORISO-Frontend#1193).
 *
 * - latest activity first, the advice seeker wins a tie, then caller order;
 * - duplicates (same Matrix id) collapse into one entry;
 * - beyond `maxVisible` avatars the tail folds into a "+N" counter.
 *
 * No React, no DOM — `ParticipantAvatarStack` only renders what this returns.
 */

export interface StackParticipant {
	userId: string;
	username?: string;
	/** Resolved display name (#1209: askers = the anonymous user id). */
	displayName: string;
	firstName?: string;
	lastName?: string;
	/**
	 * Advice seeker → the deterministic animal avatar (or their picked animal).
	 */
	isAsker?: boolean;
	/**
	 * Known staff (counsellor, moderator, supervisor): their chosen motif, or
	 * their initials when they never chose (Frank, 2026-12-01). Absent = role
	 * unknown, the avatar keeps the stored choice or the derived animal.
	 */
	isCounsellor?: boolean;
	/** The counsellor's chosen avatar (#1046/#1047); absent = no choice made. */
	avatarKind?: string | null;
	avatarId?: string | null;
	/**
	 * Role shown with the name ("Supervisor:in"), for the tooltip and the
	 * avatar's accessible name (FE#2344). Absent = name only.
	 */
	roleLabel?: string;
	/** Timestamp (ms) of the participant's last message, if known. */
	lastActivity?: number;
}

export interface ParticipantStack {
	visible: StackParticipant[];
	/** Count folded into the "+N" chip; 0 when everyone fits. */
	overflow: number;
	/** The people behind the "+N" chip, in stack order (the list it opens). */
	hidden: StackParticipant[];
}

/** "+12"; from 100 on "99+", so the chip never outgrows its place. */
export const formatOverflowCount = (count: number) =>
	count > 99 ? '99+' : `+${count}`;

/** Legacy/default presentation, retained for existing consumers. */
export const STACK_AVATAR_SIZE = 40;
export const STACK_OVERLAP = 12;

/** Current Avatar Group master (7608:40689), verified 2026-10-22. */
export const HEADER_STACK_AVATAR_SIZE = 48;
export const HEADER_STACK_OVERLAP = 24;

/** Figma #430: four avatars before "+N" (legacy default, previews). */
export const STACK_MAX_VISIBLE = 4;
/**
 * Room headers (Frank, 1 Dec 2026): the session-list card's stack — three
 * faces, then a "+N" badge on the last face, for every conversation type.
 */
export const HEADER_STACK_MAX_VISIBLE = 3;
/**
 * Phone (< 900 px): back button, type pill and the inline call buttons
 * already take two thirds of a 390 px row, so the header shows one avatar +
 * a compact "+N" and leaves the rest of the shared width to the title.
 */
export const STACK_MAX_VISIBLE_PHONE = 1;

const activityOf = (participant: StackParticipant) =>
	Number.isFinite(participant.lastActivity)
		? (participant.lastActivity as number)
		: Number.NEGATIVE_INFINITY;

/**
 * `activity` (default): latest activity first, the advice seeker wins a tie.
 * `given`: the caller's order — e.g. a supervision row, where the counsellor
 * being helped always leads (Frank, 7 Dec 2026).
 */
export type ParticipantStackOrder = 'activity' | 'given';

export const resolveParticipantStack = (
	participants: StackParticipant[],
	maxVisible: number = STACK_MAX_VISIBLE,
	order: ParticipantStackOrder = 'activity'
): ParticipantStack => {
	const seen = new Set<string>();
	const unique = participants.filter((participant) => {
		if (!participant.userId || seen.has(participant.userId)) {
			return false;
		}
		seen.add(participant.userId);
		return true;
	});

	const ordered =
		order === 'given'
			? unique
			: unique
					.map((participant, index) => ({ participant, index }))
					.sort((a, b) => {
						const activityA = activityOf(a.participant);
						const activityB = activityOf(b.participant);
						if (activityA !== activityB) {
							return activityB > activityA ? 1 : -1;
						}
						const byAsker =
							Number(Boolean(b.participant.isAsker)) -
							Number(Boolean(a.participant.isAsker));
						if (byAsker !== 0) {
							return byAsker;
						}
						return a.index - b.index;
					})
					.map(({ participant }) => participant);

	const limit = Math.max(0, Math.floor(maxVisible));
	if (ordered.length <= limit) {
		return { visible: ordered, overflow: 0, hidden: [] };
	}
	return {
		visible: ordered.slice(0, limit),
		overflow: ordered.length - limit,
		hidden: ordered.slice(limit)
	};
};
