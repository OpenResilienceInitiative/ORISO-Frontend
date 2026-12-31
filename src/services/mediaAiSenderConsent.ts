/**
 * #2976 (product decision, 30 Dec 2026): a picture goes to the AI provider
 * only if its sender had consented when sending it and has not revoked since.
 * For a forwarded picture that must be true of the person who first sent it,
 * too (31 Dec 2026).
 *
 * The room's list answers the frequent "no" for all pictures at once. The
 * "yes" comes from the service for each picture: only the homeserver knows who
 * uploaded the file, which gives away a copy that does not say it is one.
 *
 * Fail-closed: an answer that is missing, late or unreadable is a "no". The
 * picture then takes the virus-only path and is shown as not AI-checked.
 */
import { apiGetMediaAiPictureConsent } from '../api/apiMediaAiPictureConsent';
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
	/** Matrix id of the message. */
	eventId: string | undefined;
	/** `mxc://` address of the encrypted file. */
	contentUri: string | undefined;
	/**
	 * For a forwarded copy: the message it was made from, `null` when the copy
	 * does not say. Not set when the message is no copy.
	 */
	forwardOriginEventId?: string | null;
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

let changes = 0;
const listeners = new Set<() => void>();

/** Counts the changes made on this device; see `subscribeToConsentChanges`. */
export const consentChanges = (): number => changes;

/** Tells pictures that are already on screen to ask again. */
export const subscribeToConsentChanges = (
	listener: () => void
): (() => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

/** Forgets what is known, so a change made on this device counts at once. */
export const forgetSenderAiConsents = (roomId?: string): void => {
	if (roomId === undefined) {
		answers.clear();
	} else {
		answers.delete(roomId);
	}
	changes += 1;
	listeners.forEach((listener) => listener());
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

const senderConsented = async (
	roomId: string,
	senderId: string,
	sentAt: number,
	fresh: boolean
): Promise<boolean> => {
	const before = lastNumber;
	const answer = answerOf(roomId, fresh ? before : 0);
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

/**
 * Never rejects: whatever is not known is not covered. `fresh` asks anew
 * instead of sharing an answer from a moment ago, for "check again".
 */
export const isCoveredBySenderAiConsent = async (
	{
		roomId,
		senderId,
		sentAt,
		eventId,
		contentUri,
		forwardOriginEventId
	}: SentPicture,
	{ fresh = false }: { fresh?: boolean } = {}
): Promise<boolean> => {
	if (
		!roomId ||
		!senderId ||
		!Number.isFinite(sentAt) ||
		!eventId ||
		!contentUri ||
		// A copy that does not say of what: nobody can be asked about it.
		forwardOriginEventId === null
	) {
		return false;
	}
	if (!(await senderConsented(roomId, senderId, sentAt, fresh))) {
		return false;
	}
	try {
		const answer = await apiGetMediaAiPictureConsent({
			roomId,
			eventId,
			contentUri,
			originEventId: forwardOriginEventId
		});
		return answer?.covered === true;
	} catch {
		return false;
	}
};
