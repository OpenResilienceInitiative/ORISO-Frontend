import { isString } from 'lodash';
import type { ConsentTextData } from '../../../api/apiGetConsentText';
import { consentBindingKey } from '../../registration/accountData/consentAcceptance';
import { getCurrentAuthSubject } from '../../sessionCookie/currentAuthSubject';

const KEY = 'oriso.groupInviteJoinIntent';
const MAX_AGE_MS = 10 * 60_000;

export type GroupInviteConsent = { agencyId: number; binding: string };

export const groupInviteConsent = (
	agencyId: number,
	topicId: number,
	language: string,
	consent: ConsentTextData | null
): GroupInviteConsent => ({
	agencyId,
	binding: consentBindingKey(
		agencyId,
		topicId,
		consent?.versionId,
		JSON.stringify([language, consent?.sentence])
	)
});

/** Carry the accepted policy through the full document load that follows registration. */
export const rememberGroupInviteJoin = (
	chatId: number,
	consent: GroupInviteConsent
): void => {
	const subject = getCurrentAuthSubject();
	if (!subject) return;
	try {
		sessionStorage.setItem(
			KEY,
			JSON.stringify({ chatId, ...consent, subject, at: Date.now() })
		);
	} catch {
		// The normal in-room confirmation remains available.
	}
};

export const readGroupInviteJoin = (
	chatId: number
): GroupInviteConsent | null => {
	const subject = getCurrentAuthSubject();
	if (!subject) return null;
	try {
		const intent = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
		const age = Date.now() - (intent?.at ?? 0);
		if (
			intent?.subject !== subject ||
			intent.chatId !== chatId ||
			!Number.isInteger(intent.agencyId) ||
			!isString(intent.binding) ||
			age < 0 ||
			age > MAX_AGE_MS
		) {
			return null;
		}
		return { agencyId: intent.agencyId, binding: intent.binding };
	} catch {
		return null;
	}
};

export const forgetGroupInviteJoin = (chatId: number): void => {
	if (!readGroupInviteJoin(chatId)) return;
	try {
		sessionStorage.removeItem(KEY);
	} catch {
		// Storage became unavailable after reading the intent.
	}
};
