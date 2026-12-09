/**
 * "Nachricht hinterlassen" puts the cursor into the conversation the person
 * knocked on — never into another one they moved to with Back/Forward while
 * the knock was open (Codex review, 9 Dec 2026). The app is still on the
 * knock's conversation: focus at once. Elsewhere: open the knock's
 * conversation first, then focus once its composer is there. Without the
 * room to open nothing is focused, rather than the wrong composer.
 */
export const KNOCK_FOCUS_TRIES = 20;
const RETRY_MS = 100;

export const focusKnockConversation = ({
	pathname,
	knock,
	navigate,
	focus
}: {
	pathname: string;
	knock: { sessionId: number; matrixRoomId?: string | null };
	navigate: (path: string) => void;
	/** Focuses the composer; `false` while there is none yet. */
	focus: () => boolean;
}): void => {
	if (pathname.split('/').includes(String(knock.sessionId))) {
		focus();
		return;
	}
	if (!knock.matrixRoomId) return;
	navigate(`/sessions/user/view/${knock.matrixRoomId}/${knock.sessionId}`);
	let tries = 0;
	const attempt = () => {
		tries += 1;
		if (!focus() && tries < KNOCK_FOCUS_TRIES)
			window.setTimeout(attempt, RETRY_MS);
	};
	window.setTimeout(attempt, RETRY_MS);
};
