import * as React from 'react';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserDataContext } from '../../globalState';
import { usePracticeActive } from '../../practice';
import {
	type MessageEventData,
	messageEventEmitter
} from '../../services/messageEventEmitter';
import {
	fetchRunningLiveChats,
	type RunningLiveChat
} from '../session/runningLiveChat';
import { forgetEndedLiveChatLeaves } from '../session/liveChatLeave';
import { getSessionNavigationPath } from '../sessionsListItem/sessionsListItemHelpers';
import { LiveChatFilterIcon } from './SessionToolbarFilterIcons';
import {
	useSessionListRail,
	useSessionListRailWiden
} from './SessionListRailContext';
import './runningLiveChatsBar.styles.scss';

/** One lookup for a burst of events (accept, end, new messages). */
export const RUNNING_LIVE_CHATS_EVENT_DELAY_MS = 500;
/** A guest who ends a chat, or its clean-up, is no event for the counsellor. */
export const RUNNING_LIVE_CHATS_REFRESH_MS = 60 * 1000;

/**
 * The counsellor's running live chats, looked up again whenever the lists
 * refresh and, while some are running, every minute in a visible tab. A failed
 * lookup keeps the last known chats and is repeated after a minute.
 */
const useRunningLiveChats = (consultantId: string): RunningLiveChat[] => {
	const [chats, setChats] = useState<RunningLiveChat[]>([]);
	const refresh = useRef<() => void>(() => undefined);
	const [failed, setFailed] = useState(false);
	const keepsLooking = failed || chats.length > 0;

	useEffect(() => {
		let latest = 0;
		let timer: number | undefined;
		const load = () => {
			latest += 1;
			const request = latest;
			fetchRunningLiveChats(consultantId).then(
				(running) => {
					if (request !== latest) return;
					setChats(running);
					forgetEndedLiveChatLeaves(
						running.map(({ sessionId }) => sessionId)
					);
					setFailed(false);
				},
				() => {
					if (request === latest) setFailed(true);
				}
			);
		};
		const onEvent = ({
			refreshSessionList,
			sessionId
		}: MessageEventData) => {
			// Enquiry refreshes alone never change the counsellor's own chats.
			if (!refreshSessionList && !sessionId) return;
			window.clearTimeout(timer);
			timer = window.setTimeout(load, RUNNING_LIVE_CHATS_EVENT_DELAY_MS);
		};
		refresh.current = load;
		load();
		messageEventEmitter.on(onEvent);
		return () => {
			latest = -1;
			refresh.current = () => undefined;
			window.clearTimeout(timer);
			messageEventEmitter.off(onEvent);
		};
	}, [consultantId]);

	useEffect(() => {
		if (!keepsLooking) return undefined;
		const timer = window.setInterval(() => {
			if (!document.hidden) refresh.current();
		}, RUNNING_LIVE_CHATS_REFRESH_MS);
		return () => window.clearInterval(timer);
	}, [keepsLooking]);

	return chats;
};

/**
 * By session id, not by address: after an accept the room id in the address is
 * not encoded the way the links here are.
 */
const isOpenChat = (pathname: string, sessionId: number) =>
	new RegExp(`/sessionView/[^/]+/${sessionId}(/|$)`).test(pathname);

const chatPath = ({ sessionId, roomId }: RunningLiveChat) =>
	getSessionNavigationPath({
		listPath: '/sessions/consultant/sessionView',
		sessionId,
		groupId: roomId,
		rid: roomId,
		isGroup: false,
		isAsker: false,
		isEmptyEnquiry: false,
		isLiveChat: true,
		tabSuffix: ''
	});

export interface RunningLiveChatsBarViewProps {
	chats: RunningLiveChat[];
	/** The list is the narrow icon rail: only icon and number fit. */
	rail?: boolean;
	onWiden?: () => void;
}

export const RunningLiveChatsBarView = ({
	chats,
	rail = false,
	onWiden
}: RunningLiveChatsBarViewProps) => {
	const { t: translate } = useTranslation();
	const titleId = useId();
	const { pathname } = useLocation();
	if (!chats.length) return null;
	const title = translate('liveChat.running.title', {
		number: chats.length
	});

	if (rail) {
		const content = (
			<>
				<LiveChatFilterIcon />
				<span aria-hidden="true">{chats.length}</span>
			</>
		);
		return onWiden ? (
			<button
				type="button"
				className="runningLiveChatsRail"
				aria-label={title}
				title={title}
				onClick={onWiden}
				data-cy="running-live-chats-rail"
			>
				{content}
			</button>
		) : (
			<span
				className="runningLiveChatsRail"
				title={title}
				data-cy="running-live-chats-rail"
			>
				{content}
				<span className="sr-only">{title}</span>
			</span>
		);
	}

	return (
		<section
			className="runningLiveChatsBar"
			aria-labelledby={titleId}
			data-cy="running-live-chats"
		>
			<p id={titleId} className="runningLiveChatsBar__title">
				<LiveChatFilterIcon />
				{title}
			</p>
			<ul className="runningLiveChatsBar__chats">
				{chats.map((chat) => (
					<li key={chat.sessionId}>
						<Link
							to={chatPath(chat)}
							aria-current={
								isOpenChat(pathname, chat.sessionId)
									? 'page'
									: undefined
							}
							className="runningLiveChatsBar__chat"
						>
							{chat.name || `#${chat.sessionId}`}
						</Link>
					</li>
				))}
			</ul>
			{chats.length > 1 && (
				<p className="runningLiveChatsBar__hint">
					{translate('liveChat.running.hint')}
				</p>
			)}
		</section>
	);
};

const LoadedRunningLiveChatsBar = ({
	consultantId
}: {
	consultantId: string;
}) => {
	const rail = useSessionListRail();
	const onWiden = useSessionListRailWiden();
	const chats = useRunningLiveChats(consultantId);
	return (
		<RunningLiveChatsBarView chats={chats} rail={rail} onWiden={onWiden} />
	);
};

/**
 * Every live chat the counsellor is running, above both conversation lists
 * (#3039): counsellors may hold several at once, and one without new messages
 * would otherwise sink down the list and be forgotten.
 */
export const RunningLiveChatsBar = () => {
	const { userData } = useContext(UserDataContext);
	const isPractice = usePracticeActive();
	const consultantId = userData?.userId;
	if (isPractice || !consultantId) return null;
	return (
		<LoadedRunningLiveChatsBar
			key={consultantId}
			consultantId={consultantId}
		/>
	);
};
