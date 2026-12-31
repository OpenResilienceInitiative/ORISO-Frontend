import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

const CHAT_START_FAILED = 'chat.startFailed';

/** Says that no chat works until the next try (#2868). */
export const showChatStartFailed = (t: (key: string) => string) =>
	appSnackbarStack.enqueue(
		errorSnackbarEntry({
			id: CHAT_START_FAILED,
			title: t(`${CHAT_START_FAILED}.title`),
			text: t(`${CHAT_START_FAILED}.text`),
			action: {
				label: t(`${CHAT_START_FAILED}.retry`),
				// A second start in this page could open the key store that a
				// hung one still holds.
				onClick: () => window.location.reload()
			},
			t
		})
	);

/** A new sign-in without a page load must not find the old message. */
export const clearChatStartFailed = () =>
	appSnackbarStack.dismiss(CHAT_START_FAILED);
