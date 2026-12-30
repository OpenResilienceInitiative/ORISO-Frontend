/**
 * #2976 (product decision, 30 Dec 2026): a picture goes to the AI provider
 * only if its sender had consented when sending it and has not revoked since.
 *
 * Fail-closed: an answer that is missing, late or unreadable is a "no". The
 * picture then takes the virus-only path and is shown as not AI-checked.
 */
import {
	apiGetMediaAiSenderConsents,
	type MediaAiSenderConsent
} from '../api/apiMediaAiSenderConsents';

export interface SentPicture {
	/** Matrix id of the room the picture was sent to. */
	roomId: string | undefined;
	/** Matrix id of the sender. */
	senderId: string | undefined;
	/** When it was sent, epoch milliseconds. */
	sentAt: number;
}

interface RoomAnswer {
	/** Tells an answer asked for by this call from an earlier one. */
	number: number;
	askedAt: number;
	consents: Promise<MediaAiSenderConsent[]>;
}

/** A room that opens shows many pictures at once; they share one answer. */
const SHARED_FOR_MS = 5_000;

const answers = new Map<string, RoomAnswer>();
let lastNumber = 0;

const ask = async (roomId: string): Promise<MediaAiSenderConsent[]> => {
	try {
		const consents = await apiGetMediaAiSenderConsents(roomId);
		return Array.isArray(consents) ? consents : [];
	} catch {
		return [];
	}
};

const answerOf = (roomId: string, newerThan = 0): RoomAnswer => {
	const known = answers.get(roomId);
	if (
		known &&
		known.number > newerThan &&
		Date.now() - known.askedAt < SHARED_FOR_MS
	) {
		return known;
	}
	const answer = {
		number: ++lastNumber,
		askedAt: Date.now(),
		consents: ask(roomId)
	};
	answers.set(roomId, answer);
	return answer;
};

/** Forgets what is known, so a change made on this device counts at once. */
export const forgetSenderAiConsents = (roomId?: string): void => {
	if (roomId === undefined) {
		answers.clear();
	} else {
		answers.delete(roomId);
	}
};

const covers = (
	consents: MediaAiSenderConsent[],
	senderId: string,
	sentAt: number
): boolean =>
	consents.some(
		(consent) =>
			consent?.matrixUserId === senderId &&
			// An unreadable time is NaN, and nothing is later than NaN.
			Date.parse(consent.consentedAt) <= sentAt
	);

/** Never rejects: whatever is not known is not covered. */
export const isCoveredBySenderAiConsent = async ({
	roomId,
	senderId,
	sentAt
}: SentPicture): Promise<boolean> => {
	if (!roomId || !senderId || !Number.isFinite(sentAt)) {
		return false;
	}
	const before = lastNumber;
	const answer = answerOf(roomId);
	if (covers(await answer.consents, senderId, sentAt)) {
		return true;
	}
	if (answer.number > before) {
		return false;
	}
	// The shared "no" may be older than the consent: someone can consent and
	// send a picture within seconds. All pictures share this second answer too.
	return covers(await answerOf(roomId, before).consents, senderId, sentAt);
};
