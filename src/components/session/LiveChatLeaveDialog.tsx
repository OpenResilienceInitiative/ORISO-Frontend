import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import {
	LeftLiveChat,
	markLiveChatEnded,
	onRunningLiveChatLeft
} from './liveChatLeave';

/** Same target as the rail's Live-Chat button: the queue with its chip. */
const LIVE_CHAT_QUEUE_PATH =
	'/sessions/consultant/sessionPreview?chip=liveChat';

type Choice = 'endAndNext' | 'end';

/**
 * Asks what should happen to a live chat the counsellor walked away from
 * (`liveChatLeave`): end it and take the next person, end it, or keep it
 * running. It closes only through an answer; the ✕ and Escape mean "keep
 * running", which leaves the chat untouched.
 */
export const LiveChatLeaveDialog = () => {
	const { t: translate } = useTranslation();
	const navigate = useNavigate();
	const [leftChat, setLeftChat] = useState<LeftLiveChat | null>(null);
	const [busy, setBusy] = useState<Choice | null>(null);
	const [error, setError] = useState('');
	const mounted = useRef(true);

	useEffect(() => {
		mounted.current = true;
		const unsubscribe = onRunningLiveChatLeft((chat) => {
			setError('');
			setBusy(null);
			setLeftChat(chat);
		});
		return () => {
			mounted.current = false;
			unsubscribe();
		};
	}, []);

	if (!leftChat) return null;

	const end = (choice: Choice) => {
		if (busy) return;
		setBusy(choice);
		setError('');
		const { sessionId } = leftChat;
		apiFinishAnonymousConversation(sessionId)
			.catch((failure: unknown) => {
				// Already finished, by the guest or elsewhere: that is the goal.
				if (
					failure instanceof Error &&
					failure.message === 'CONFLICT'
				) {
					return;
				}
				throw failure;
			})
			.then(
				() => {
					markLiveChatEnded(sessionId);
					messageEventEmitter.emit({
						refreshEnquiryList: true,
						refreshSessionList: true,
						sessionId
					});
					if (!mounted.current) return;
					setBusy(null);
					setLeftChat(null);
					if (choice === 'endAndNext') navigate(LIVE_CHAT_QUEUE_PATH);
				},
				() => {
					if (!mounted.current) return;
					setBusy(null);
					setError(translate('liveChat.leave.finishFailed'));
				}
			);
	};

	return (
		<M3Dialog
			title={translate('liveChat.leave.title', { name: leftChat.name })}
			description={translate('liveChat.leave.description')}
			closeLabel={translate('liveChat.leave.keep')}
			// Closing is "keep running": the chat is not touched.
			onClose={() => {
				if (!busy) setLeftChat(null);
			}}
			closable={!busy}
			actions={[
				{
					label: translate('liveChat.leave.keep'),
					onClick: () => setLeftChat(null),
					disabled: Boolean(busy)
				},
				{
					label: translate('liveChat.leave.end'),
					onClick: () => end('end'),
					disabled: Boolean(busy)
				},
				{
					label: translate('liveChat.leave.endAndNext'),
					onClick: () => end('endAndNext'),
					primary: true,
					disabled: Boolean(busy)
				}
			]}
		>
			{error && <p role="alert">{error}</p>}
		</M3Dialog>
	);
};
