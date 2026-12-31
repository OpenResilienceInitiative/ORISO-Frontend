import { useEffect, useState, useSyncExternalStore } from 'react';
import {
	consentChanges,
	isCoveredBySenderAiConsent,
	subscribeToConsentChanges
} from '../services/mediaAiSenderConsent';

/** Whether the sender of a picture allowed the AI image check (#2976). */
export type SenderAiConsentState = 'given' | 'missing' | 'loading';

interface SenderAiConsent {
	state: SenderAiConsentState;
	/** Looks it up again; the sender may have revoked in the meantime. */
	recheck: () => void;
}

interface PictureMessage {
	roomId: string | undefined;
	senderId: string | undefined;
	/** Epoch milliseconds, as the message row holds it. */
	messageTime: string | undefined;
	eventId: string | undefined;
	contentUri: string | undefined;
	forwardOriginEventId?: string | null;
}

/** The SDK's own id of a message that is still being sent. */
const isBeingSent = (eventId: string | undefined): boolean =>
	Boolean(eventId?.startsWith('~'));

/**
 * The sender's consent for one sent picture (product decision, 30 Dec 2026);
 * for a forwarded one also its first sender's (31 Dec 2026).
 *
 * `missing` covers every "no": never given, given only later, revoked, or not
 * known. `needed` is false where the AI could not get the picture anyway; then
 * nobody is asked.
 */
export const useSenderAiConsent = (
	needed: boolean,
	{
		roomId,
		senderId,
		messageTime,
		eventId,
		contentUri,
		forwardOriginEventId
	}: PictureMessage
): SenderAiConsent => {
	const [round, setRound] = useState(0);
	// A consent given or withdrawn on this device reaches pictures on screen.
	const change = useSyncExternalStore(
		subscribeToConsentChanges,
		consentChanges
	);
	const question = JSON.stringify([
		roomId,
		senderId,
		messageTime,
		eventId,
		contentUri,
		// `undefined` and `null` differ here and would look the same as JSON.
		forwardOriginEventId === undefined ? [] : [forwardOriginEventId],
		round,
		change
	]);
	const [answer, setAnswer] = useState<{
		question: string;
		covered: boolean;
	} | null>(null);
	const canAsk = needed && !isBeingSent(eventId);

	useEffect(() => {
		if (!canAsk) {
			return;
		}
		let current = true;
		void isCoveredBySenderAiConsent(
			{
				roomId,
				senderId,
				sentAt: messageTime ? Number(messageTime) : Number.NaN,
				eventId,
				contentUri,
				forwardOriginEventId
			},
			{ fresh: round > 0 }
		).then((covered) => {
			if (current) {
				setAnswer({ question, covered });
			}
		});
		return () => {
			current = false;
			// Switched off and on again, it is a new question: the sender may
			// have revoked in between.
			setAnswer(null);
		};
	}, [
		canAsk,
		question,
		round,
		roomId,
		senderId,
		messageTime,
		eventId,
		contentUri,
		forwardOriginEventId
	]);

	const recheck = () => setRound((last) => last + 1);
	if (!needed) {
		return { state: 'missing', recheck };
	}
	if (answer?.question !== question) {
		return { state: 'loading', recheck };
	}
	return { state: answer.covered ? 'given' : 'missing', recheck };
};
