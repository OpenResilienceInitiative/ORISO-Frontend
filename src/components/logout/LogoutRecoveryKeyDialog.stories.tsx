import * as React from 'react';
import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { LogoutRecoveryKeyDialog } from './LogoutRecoveryKeyDialog';
import { requestLogoutRecoveryKeyReview } from '../../services/logoutRecoveryKeyReview';

const SYNTHETIC_KEY =
	'EsTc 1234 5678 9abc defg hijk lmno pqrs tuvw xyz0 1234 5678';

/** Starts the same review an explicit logout starts and shows its outcome. */
const LogoutWithUnsavedKey = () => {
	const [outcome, setOutcome] = useState('waiting');
	useEffect(() => {
		void requestLogoutRecoveryKeyReview(SYNTHETIC_KEY).then((saved) =>
			setOutcome(saved ? 'logged out' : 'stayed signed in')
		);
	}, []);
	return (
		<>
			<p data-testid="logout-outcome">{outcome}</p>
			<LogoutRecoveryKeyDialog />
		</>
	);
};

const meta = {
	title: 'Organisms/LogoutRecoveryKeyDialog',
	component: LogoutWithUnsavedKey,
	parameters: {
		docs: {
			description: {
				component:
					'Shown once on an explicit logout when this device holds the only copy of the recovery key (#1096 D5). Closing it keeps the person signed in.'
			}
		}
	}
} satisfies Meta<typeof LogoutWithUnsavedKey>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UnsavedKey: Story = {};

export const SavedThenLogsOut: Story = {
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const dialog = await page.findByTestId('logout-recovery-key-dialog');
		// The dialog slides in; wait until the key is on screen.
		await waitFor(() =>
			expect(within(dialog).getByText(SYNTHETIC_KEY)).toBeVisible()
		);
		await userEvent.click(
			dialog.querySelector<HTMLElement>(
				'[data-cy="encryption-key-stored-confirmation"]'
			)!
		);
		await userEvent.click(
			within(dialog).getByRole('button', { name: /^(Fertig|Done)$/ })
		);
		await waitFor(() =>
			expect(page.getByTestId('logout-outcome')).toHaveTextContent(
				'logged out'
			)
		);
	}
};
