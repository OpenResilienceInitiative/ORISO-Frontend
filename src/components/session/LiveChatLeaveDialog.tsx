import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import { finishLiveChat } from './finishLiveChat';
import { openNextAwakeLiveChat } from './nextLiveChat';
import {
	LeftLiveChat,
	markLiveChatEnded,
	onRunningLiveChatLeft,
	settleHeldLiveChatLeaves
} from './liveChatLeave';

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
	const { pathname } = useLocation();
	const [leftChat, setLeftChat] = useState<LeftLiveChat | null>(null);
	const [busy, setBusy] = useState<Choice | null>(null);
	const [error, setError] = useState('');
	const mounted = useRef(true);
	// An end in flight owns the dialog: a second leave waits its turn.
	const busyRef = useRef(false);

	useEffect(() => {
		mounted.current = true;
		const unsubscribe = onRunningLiveChatLeft((chat) => {
			if (busyRef.current) return;
			setError('');
			setBusy(null);
			setLeftChat(chat);
		});
		return () => {
			mounted.current = false;
			unsubscribe();
		};
	}, []);

	// After the subscription above: a held leave must find its listener.
	useEffect(() => {
		settleHeldLiveChatLeaves();
	}, [pathname]);

	if (!leftChat) return null;

	const end = (choice: Choice) => {
		if (busyRef.current) return;
		busyRef.current = true;
		setBusy(choice);
		setError('');
		const { sessionId } = leftChat;
		finishLiveChat(sessionId).then(
			() => {
				busyRef.current = false;
				markLiveChatEnded(sessionId);
				messageEventEmitter.emit({
					refreshEnquiryList: true,
					refreshSessionList: true,
					sessionId
				});
				if (!mounted.current) return;
				setBusy(null);
				setLeftChat(null);
				// The first awake guest; sleeping guests are skipped.
				if (choice === 'endAndNext')
					void openNextAwakeLiveChat(navigate);
			},
			() => {
				busyRef.current = false;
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
