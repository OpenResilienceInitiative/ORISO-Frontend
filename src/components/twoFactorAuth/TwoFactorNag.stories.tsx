import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { UserDataContext } from '../../globalState';
import { AUTHORITIES } from '../../globalState/helpers/stateHelpers';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import type { MatrixClientService } from '../../services/matrixClientService';
import { endpoints } from '../../resources/scripts/endpoints';
import {
	isTwoFactorRecommendationDismissed,
	startTwoFactorRecommendationSignIn
} from '../../services/twoFactorRecommendationState';
import { TwoFactorNag } from './TwoFactorNag';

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

/** The asker's session list: one conversation in which they have written. */
const installSessionList = () => {
	const originalFetch = globalThis.fetch;
	const list = new URL(endpoints.askerSessions, window.location.href);
	const fixture: typeof fetch = async (input, init) => {
		const method =
			init?.method ?? (input instanceof Request ? input.method : 'GET');
		const url = new URL(
			input instanceof Request ? input.url : input,
			window.location.href
		);
		if (method !== 'GET' || url.href !== list.href)
			return originalFetch(input, init);
		return Response.json({
			sessions: [{ session: { id: 12, status: 2 } }]
		});
	};
	globalThis.fetch = fixture;
	return () => {
		if (globalThis.fetch === fixture) globalThis.fetch = originalFetch;
	};
};

/**
 * ADR-047, option C: two-factor authentication stays optional for advice
 * seekers. From the next visit after their first enquiry they get this
 * recommendation once per browser session and account — the existing 2FA nag
 * with its non-deadline copy, never the counsellor deadline, and never at the
 * moment the enquiry is sent.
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
		// A fresh sign-in: no enquiry sent and nothing dismissed yet.
		startTwoFactorRecommendationSignIn();
		const restoreFetch = installSessionList();
		return () => {
			restoreFetch();
			sessionStorage.removeItem('oriso.recoveryReminder.' + USER_ID);
			startTwoFactorRecommendationSignIn();
		};
	}
} satisfies Meta<typeof TwoFactorNag>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LaterVisitAfterEnquiry: Story = {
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
		await expect(
			isTwoFactorRecommendationDismissed(askerUserData.userId)
		).toBe(true);
	}
};
