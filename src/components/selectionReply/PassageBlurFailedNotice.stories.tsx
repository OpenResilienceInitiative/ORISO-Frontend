import * as React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
	NotificationDefaultType,
	NotificationsContext
} from '../../globalState/provider/NotificationsProvider';
import { Notifications } from '../notifications/Notifications';
import {
	desktop1440Globals,
	phone375Globals
} from '../message/messageStoryShell';
import { useSessionPassageBlur } from './useSessionPassageBlur';

/**
 * The real blur hook lifts a blur without a Matrix client, so the lift fails
 * the way a refused redaction does and the hook raises its notice.
 */
const FailedLift = () => {
	const { onRemoveBlur } = useSessionPassageBlur({
		matrixRoomId: '!story:oriso.test',
		activeSession: { consultant: { id: 'u-me' } },
		userData: { userId: 'u-me' },
		isConsultant: true,
		isSupervisorView: false
	});
	useEffect(() => {
		onRemoveBlur?.('$message', '$blur');
		// Once, on mount.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	return null;
};

/** Notifications state that behaves like NotificationsProvider's. */
const FailedLiftHarness = () => {
	const [notifications, setNotifications] = useState<
		NotificationDefaultType[]
	>([]);
	const addNotification = useCallback(
		(notification: NotificationDefaultType) =>
			setNotifications((list) =>
				list.some((item) => item.id === notification.id)
					? list
					: [...list, notification]
			),
		[]
	);
	const removeNotification = useCallback(
		(id: string | number) =>
			setNotifications((list) => list.filter((item) => item.id !== id)),
		[]
	);
	const value = useMemo(
		() =>
			({
				notifications,
				setNotifications,
				addNotification,
				removeNotification,
				hasNotification: (id: string | number) =>
					notifications.some((item) => item.id === id)
			}) as never,
		[notifications, addNotification, removeNotification]
	);
	return (
		<NotificationsContext.Provider value={value}>
			<FailedLift />
			<Notifications notifications={notifications} />
		</NotificationsContext.Provider>
	);
};

const meta = {
	id: 'components-chat-selectionreply-blur-failed-notice',
	title: 'Components/Chat/SelectionReply/Blur failed notice',
	component: FailedLiftHarness,
	parameters: {
		docs: {
			description: {
				component:
					'ORISO-Frontend#2322: Lässt sich eine Schwärzung nicht setzen oder aufheben, bleibt der Hinweis stehen, bis die Person ihn schließt. Vorher verschwand er nach 3 Sekunden und wurde leicht übersehen.'
			}
		}
	},
	globals: desktop1440Globals
} satisfies Meta<typeof FailedLiftHarness>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Still shown after the old 3-second auto-close. */
const stillShownAfterThreeSeconds: Story['play'] = async ({
	canvasElement
}) => {
	const canvas = within(canvasElement.ownerDocument.body);
	await waitFor(() => expect(canvas.getByRole('alert')).toBeVisible());
	await new Promise((resolve) => setTimeout(resolve, 3500));
	await expect(canvas.getByRole('alert')).toBeVisible();
};

export const Desktop: Story = {
	name: 'Schwärzung nicht aufgehoben (Desktop)',
	play: stillShownAfterThreeSeconds
};

export const Phone: Story = {
	name: 'Schwärzung nicht aufgehoben (Phone)',
	globals: phone375Globals,
	play: stillShownAfterThreeSeconds
};
