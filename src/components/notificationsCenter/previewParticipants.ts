import type { StackParticipant } from '../message/participantStack';

/** The fields of a preview message this needs; `MessageItem` fits. */
export interface PreviewAuthorMessage {
	_id?: string;
	userId?: string;
	displayName?: string;
}

/**
 * ORISO-Frontend#2934: what the advice seeker may read about the staff in a
 * preview. A counsellor without a public name has their login as Matrix name,
 * so the Matrix name is only shown when it is publishable and not that login.
 */
export interface PreviewSeekerView {
	/** The viewer's own ids: their own name is theirs to read. */
	ownIds: readonly (string | null | undefined)[];
	/** Group chat: only `moderatorIds` are staff, as in the chat (`isUserMessage`). */
	isGroup?: boolean;
	moderatorIds?: readonly string[] | null;
	/** 1:1: everyone but the advice seeker is staff. */
	askerMatrixUserId?: string | null;
	/**
	 * The counsellor who owns the case now. Without it a 1:1 treats every
	 * staff author as the owner, like the chat bubbles do.
	 */
	ownerMatrixUserId?: string | null;
	/** The owner as the chat header and the case list name them. */
	ownerLabel: string;
	/** The owner's chosen avatar, as the chat bubbles show it. */
	ownerAvatar?: { avatarKind?: string | null; avatarId?: string | null };
	/** Any other staff member without a public name ("Beratungsperson"). */
	neutralLabel: string;
	/** Rejects logins and IDs (`isPublishableCounsellorName`). */
	isPublishableName: (name: string) => boolean;
}

const localpartOf = (matrixUserId: string) =>
	matrixUserId.replace(/^@/, '').split(':')[0].toLowerCase();

/**
 * Matrix disambiguates equal names as "Anna (@anna.mueller_at_x.de:server)";
 * any embedded Matrix ID or login token disqualifies the whole name.
 */
const carriesLogin = (name: string) => /_at_|@[^\s:]+:/i.test(name);

const publicNameOf = (
	userId: string,
	displayName: string,
	seeker: PreviewSeekerView
) => {
	const name = displayName.trim();
	if (!name || carriesLogin(name) || !seeker.isPublishableName(name)) {
		return null;
	}
	return name.toLowerCase() === localpartOf(userId) ? null : name;
};

const isStaff = (userId: string, seeker: PreviewSeekerView) =>
	seeker.isGroup
		? Boolean(seeker.moderatorIds?.includes(userId))
		: userId !== seeker.askerMatrixUserId;

const isOwner = (userId: string, seeker: PreviewSeekerView) =>
	seeker.ownerMatrixUserId
		? userId === seeker.ownerMatrixUserId
		: !seeker.isGroup;

/**
 * The preview header's people: the authors of the shown messages, newest
 * activity per author. Joined room members can include silent agency
 * counsellors and must never be exposed here (ADR-002).
 *
 * Without `seeker` (a counsellor's view) every author keeps the name the chat
 * shows. With `seeker`, staff are renamed: the case owner reads like the chat
 * header, other staff read their public name or the neutral label, never a
 * login. The viewer and other advice seekers keep their names.
 */
export const buildPreviewParticipants = (
	messages: readonly PreviewAuthorMessage[],
	activityByEvent: ReadonlyMap<string, number>,
	{
		isSystemUser,
		seeker
	}: {
		isSystemUser: (userId: string) => boolean;
		seeker?: PreviewSeekerView;
	}
): StackParticipant[] => {
	const authors = new Map<string, StackParticipant>();
	messages.forEach((message) => {
		const { userId } = message;
		if (!userId || isSystemUser(userId)) return;
		const previous = authors.get(userId);
		const lastActivity = activityByEvent.get(message._id ?? '') ?? 0;
		if (previous && lastActivity <= (previous.lastActivity ?? 0)) return;
		authors.set(userId, {
			userId,
			username: userId,
			displayName: message.displayName ?? '',
			lastActivity
		});
	});
	const participants = [...authors.values()];
	if (!seeker) return participants;

	const ownIds = new Set(seeker.ownIds.filter(Boolean));
	return participants.map((participant) => {
		const { userId } = participant;
		if (ownIds.has(userId)) return { ...participant, isAsker: true };
		if (!isStaff(userId, seeker)) return participant;
		if (isOwner(userId, seeker)) {
			return {
				...participant,
				displayName: seeker.ownerLabel,
				isCounsellor: true,
				avatarKind: seeker.ownerAvatar?.avatarKind ?? undefined,
				avatarId: seeker.ownerAvatar?.avatarId ?? undefined
			};
		}
		return {
			...participant,
			displayName:
				publicNameOf(userId, participant.displayName, seeker) ||
				seeker.neutralLabel,
			isCounsellor: true
		};
	});
};
