// @vitest-environment oriso-jsdom

import * as React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { UserDataContext } from '../../globalState';
import { TwoFactorNag } from './TwoFactorNag';
import {
	markEnquirySentSinceSignIn,
	markRegistrationSignIn
} from '../../services/twoFactorRecommendationState';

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
	askerSessions: vi.fn()
}));

vi.mock('../../api/apiGetAskerSessionList', () => ({
	apiGetAskerSessionList: stableMocks.askerSessions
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
		return <div data-testid="two-factor-nag" />;
	}
}));

vi.mock('./twoFactorNag.styles', () => ({}));

type OverlayProps = {
	handleOverlay: (buttonFunction: string) => void;
	item: { headline: string; copy: string };
};

const ASKER = 'AUTHORIZATION_USER_DEFAULT';
const ANONYMOUS = 'AUTHORIZATION_ANONYMOUS_DEFAULT';
const WRITTEN_ENQUIRY = { sessions: [{ session: { id: 42, status: 1 } }] };

const asker = (overrides: Record<string, unknown> = {}) =>
	({
		userData: {
			userId: 'asker-a',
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

const settle = async () => {
	await waitFor(() => expect(stableMocks.askerSessions).toHaveBeenCalled());
	await new Promise((resolve) => setTimeout(resolve, 0));
};

// ADR-047, option C (product owner, 10 Dec 2026): 2FA stays optional for
// advice seekers. From the next visit after their first enquiry, ORISO
// recommends it once per browser session — never at the enquiry moment,
// which stays free of the 2FA invitation (decision of 14 Oct 2026).
describe('TwoFactorNag for advice seekers (ADR-047)', () => {
	// A nag left mounted by the previous case would re-render into the mock.
	afterEach(() => cleanup());
	beforeEach(() => {
		overlayMock.mockClear();
		stableMocks.openTwoFactorSettings.mockClear();
		stableMocks.getDevToolbarOption.mockReturnValue('1');
		stableMocks.askerSessions.mockReset();
		stableMocks.askerSessions.mockResolvedValue(WRITTEN_ENQUIRY);
		sessionStorage.clear();
		localStorage.clear();
	});

	it('recommends 2FA on a later visit to an asker who has sent an enquiry', async () => {
		renderNag();

		await waitFor(() =>
			expect(shownHeadline()).toBe('twoFactorAuth.nag.title')
		);
		expect((overlayMock.mock.lastCall?.[0] as OverlayProps).item.copy).toBe(
			'twoFactorAuth.nag.copy'
		);
	});

	it('stays away in the sign-in during which the enquiry was sent', async () => {
		markEnquirySentSinceSignIn('asker-a');
		renderNag();

		await settle();
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('closes when the asker sends an enquiry while the app is open', async () => {
		const view = renderNag();
		await waitFor(() =>
			expect(view.queryByTestId('two-factor-nag')).not.toBeNull()
		);

		act(() => markEnquirySentSinceSignIn('asker-a'));

		await waitFor(() =>
			expect(view.queryByTestId('two-factor-nag')).toBeNull()
		);
	});

	it('does not appear right after the asker turns a second factor off', async () => {
		const view = renderNag(
			asker({ twoFactorAuth: { isActive: true, isEnabled: true } })
		);
		await new Promise((resolve) => setTimeout(resolve, 0));

		view.rerender(
			<UserDataContext.Provider value={asker()}>
				<TwoFactorNag />
			</UserDataContext.Provider>
		);

		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('stays away after a reload when the asker turned a second factor off in this sign-in', async () => {
		const first = renderNag(
			asker({ twoFactorAuth: { isActive: true, isEnabled: true } })
		);
		await new Promise((resolve) => setTimeout(resolve, 0));
		first.unmount();

		// Reload: a fresh mount that only knows the factor is now off.
		renderNag();

		await settle();
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('still closes on "Später" when the browser refuses to store it', async () => {
		const view = renderNag();
		await waitFor(() => expect(shownHeadline()).toBeDefined());
		const props = overlayMock.mock.lastCall?.[0] as OverlayProps;
		const setItem = vi
			.spyOn(Storage.prototype, 'setItem')
			.mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});
		overlayMock.mockClear();

		try {
			expect(() => act(() => props.handleOverlay('CLOSE'))).not.toThrow();
			// A later refresh of the user data must not bring it back.
			view.rerender(
				<UserDataContext.Provider value={asker()}>
					<TwoFactorNag />
				</UserDataContext.Provider>
			);

			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			setItem.mockRestore();
		}
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it.each([
		['no conversation yet', { sessions: [] }],
		[
			'only an unsent registration enquiry',
			{ sessions: [{ session: { id: 7, status: 0 } }] }
		],
		[
			'an unsent registration enquiry whose status comes as text',
			{ sessions: [{ session: { id: 7, status: '0' } }] }
		],
		[
			'a conversation without a status',
			{ sessions: [{ session: { id: 7 } }] }
		]
	])('does not recommend 2FA to an asker with %s', async (_label, list) => {
		stableMocks.askerSessions.mockResolvedValue(list);
		renderNag();

		await settle();
		expect(overlayMock).not.toHaveBeenCalled();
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
		renderNag(value);

		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('remembers "Später" per account for the rest of the browser session', async () => {
		const first = renderNag();
		await waitFor(() => expect(shownHeadline()).toBeDefined());
		act(() =>
			(overlayMock.mock.lastCall?.[0] as OverlayProps).handleOverlay(
				'CLOSE'
			)
		);
		first.unmount();

		overlayMock.mockClear();
		const again = renderNag();
		await settle();
		expect(overlayMock).not.toHaveBeenCalled();
		again.unmount();

		// Another account in the same browser session still gets it.
		renderNag(asker({ userId: 'asker-b' }));
		await waitFor(() =>
			expect(shownHeadline()).toBe('twoFactorAuth.nag.title')
		);
	});

	it('opens 2FA setup followed by the recovery-key step', async () => {
		renderNag();
		await waitFor(() => expect(shownHeadline()).toBeDefined());

		act(() =>
			(overlayMock.mock.lastCall?.[0] as OverlayProps).handleOverlay(
				'REDIRECT'
			)
		);

		expect(stableMocks.openTwoFactorSettings).toHaveBeenCalledWith({
			showBackupKey: true
		});
	});

	it('stays silent when the dev-toolbar 2FA dialog switch is off', async () => {
		stableMocks.getDevToolbarOption.mockReturnValue('0');
		renderNag();

		await settle();
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('stays away in the sign-in of a direct-link registration, whose conversation exists before any send', async () => {
		// The server opens the conversation with the counsellor at once.
		stableMocks.askerSessions.mockResolvedValue({
			sessions: [{ session: { id: 9, status: 2 } }]
		});
		markRegistrationSignIn();
		renderNag();

		await settle();
		expect(overlayMock).not.toHaveBeenCalled();
	});

	it('writes no recommendation state for a counsellor with an active second factor', async () => {
		renderNag(
			asker({
				userId: 'counsellor-a',
				grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
				twoFactorAuth: { isActive: true, isEnabled: true }
			})
		);
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(
			Object.keys(localStorage).filter((key) =>
				key.startsWith('oriso.twoFactorRecommendation.')
			)
		).toEqual([]);
	});

	it('never shows the counsellor deadline to an advice seeker', async () => {
		renderNag();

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
