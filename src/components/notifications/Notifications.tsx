import * as React from 'react';
import './notifications.styles';
import { NotificationType } from '../../globalState';
import { Notification } from './Notification';

type NotificationsProps = {
	notifications: NotificationType[];
};

/**
 * The in-app pop-up stack. Calls never come through here: a ringing call
 * is the call stage's own card (`IncomingCallCard`), with its tone from
 * `soundPlayback` (FE#2926 removed the old call notification).
 */
export const Notifications = (props: NotificationsProps) => (
	<div className="notifications" data-cy="notifications">
		{props.notifications.map((notification: NotificationType) => (
			<Notification notification={notification} key={notification.id} />
		))}
	</div>
);
