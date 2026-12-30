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
	/** The chat is just being finished: the answer is about to change. */
	finishing?: boolean;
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
			finishing: status.state === 'FINISH_PENDING',
			answered: true
		};
	} catch {
		return { ...UNKNOWN, answered: true };
	}
};

/* The guest's screen reacts to the "left" notice, which the server posts before
   the finish is committed. Ask again until it is, but not for ever. */
export const FINISH_RETRY_MS = 1000;
const FINISH_RETRIES = 15;

/**
 * The server's answer for the signed-in user while `enabled`. An answer for a
 * previous user is never returned. `userId` is unknown in the live chat's entry
 * room, which runs without the loaded user data; the server's answer is always
 * about the signed-in identity.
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
		if (!enabled) return;
		let active = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const ask = (retries: number) =>
			void fetchLiveChatAccount(userId).then((account) => {
				if (!active) return;
				if (account.finishing && retries > 0) {
					timer = setTimeout(() => ask(retries - 1), FINISH_RETRY_MS);
					return;
				}
				setAnswer({ userId: userId ?? '', account });
			});
		ask(FINISH_RETRIES);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [enabled, userId]);

	return enabled && answer?.userId === (userId ?? '')
		? answer.account
		: UNKNOWN;
};
