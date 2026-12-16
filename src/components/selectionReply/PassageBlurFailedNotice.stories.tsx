import * as React from 'react';
import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import {
	desktop1440Globals,
	phone375Globals
} from '../message/messageStoryShell';
import { useSessionPassageBlur } from './useSessionPassageBlur';

/**
 * The real blur hook lifts a blur without a Matrix client, so the lift fails
 * the way a refused redaction does and the hook raises its pop-up.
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
		appSnackbarStack.clear();
		onRemoveBlur?.('$message', '$blur');
		// The stack is app-wide: leave nothing behind for the next story.
		return () => appSnackbarStack.clear();
		// Once, on mount.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	return <M3SnackbarHost />;
};

const meta = {
	id: 'components-chat-selectionreply-blur-failed-notice',
	title: 'Components/Chat/SelectionReply/Blur failed notice',
	component: FailedLift,
	parameters: {
		docs: {
			description: {
				component:
					'ORISO-Frontend#2322: Lässt sich eine Schwärzung nicht setzen oder aufheben, meldet das der Fehler-Pop-up der App (M3-Snackbar, `errorSnackbarEntry`). Er bleibt stehen, bis die Person ihn schließt. Vorher war es der alte Benachrichtigungs-Toast, der nach 3 Sekunden verschwand.'
			}
		}
	},
	globals: desktop1440Globals
} satisfies Meta<typeof FailedLift>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Still shown after the old 3-second auto-close. */
const stillShownAfterThreeSeconds: Story['play'] = async ({
	canvasElement
}) => {
	const canvas = within(canvasElement.ownerDocument.body);
	const popUp = () => canvas.getByTestId('passage-blur-failed');
	await waitFor(() => expect(popUp()).toBeVisible());
	await new Promise((resolve) => setTimeout(resolve, 3500));
	await expect(popUp()).toBeVisible();
	await expect(popUp()).toHaveAttribute('role', 'alert');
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
