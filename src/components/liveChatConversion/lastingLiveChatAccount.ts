import { useEffect, useState } from 'react';
import {
	getConversionStatus,
	type ConversionState
} from './liveChatConversionApi';

/**
 * US#1601: account states in which the Live Chat identity is a lasting account
 * the person can sign in to again. Such an account is no longer a guest: its
 * chat must not be finished on sign-out and the guest gates (name choice,
 * waiting room) do not apply to it after a fresh sign-in.
 *
 * `PROMOTION_PENDING` is deliberately not lasting yet: the password has not
 * been confirmed, so the person cannot sign in again.
 */
const LASTING_STATES: ReadonlySet<ConversionState> = new Set<ConversionState>([
	'PROMOTED',
	'ALREADY_REGISTERED'
]);

export const isLastingConversionState = (state: ConversionState): boolean =>
	LASTING_STATES.has(state);

/**
 * Asks the server whether the signed-in Live Chat identity is a lasting
 * account. `null` when that cannot be told (request failed, malformed answer,
 * or the answer belongs to another user than `expectedUserId`).
 */
export const fetchIsLastingLiveChatAccount = async (
	expectedUserId?: string
): Promise<boolean | null> =>
	(await fetchLiveChatAccount(expectedUserId)).lasting;

export interface LiveChatAccount {
	/** `null` while unknown: loading, the request failed, or another user. */
	lasting: boolean | null;
	/**
	 * FE#2798: the server offers "keep my account" for this guest. It says no
	 * when the tenant switched the conversion off, so this is the one gate for
	 * every way into `/live-chat/convert`.
	 */
	conversionOffered: boolean;
	/**
	 * Whether `/live-chat/convert` has something to do: keep the account where
	 * offered, or write a request with an account that was already kept.
	 */
	conversionPageUseful: boolean;
	/** The request is over, with or without an answer. */
	answered: boolean;
}

const OFFERED_STATES: ReadonlySet<ConversionState> = new Set<ConversionState>([
	'ELIGIBLE',
	'ANONYMOUS_FINISHED',
	'PROMOTION_PENDING'
]);

const UNKNOWN: LiveChatAccount = {
	lasting: null,
	conversionOffered: false,
	conversionPageUseful: false,
	answered: false
};

const fetchLiveChatAccount = async (
	expectedUserId?: string
): Promise<LiveChatAccount> => {
	try {
		const status = await getConversionStatus();
		if (expectedUserId && status.userId !== expectedUserId)
			return { ...UNKNOWN, answered: true };
		const lasting = isLastingConversionState(status.state);
		const conversionOffered = OFFERED_STATES.has(status.state);
		return {
			lasting,
			conversionOffered,
			conversionPageUseful: conversionOffered || lasting,
			answered: true
		};
	} catch {
		return { ...UNKNOWN, answered: true };
	}
};

/**
 * The server's answer for the signed-in user while `enabled`. An answer for a
 * previous user is never returned.
 */
export const useLiveChatAccount = (
	enabled: boolean,
	userId: string | undefined
): LiveChatAccount => {
	const [answer, setAnswer] = useState<{
		userId: string;
		account: LiveChatAccount;
	} | null>(null);

	useEffect(() => {
		if (!enabled || !userId) return;
		let active = true;
		void fetchLiveChatAccount(userId).then((account) => {
			if (active) setAnswer({ userId, account });
		});
		return () => {
			active = false;
		};
	}, [enabled, userId]);

	return enabled && userId && answer?.userId === userId
		? answer.account
		: UNKNOWN;
};
