import { useEffect, useState } from 'react';
import { isCoveredBySenderAiConsent } from '../services/mediaAiSenderConsent';

/** Whether the sender of a picture allowed the AI image check (#2976). */
export type SenderAiConsentState = 'given' | 'missing' | 'loading';

interface SenderAiConsent {
	state: SenderAiConsentState;
	/** Looks it up again; the sender may have revoked in the meantime. */
	recheck: () => void;
}

/**
 * The sender's consent for one sent picture (product decision, 30 Dec 2026).
 *
 * `missing` covers every "no": never given, given only later, revoked, or not
 * known. `needed` is false where the AI could not get the picture anyway; then
 * nobody is asked.
 */
export const useSenderAiConsent = (
	needed: boolean,
	roomId: string | undefined,
	senderId: string | undefined,
	messageTime: string | undefined
): SenderAiConsent => {
	const [round, setRound] = useState(0);
	const question = JSON.stringify([roomId, senderId, messageTime, round]);
	const [answer, setAnswer] = useState<{
		question: string;
		covered: boolean;
	} | null>(null);

	useEffect(() => {
		if (!needed) {
			return;
		}
		let current = true;
		void isCoveredBySenderAiConsent({
			roomId,
			senderId,
			sentAt: messageTime ? Number(messageTime) : Number.NaN
		}).then((covered) => {
			if (current) {
				setAnswer({ question, covered });
			}
		});
		return () => {
			current = false;
		};
	}, [needed, question, roomId, senderId, messageTime]);

	const recheck = () => setRound((last) => last + 1);
	if (!needed) {
		return { state: 'missing', recheck };
	}
	if (answer?.question !== question) {
		return { state: 'loading', recheck };
	}
	return { state: answer.covered ? 'given' : 'missing', recheck };
};
