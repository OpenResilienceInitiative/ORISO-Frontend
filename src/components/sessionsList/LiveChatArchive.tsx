import * as React from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';
import { liveChatGuestName } from '../session/runningLiveChat';
import { getSessionNavigationPath } from '../sessionsListItem/sessionsListItemHelpers';

/**
 * The server deletes a finished anonymous chat after 2820 minutes, checked
 * hourly (`user.anonymous.deleteworkflow`): at the latest 48 hours.
 */
const DELETED_WITHIN_MS = 48 * 60 * 60 * 1000;

/** When the chat is gone at the latest; its last message is the end notice. */
export const deletionDeadlineOf = (raw: ListItemInterface): number | null => {
	const endedAt = Number(raw.session?.messageDate);
	return Number.isFinite(endedAt) && endedAt > 0
		? endedAt * 1000 + DELETED_WITHIN_MS
		: null;
};

/**
 * Finished live chats (product owner, 3 Dec 2026): they leave the
 * counsellor's conversations, but lie here, readable, until the server
 * deletes them. Folded by default so the running conversations stay on top.
 */
export const LiveChatArchive = ({
	sessions,
	listPath
}: {
	sessions: ReadonlyArray<ListItemInterface>;
	listPath: string;
}) => {
	const { t: translate, i18n } = useTranslation();
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);
	if (sessions.length === 0) return null;

	const newestFirst = [...sessions].sort(
		(a, b) =>
			Number(b.session?.messageDate ?? 0) -
			Number(a.session?.messageDate ?? 0)
	);
	const formatDeadline = (time: number) =>
		new Date(time).toLocaleString(i18n?.language?.split('@')[0] || 'de', {
			weekday: 'short',
			day: '2-digit',
			month: '2-digit',
			hour: '2-digit',
			minute: '2-digit'
		});

	return (
		<section className="sessionsList__liveChatArchive">
			<button
				type="button"
				className="sessionsList__liveChatArchiveToggle"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
			>
				{translate('liveChat.archive.title', {
					count: sessions.length
				})}
			</button>
			{open && (
				<ul className="sessionsList__liveChatArchiveList">
					{newestFirst.map((raw) => {
						const session = raw.session;
						if (!session?.id) return null;
						const deadline = deletionDeadlineOf(raw);
						const path = getSessionNavigationPath({
							listPath,
							sessionId: session.id,
							groupId: session.matrixRoomId,
							rid: session.matrixRoomId,
							isGroup: false,
							isAsker: false,
							isEmptyEnquiry: false,
							isLiveChat: true,
							tabSuffix: ''
						});
						return (
							<li key={session.id}>
								<a
									href={path}
									onClick={(event) => {
										event.preventDefault();
										navigate(path);
									}}
								>
									<span className="sessionsList__liveChatArchiveName">
										{liveChatGuestName(raw.user)}
									</span>
									{deadline !== null && (
										<span className="sessionsList__liveChatArchiveDeadline">
											{translate(
												'liveChat.archive.deletedBy',
												{
													date: formatDeadline(
														deadline
													)
												}
											)}
										</span>
									)}
								</a>
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
};
