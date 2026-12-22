/**
 * "Nachricht hinterlassen" puts the cursor into the conversation the person
 * knocked on — never into another one they moved to with Back/Forward while
 * the knock was open (Codex review, 9 Dec 2026). The app is still on the
 * knock's conversation: focus at once. Elsewhere: open the knock's
 * conversation first, then focus once the route really is that conversation.
 * Without the room to open nothing is focused, rather than the wrong
 * composer.
 */
export const KNOCK_FOCUS_TRIES = 20;
const RETRY_MS = 100;
const VIEW = '/sessions/user/view/';

interface KnockConversation {
	sessionId: number;
	matrixRoomId?: string | null;
}

const decode = (segment: string): string => {
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
};

/**
 * The route is the knock's own conversation: `/sessions/user/view/<room>/
 * <session>`, compared segment by segment — not any path that merely
 * contains the session number (review, 9 Dec 2026).
 */
export const isKnockConversationPath = (
	pathname: string,
	knock: KnockConversation
): boolean => {
	if (!pathname.startsWith(VIEW)) return false;
	const [room, session] = pathname.slice(VIEW.length).split('/').map(decode);
	if (session !== String(knock.sessionId)) return false;
	return knock.matrixRoomId ? room === knock.matrixRoomId : true;
};

/** Whether the composer got the focus now, and how to stop later tries. */
export interface KnockConversationFocus {
	focused: boolean;
	cancel: () => void;
}

export const focusKnockConversation = ({
	currentPath,
	knock,
	navigate,
	focus
}: {
	/** The route now (it changes after `navigate`). */
	currentPath: () => string;
	knock: KnockConversation;
	navigate: (path: string) => void;
	/** Focuses the composer; `false` while there is none yet. */
	focus: () => boolean;
}): KnockConversationFocus => {
	if (isKnockConversationPath(currentPath(), knock))
		return { focused: focus(), cancel: () => undefined };
	if (!knock.matrixRoomId) return { focused: false, cancel: () => undefined };
	navigate(`${VIEW}${knock.matrixRoomId}/${knock.sessionId}`);
	let tries = 0;
	let timer: number | undefined;
	const attempt = () => {
		tries += 1;
		/* Only once the route is the knock's conversation: before that the
		   composer in the DOM belongs to another one. */
		const done = isKnockConversationPath(currentPath(), knock) && focus();
		timer =
			!done && tries < KNOCK_FOCUS_TRIES
				? window.setTimeout(attempt, RETRY_MS)
				: undefined;
	};
	timer = window.setTimeout(attempt, RETRY_MS);
	return {
		focused: false,
		cancel: () => {
			if (timer !== undefined) window.clearTimeout(timer);
			timer = undefined;
		}
	};
};
