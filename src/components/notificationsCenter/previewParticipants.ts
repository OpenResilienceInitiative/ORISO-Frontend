import type { StackParticipant } from '../message/participantStack';

/** The fields of a preview message this needs; `MessageItem` fits. */
export interface PreviewAuthorMessage {
	_id?: string;
	userId?: string;
	displayName?: string;
}

/**
 * ORISO-Frontend#2934: what the advice seeker may read about the people in a
 * preview. A counsellor without a public name has their login as Matrix name,
 * so the Matrix name is only shown when it is publishable and not that login.
 */
export interface PreviewSeekerView {
	/** The viewer's own ids: their own name is theirs to read. */
	ownIds: readonly (string | null | undefined)[];
	/** The counsellor who owns the case now. */
	ownerMatrixUserId?: string | null;
	/** The owner as the chat header names them ("Ihre Beratungsperson"). */
	ownerLabel: string;
	/** Anyone else on the staff side ("Beratungsperson"). */
	neutralLabel: string;
	/** Rejects logins and IDs (`isPublishableCounsellorName`). */
	isPublishableName: (name: string) => boolean;
}

const localpartOf = (matrixUserId: string) =>
	matrixUserId.replace(/^@/, '').split(':')[0].toLowerCase();

const publicNameOf = (
	userId: string,
	displayName: string,
	seeker: PreviewSeekerView
) => {
	const name = displayName.trim();
	if (!name || !seeker.isPublishableName(name)) return null;
	return name.toLowerCase() === localpartOf(userId) ? null : name;
};

/**
 * The preview header's people: the authors of the shown messages, newest
 * activity per author. Joined room members can include silent agency
 * counsellors and must never be exposed here (ADR-002).
 *
 * Without `seeker` (a counsellor's view) every author keeps the name the chat
 * shows. With `seeker`, only the viewer keeps their own name; the case owner
 * reads like the chat header and other staff read their public name or the
 * neutral label, never a login.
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
		if (ownIds.has(participant.userId)) {
			return { ...participant, isAsker: true };
		}
		const displayName =
			participant.userId === seeker.ownerMatrixUserId
				? seeker.ownerLabel
				: publicNameOf(
						participant.userId,
						participant.displayName,
						seeker
					) || seeker.neutralLabel;
		return { ...participant, displayName, isCounsellor: true };
	});
};
