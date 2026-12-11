import { useCallback, useContext } from 'react';

import { apiPostError, ERROR_LEVEL_WARN } from '../../api/apiPostError';
import { ActiveSessionContext } from '../../globalState';
import {
	scheduleArchiveCheck,
	shouldCheckArchiveAfterSend
} from './staleArchiveCheck';

/**
 * #2345: a tab that was open while the other side archived the case still
 * shows it as active. Call the returned function after a new message reached
 * the client room: it asks the server and re-opens the case if it is
 * archived, as a send after a reload would. The message is never delayed.
 * Notes to a side room (supervision, team discussion, asides) never re-open.
 */
export const useReopenArchivedAfterSend = ({
	allowDearchive = true,
	toSideRoom = false
}: {
	allowDearchive?: boolean;
	toSideRoom?: boolean;
} = {}) => {
	const { activeSession, reloadActiveSession } =
		useContext(ActiveSessionContext) ?? {};
	const sessionId = activeSession?.item?.id;
	const status = activeSession?.item?.status;
	const isGroup = activeSession?.isGroup;

	return useCallback(
		(sentToSideRoom = false) => {
			if (
				!sessionId ||
				!shouldCheckArchiveAfterSend({
					allowDearchive,
					isSessionArchived: false,
					isGroup,
					status,
					toSideRoom: toSideRoom || sentToSideRoom
				})
			) {
				return;
			}
			void scheduleArchiveCheck(sessionId, {
				onReopened: () => {
					void reloadActiveSession?.();
				},
				onError: (failure) => {
					void apiPostError({
						name: 'StaleTabDearchiveFailed',
						message: `Could not re-open archived session ${sessionId} after a send (${failure.message})`,
						level: ERROR_LEVEL_WARN
					});
				}
			});
		},
		[
			allowDearchive,
			toSideRoom,
			sessionId,
			status,
			isGroup,
			reloadActiveSession
		]
	);
};
