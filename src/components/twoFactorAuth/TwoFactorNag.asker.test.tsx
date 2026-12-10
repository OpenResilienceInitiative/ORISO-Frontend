// @vitest-environment oriso-jsdom

import * as React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { UserDataContext } from '../../globalState';
import { TwoFactorNag } from './TwoFactorNag';
import { markEnquiryFinalized } from '../../services/recoveryReminderState';

const overlayMock = vi.fn();
const stableMocks = vi.hoisted(() => ({
	openTwoFactorSettings: vi.fn(),
	appConfig: {
		twofactor: {
			startObligatoryHint: new Date(0),
			dateTwoFactorObligatory: new Date(0),
			messages: [
				{
					title: 'reminder-title',
					copy: 'reminder-copy',
					showClose: true
				},
				{
					title: 'mandatory-title',
					copy: 'mandatory-copy',
					showClose: false
				}
			]
		}
	},
	getDevToolbarOption: vi.fn(() => '1'),
	location: { state: {} },
	matrixUserId: '@robbe_aven_9676:oriso.test'
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('react-router-dom', () => ({
	useLocation: () => stableMocks.location
}));

vi.mock('../../hooks/useOpenTwoFactorSettings', () => ({
	useOpenTwoFactorSettings: () => stableMocks.openTwoFactorSettings
}));

vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => stableMocks.appConfig
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');

	return {
		UserDataContext: ReactModule.createContext(undefined)
	};
});

vi.mock('../devToolbar/DevToolbar', () => ({
	STORAGE_KEY_2FA: '2fa',
	useDevToolbar: () => ({
		getDevToolbarOption: stableMocks.getDevToolbarOption
	})
}));

vi.mock('../overlay/Overlay', () => ({
	OVERLAY_FUNCTIONS: { CLOSE: 'CLOSE', REDIRECT: 'REDIRECT' },
	Overlay: (props: unknown) => {
		overlayMock(props);
		return null;
	}
}));

vi.mock('./twoFactorNag.styles', () => ({}));

vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({
		matrixClientService: {
			getClient: () => ({ getUserId: () => stableMocks.matrixUserId })
		}
	})
}));

type OverlayProps = {
	handleOverlay: (buttonFunction: string) => void;
	item: { headline: string; copy: string };
};

const ASKER = 'AUTHORIZATION_USER_DEFAULT';
const ANONYMOUS = 'AUTHORIZATION_ANONYMOUS_DEFAULT';

const asker = (overrides: Record<string, unknown> = {}) =>
	({
		userData: {
			grantedAuthorities: [ASKER],
			twoFactorAuth: { isActive: false, isEnabled: true },
			...overrides
		}
	}) as unknown as React.ContextType<typeof UserDataContext>;

const renderNag = (value = asker()) =>
	render(
		<UserDataContext.Provider value={value}>
			<TwoFactorNag />
		</UserDataContext.Provider>
	);

const shownHeadline = () =>
	(overlayMock.mock.lastCall?.[0] as OverlayProps | undefined)?.item.headline;

// ADR-047: 2FA stays optional for advice seekers; ORISO recommends it once
// the person has sent their first enquiry.
describe('TwoFactorNag for advice seekers (ADR-047)', () => {
	beforeEach(() => {
		overlayMock.mockClear();
		stableMocks.openTwoFactorSettings.mockClear();
		stableMocks.getDevToolbarOption.mockReturnValue('1');
		sessionStorage.clear();
	});

	it('recommends 2FA after the first enquiry was sent', async () => {
		renderNag();
		expect(overlayMock).not.toHaveBeenCalled();

		act(() => markEnquiryFinalized(stableMocks.matrixUserId, 42));

		await waitFor(() =>
			expect(shownHeadline()).toBe('twoFactorAuth.nag.title')
		);
		expect((overlayMock.mock.lastCall?.[0] as OverlayProps).item.copy).toBe(
			'twoFactorAuth.nag.copy'
		);
	});

	it.each([
		[
			'an anonymous live-chat guest',
			asker({ grantedAuthorities: [ASKER, ANONYMOUS] })
		],
		['a temporary account', asker({ temporaryAccount: true })],
		[
			'an asker who already has a second factor',
			asker({ twoFactorAuth: { isActive: true, isEnabled: true } })
		],
		[
			'an asker for whom 2FA setup is not allowed',
			asker({ twoFactorAuth: { isActive: false, isEnabled: false } })
		]
	])('does not recommend 2FA to %s', async (_label, value) => {
		act(() => markEnquiryFinalized(stableMocks.matrixUserId, 42));
		renderNag(value);

		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('is gone for the rest of the browser session after "Später"', async () => {
		act(() => markEnquiryFinalized(stableMocks.matrixUserId, 42));
		const view = renderNag();
		await waitFor(() => expect(shownHeadline()).toBeDefined());

		act(() =>
			(overlayMock.mock.lastCall?.[0] as OverlayProps).handleOverlay(
				'CLOSE'
			)
		);
		view.unmount();
		overlayMock.mockClear();
		renderNag();

		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(overlayMock).not.toHaveBeenCalled();
		expect(stableMocks.openTwoFactorSettings).not.toHaveBeenCalled();
	});

	it('opens the 2FA settings from the primary button', async () => {
		act(() => markEnquiryFinalized(stableMocks.matrixUserId, 42));
		renderNag();
		await waitFor(() => expect(shownHeadline()).toBeDefined());

		act(() =>
			(overlayMock.mock.lastCall?.[0] as OverlayProps).handleOverlay(
				'REDIRECT'
			)
		);

		// Same follow-on as the asker's own "Zugang schützen": after 2FA the
		// recovery-key step (BackupKeyAfterTwoFactorDialog) opens.
		expect(stableMocks.openTwoFactorSettings).toHaveBeenCalledWith({
			showBackupKey: true
		});
	});

	it('stays silent when the dev-toolbar 2FA dialog switch is off', async () => {
		stableMocks.getDevToolbarOption.mockReturnValue('0');
		act(() => markEnquiryFinalized(stableMocks.matrixUserId, 42));
		renderNag();

		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('never shows the counsellor deadline to an advice seeker', async () => {
		renderNag();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(overlayMock).not.toHaveBeenCalled();

		act(() => markEnquiryFinalized(stableMocks.matrixUserId, 42));

		await waitFor(() =>
			expect(shownHeadline()).toBe('twoFactorAuth.nag.title')
		);
		expect(
			overlayMock.mock.calls.map(
				([props]) => (props as OverlayProps).item.headline
			)
		).not.toContain('reminder-title');
	});
});
