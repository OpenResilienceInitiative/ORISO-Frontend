import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { UserDataContext } from '../../globalState';
import { AUTHORITIES } from '../../globalState/helpers/stateHelpers';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import type { MatrixClientService } from '../../services/matrixClientService';
import { markEnquiryFinalized } from '../../services/recoveryReminderState';
import { TWO_FACTOR_NAG_DISMISSED_KEY, TwoFactorNag } from './TwoFactorNag';

const USER_ID = '@robbe_aven_9676:example.test';
const service = {
	getClient: () => ({ getUserId: () => USER_ID })
} as unknown as MatrixClientService;
const askerUserData = {
	userId: 'asker-story',
	userName: 'robbe_aven_9676',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
	twoFactorAuth: { isEnabled: true, isActive: false }
};

/**
 * ADR-047: two-factor authentication stays optional for advice seekers.
 * After their first enquiry they get this recommendation once per browser
 * session — the existing 2FA nag with its non-deadline copy, never the
 * counsellor deadline.
 */
const meta = {
	id: 'organisms-twofactornag',
	title: 'Settings/Two-factor authentication/Recommendation for advice seekers',
	component: TwoFactorNag,
	decorators: [
		(Story) => (
			<UserDataContext.Provider
				value={
					{
						userData: askerUserData,
						setUserData: () => undefined,
						reloadUserData: async () => null
					} as never
				}
			>
				<MatrixClientContext.Provider
					value={{
						matrixClientService: service,
						setMatrixClientService: () => undefined
					}}
				>
					<ModalProvider>
						<Story />
						{/* The app renders overlays into #overlay. */}
						<div id="overlay" />
					</ModalProvider>
				</MatrixClientContext.Provider>
			</UserDataContext.Provider>
		)
	],
	beforeEach: () => {
		sessionStorage.removeItem('oriso.recoveryReminder.' + USER_ID);
		sessionStorage.removeItem(TWO_FACTOR_NAG_DISMISSED_KEY);
		markEnquiryFinalized(USER_ID, 12);
		return () => {
			sessionStorage.removeItem('oriso.recoveryReminder.' + USER_ID);
			sessionStorage.removeItem(TWO_FACTOR_NAG_DISMISSED_KEY);
		};
	}
} satisfies Meta<typeof TwoFactorNag>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AfterFirstEnquiry: Story = {
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await waitFor(() =>
			expect(body.getByText('Schützen Sie Ihr Konto')).toBeVisible()
		);
		await expect(
			body.getByRole('button', { name: 'Jetzt schützen' })
		).toBeVisible();
		await expect(
			body.getByRole('button', { name: 'Später erinnern' })
		).toBeVisible();
	}
};

export const LaterHidesForTheSession: Story = {
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await body.findByRole('button', { name: 'Später erinnern' })
		);
		await waitFor(() =>
			expect(
				body.queryByText('Schützen Sie Ihr Konto')
			).not.toBeInTheDocument()
		);
		await expect(sessionStorage.getItem(TWO_FACTOR_NAG_DISMISSED_KEY)).toBe(
			'true'
		);
	}
};
