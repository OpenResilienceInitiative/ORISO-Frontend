// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { AuthenticatedApp } from './AuthenticatedApp';
import { UserDataContext } from '../../globalState';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import { UserDataProvider } from '../../globalState/provider/UserDataProvider';
import type { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';
import {
	MatrixBootstrapThrottledError,
	NoChatForAccountError
} from '../../services/matrixBootstrapRetry';
import type { MatrixClientService } from '../../services/matrixClientService';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import {
	AUTH_SESSION_CHANGE_EVENT,
	removeAllCookies,
	setValueInCookie
} from '../sessionCookie/accessSessionCookie';
import {
	REFRESH_TOKEN_VALID_UNTIL_KEY,
	removeTokenExpiryFromLocalStorage
} from '../sessionCookie/accessSessionLocalStorage';
import {
	APP_SESSION_ENDED_KEY,
	getAppSessionScope,
	publishAppSessionEnd
} from '../sessionCookie/observeAppSession';

const mocks = vi.hoisted(() => ({
	logout: vi.fn(),
	peerTeardown: vi.fn(),
	localTeardown: vi.fn(),
	setMatrix: vi.fn(),
	getUserData: vi.fn(),
	getConsultingTypes: vi.fn(),
	redirectToErrorPage: vi.fn(),
	getAuthSubject: vi.fn(),
	getMatrixAccessToken: vi.fn(),
	createMatrixClient: vi.fn(),
	updatePassword: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../globalState', async () => {
	const { createContext } = await import('react');
	const { ModalContext } = await import(
		'../../globalState/context/ModalContext'
	);
	const { UserDataContext } = await import(
		'../../globalState/context/UserDataContext'
	);
	const setter = () => {};
	return {
		ModalContext,
		UserDataContext,
		ConsultingTypesContext: createContext({ setConsultingTypes: setter }),
		InformalContext: createContext({ setInformal: setter }),
		LocaleContext: createContext({ locale: 'de', setLocale: setter }),
		NotificationsContext: createContext({ setNotifications: setter }),
		hasUserAuthority: () => false,
		AUTHORITIES: {
			CONSULTANT_DEFAULT: 'consultant'
		}
	};
});
vi.mock('./Routing', async () => {
	const { useContext } = await import('react');
	const { useLocation } = await import('react-router-dom');
	const { UserDataContext } = await import('../../globalState');
	const { PasswordReset } = await import('../passwordReset/PasswordReset');
	return {
		Routing: ({ logout }: { logout: () => void }) => {
			const { userData } = useContext(UserDataContext);
			const { pathname } = useLocation();
			return (
				<>
					<p>
						Private profile:{' '}
						{String(userData.appointmentFeatureEnabled)}
					</p>
					<button type="button" onClick={logout}>
						Sign out
					</button>
					{pathname === securityPath && <PasswordReset />}
				</>
			);
		}
	};
});
vi.mock('./Loading', () => ({ Loading: () => <p>Loading session</p> }));
vi.mock('../../api', () => ({
	apiGetConsultingTypes: mocks.getConsultingTypes,
	apiGetUserData: mocks.getUserData,
	apiUpdatePassword: mocks.updatePassword
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('focus-trap-react', () => ({
	default: ({ children }: React.PropsWithChildren) => <>{children}</>
}));
vi.mock('../animatedIllustration/AnimatedIllustration', () => ({
	CheckAnimation: () => null
}));
vi.mock('../../utils/tenantSettingsHelper', () => ({
	getTenantSettings: () => ({})
}));
vi.mock('../auth/auth', () => ({
	handleTokenRefresh: vi.fn().mockResolvedValue(undefined),
	isTokenRefreshUnavailableError: () => false
}));
vi.mock('../error/errorHandling', async (importOriginal) => ({
	...(await importOriginal<typeof import('../error/errorHandling')>()),
	redirectToErrorPage: mocks.redirectToErrorPage
}));
// #1096: no only-copy recovery key here, so sign-out goes straight on.
vi.mock('../../services/logoutRecoveryKeyReview', () => ({
	decideForgetDevice: vi.fn().mockResolvedValue('forget')
}));
vi.mock('../logout/LogoutRecoveryKeyDialog', () => ({
	LogoutRecoveryKeyDialog: () => null
}));
vi.mock('../logout/logout', () => ({
	logout: mocks.logout,
	teardownLocalSession: mocks.localTeardown,
	teardownPeerLocalSession: mocks.peerTeardown
}));
vi.mock('../sessionCookie/getMatrixAccessToken', () => ({
	getCurrentAuthSubject: mocks.getAuthSubject,
	getMatrixAccessToken: mocks.getMatrixAccessToken,
	createMatrixClient: mocks.createMatrixClient,
	clearPersistedMatrixDeviceId: vi.fn(),
	persistMatrixLoginData: vi.fn()
}));
vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({
		matrixClientService: null,
		setMatrixClientService: mocks.setMatrix
	})
}));
vi.mock('../../globalState/provider/CallProvider', () => ({
	useCall: () => ({})
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({ releaseToggles: {}, urls: { toLogin: '/login' } })
}));
vi.mock('../../hooks/useNotificationPermission', () => ({
	useNotificationPermission: vi.fn()
}));
vi.mock('../../hooks/useAuthenticatedChatRecovery', () => ({
	useAuthenticatedChatRecovery: vi.fn()
}));
vi.mock('../../hooks/usePendingGroupChatJoin', () => ({
	usePendingGroupChatJoin: () => true
}));
vi.mock('../../hooks/useDisplayFilter', () => ({
	useDisplayFilterStoreBinding: vi.fn()
}));
vi.mock('../../hooks/useTimelineSettings', () => ({
	useTimelineSettingsStoreBinding: vi.fn()
}));
vi.mock('../../hooks/useAccountInactivityActivity', () => ({
	useAccountInactivityActivity: vi.fn()
}));
vi.mock('../groupChat/groupJoinHandoverCopy', () => ({
	useGroupJoinHandoverCopy: () => undefined
}));
vi.mock('../twoFactorAuth/AccountSetupGate', () => ({
	AccountSetupGate: () => null
}));
vi.mock('../twoFactorAuth/accountSetupStep', () => ({
	isAccountSetupPending: () => false,
	resolveAccountSetupStep: () => null
}));
vi.mock('../registration/autoLogin', () => ({
	POST_REGISTRATION_LOADER_KEY: 'test-registration'
}));
vi.mock('../E2EEncryptionSupportBanner/E2EEncryptionSupportBanner', () => ({
	E2EEncryptionSupportBanner: () => null
}));
vi.mock('../E2EEncryptionSupportBanner/KeyBackupRecoveryPrompt', () => ({
	KeyBackupRecoveryBoundary: ({ children }: React.PropsWithChildren) =>
		children
}));
vi.mock('../E2EEncryptionSupportBanner/RecoveryKeySaveReminder', () => ({
	RecoveryKeySaveReminder: () => null
}));
vi.mock('../m3Snackbar/M3SnackbarHost', () => ({ M3SnackbarHost: () => null }));
vi.mock('../../practice/PracticeLayer', () => ({
	PracticeLayer: ({ children }: React.PropsWithChildren) => children
}));
vi.mock('../groupChat/joinRequest/JoinRequestCenter', () => ({
	JoinRequestCenter: () => null
}));
vi.mock('../groupChat/joinRequest/httpJoinRequestTransport', () => ({
	httpJoinRequestTransport: {}
}));
vi.mock('./BuildIdentity', () => ({
	AuthenticatedBuildIdentityBoundary: ({
		children
	}: React.PropsWithChildren) => children
}));
vi.mock('../../utils/displayFilter/store', () => ({
	displayFilterStore: { detachClient: vi.fn() }
}));
vi.mock('../../utils/appConfig', () => ({
	appConfig: { blockConsultantAppLogin: false }
}));

const securityPath = '/profile/einstellungen/sicherheit';
const profile = {
	userId: 'synthetic-user',
	appointmentFeatureEnabled: true
} as UserDataInterface;
const matrixLogin = {
	homeserverUrl: 'https://matrix.example.test',
	userId: '@synthetic-user:matrix.example.test',
	accessToken: 'synthetic-token',
	deviceId: 'TEST_DEVICE'
};
const onAppReady = vi.fn();
const onLogout = vi.fn();

const shell = (userData: UserDataInterface | null) => (
	<MemoryRouter>
		<UserDataContext.Provider
			value={{
				userData,
				reloadUserData: mocks.getUserData,
				setUserData: vi.fn()
			}}
		>
			<AuthenticatedApp onAppReady={onAppReady} onLogout={onLogout} />
		</UserDataContext.Provider>
	</MemoryRouter>
);

describe('authenticated shell sign-out', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getAuthSubject.mockReturnValue('synthetic-user');
		mocks.getMatrixAccessToken.mockResolvedValue({ homeserverUrl: null });
		mocks.getUserData.mockResolvedValue(profile);
		mocks.getConsultingTypes.mockResolvedValue([]);
		const claims = btoa(
			JSON.stringify({
				sub: profile.userId,
				sid: 'synthetic-session',
				iss: 'https://identity.example.test'
			})
		);
		const token = `header.${claims}.signature`;
		setValueInCookie('keycloak', token);
		setValueInCookie('refreshToken', token);
		localStorage.setItem(REFRESH_TOKEN_VALID_UNTIL_KEY, '1');
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		removeAllCookies();
		removeTokenExpiryFromLocalStorage();
		localStorage.removeItem(APP_SESSION_ENDED_KEY);
	});

	it('keeps the current view while logout is pending and withdraws routing when the profile is cleared', async () => {
		let finishSignOut: () => void;
		mocks.logout.mockImplementationOnce(
			(_redirect, _path, onLocalSessionEnded) => {
				finishSignOut = onLocalSessionEnded;
			}
		);
		const user = userEvent.setup();
		const { rerender } = render(shell(profile));
		expect(await screen.findByText('Private profile: true')).toBeTruthy();

		await user.click(screen.getByRole('button', { name: 'Sign out' }));
		expect(mocks.logout).toHaveBeenCalledTimes(1);
		expect(mocks.setMatrix).not.toHaveBeenCalled();
		expect(screen.getByText('Private profile: true')).toBeTruthy();

		act(() => finishSignOut());
		expect(mocks.setMatrix).toHaveBeenCalledExactlyOnceWith(null);
		rerender(shell(null));
		expect(screen.queryByText('Private profile: true')).toBeNull();
		expect(screen.getByText('Loading session')).toBeTruthy();
	});

	it.each(['logout', 'auth subject change', 'unmount'])(
		'releases the unpublished Matrix client on %s while crypto is pending',
		async (reason) => {
			const crypto = Promise.withResolvers<void>();
			const client = {
				initRustCrypto: vi.fn(() => crypto.promise),
				stopClient: vi.fn(),
				removeAllListeners: vi.fn(),
				startClient: vi.fn()
			};
			if (reason === 'logout') {
				// The fallback shell offers sign-out while the chat retry runs.
				mocks.getMatrixAccessToken.mockRejectedValueOnce(
					new MatrixBootstrapThrottledError(0)
				);
			}
			mocks.getMatrixAccessToken.mockResolvedValueOnce(matrixLogin);
			mocks.createMatrixClient.mockReturnValueOnce(client);
			const { unmount } = render(shell(profile));

			try {
				await waitFor(() =>
					expect(client.initRustCrypto).toHaveBeenCalledTimes(1)
				);
				act(() => {
					if (reason === 'logout') {
						screen
							.getByRole('button', { name: 'Sign out' })
							.click();
						return;
					}
					if (reason === 'unmount') {
						unmount();
						return;
					}
					mocks.getAuthSubject.mockReturnValue('replacement-user');
					window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
				});
				// Sign-out first checks for an unsaved recovery key (#1096).
				await waitFor(() =>
					expect(client.stopClient).toHaveBeenCalledTimes(1)
				);
				expect(client.removeAllListeners).toHaveBeenCalledTimes(1);
			} finally {
				await act(async () => crypto.resolve());
			}

			expect(client.stopClient).toHaveBeenCalledTimes(2);
			expect(client.startClient).not.toHaveBeenCalled();
			expect(mocks.setMatrix).not.toHaveBeenCalled();
		}
	);

	it.each([
		['says so when chat cannot start', new Error('CATCH_ALL'), 1],
		[
			'stays quiet for an account without chat',
			new NoChatForAccountError('CATCH_ALL'),
			0
		]
	])('%s (#2868)', async (_name, failure, messages) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mocks.getMatrixAccessToken.mockRejectedValueOnce(failure);
		render(shell(profile));
		await screen.findByText('Private profile: true');

		const shown = appSnackbarStack.getSnapshot();
		expect(shown).toHaveLength(messages);
		if (messages) {
			render(<>{shown[0].render({ dismiss: vi.fn() })}</>);
			expect(screen.getByRole('alert').textContent).toContain(
				'chat.startFailed.title'
			);
			expect(
				screen.getByRole('button', { name: 'chat.startFailed.retry' })
			).toBeTruthy();
		}
		appSnackbarStack.clear();
	});

	it('keeps the published Matrix client available for normal logout', async () => {
		const client = {
			initRustCrypto: vi.fn().mockResolvedValue(undefined),
			startClient: vi.fn().mockResolvedValue(undefined),
			stopClient: vi.fn(),
			removeAllListeners: vi.fn(),
			removeListener: vi.fn(),
			on: vi.fn(),
			off: vi.fn()
		};
		mocks.getMatrixAccessToken.mockResolvedValueOnce(matrixLogin);
		mocks.createMatrixClient.mockReturnValueOnce(client);
		render(shell(profile));

		try {
			fireEvent.click(
				await screen.findByRole('button', { name: 'Sign out' })
			);
			expect(mocks.setMatrix).toHaveBeenCalledTimes(1);
			await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1));
			expect(client.stopClient).not.toHaveBeenCalled();
		} finally {
			const service: MatrixClientService | undefined =
				mocks.setMatrix.mock.calls[0]?.[0];
			service?.stopAndCleanup();
		}
	});

	it('keeps the password-change confirmation through sign-out and takes its button to sign-in', async () => {
		const location = {
			pathname: securityPath,
			search: '',
			href: securityPath,
			replace: vi.fn()
		};
		vi.stubGlobal('location', location);
		mocks.getUserData.mockResolvedValueOnce(profile);
		let finishSignOut: () => void;
		mocks.logout.mockImplementationOnce(
			(_redirect, _path, onLocalSessionEnded) => {
				finishSignOut = () => {
					removeAllCookies();
					onLocalSessionEnded();
				};
			}
		);
		const user = userEvent.setup();
		const confirmation =
			'profile.functions.password.reset.overlay.headline';
		// #2558: the profile shows the password as a row; "Ändern" opens the form.
		const oldPasswordLabel =
			'profile.functions.password.reset.old.dialogLabel';
		let updateSnapshot: (data: UserDataInterface) => void;
		const CaptureSnapshotSetter = () => {
			updateSnapshot = React.useContext(UserDataContext).setUserData;
			return null;
		};
		render(
			<MemoryRouter initialEntries={[securityPath]}>
				<ModalProvider>
					<div id="overlay" />
					<UserDataProvider>
						<CaptureSnapshotSetter />
						<AuthenticatedApp
							onAppReady={onAppReady}
							onLogout={onLogout}
						/>
					</UserDataProvider>
				</ModalProvider>
			</MemoryRouter>
		);

		const newPassword = 'Synthetic!Password42';
		await user.click(
			within(await screen.findByTestId('password-row')).getByRole(
				'button',
				{ name: 'profile.data.edit.button.changeField' }
			)
		);
		fireEvent.change(screen.getByLabelText(oldPasswordLabel), {
			target: { value: 'old-synthetic' }
		});
		fireEvent.change(
			screen.getByLabelText('profile.functions.password.reset.new.label'),
			{
				target: { value: newPassword }
			}
		);
		fireEvent.change(
			screen.getByLabelText(
				'profile.functions.password.reset.confirm.dialogLabel'
			),
			{
				target: { value: newPassword }
			}
		);
		await user.click(
			screen.getByRole('button', {
				name: 'profile.functions.password.reset.submitAndContinue'
			})
		);
		await waitFor(() =>
			expect(mocks.logout).toHaveBeenCalledExactlyOnceWith(
				false,
				'/login',
				expect.any(Function)
			)
		);
		expect(mocks.updatePassword).toHaveBeenCalledExactlyOnceWith(
			'old-synthetic',
			newPassword
		);
		expect(await screen.findByText(confirmation)).toBeTruthy();
		expect(screen.getByText('Private profile: true')).toBeTruthy();

		// The pending logout has finished its pre-logout work and now clears
		// auth. The real UserDataProvider withdraws its protected snapshot.
		act(() => finishSignOut());
		expect(screen.queryByText('Private profile: true')).toBeNull();
		expect(screen.queryByLabelText(oldPasswordLabel)).toBeNull();
		expect(screen.getByText(confirmation)).toBeTruthy();
		expect(mocks.setMatrix).toHaveBeenCalledExactlyOnceWith(null);
		act(() => window.dispatchEvent(new Event('pageshow')));
		expect(location.replace).not.toHaveBeenCalled();
		expect(mocks.peerTeardown).not.toHaveBeenCalled();
		act(() => updateSnapshot(profile));
		expect(screen.queryByText('Private profile: true')).toBeNull();
		await user.click(
			screen.getByRole('button', {
				name: 'profile.functions.password.reset.overlay.button.label'
			})
		);
		expect(location.href).toBe('/login');
	});

	it('withdraws the old view before the peer tab navigates to sign-in', async () => {
		const replace = vi.fn(() => {
			expect(screen.queryByText('Private profile: true')).toBeNull();
		});
		vi.stubGlobal('location', {
			pathname: '/profile/allgemeines',
			search: '',
			replace
		});
		render(shell(profile));
		expect(await screen.findByText('Private profile: true')).toBeTruthy();

		const scope = getAppSessionScope();
		act(() => {
			removeTokenExpiryFromLocalStorage();
			window.dispatchEvent(
				new StorageEvent('storage', {
					key: REFRESH_TOKEN_VALID_UNTIL_KEY,
					storageArea: localStorage
				})
			);
		});
		expect(screen.getByText('Private profile: true')).toBeTruthy();

		// The peer's cookie view can still lag when the explicit signal arrives.
		act(() => {
			publishAppSessionEnd(scope);
			window.dispatchEvent(
				new StorageEvent('storage', {
					key: APP_SESSION_ENDED_KEY,
					newValue: scope?.identity,
					storageArea: localStorage
				})
			);
		});

		expect(replace).toHaveBeenCalledExactlyOnceWith('/login');
		expect(mocks.peerTeardown).toHaveBeenCalledTimes(1);
		expect(onLogout).toHaveBeenCalledTimes(1);
		expect(mocks.logout).not.toHaveBeenCalled();
		expect(mocks.localTeardown).not.toHaveBeenCalled();
	});

	describe('a start-up request fails', () => {
		const nextTry = () => act(() => vi.advanceTimersByTimeAsync(2_000));

		it.each([
			[
				'the profile',
				mocks.getUserData,
				new TypeError('Failed to fetch')
			],
			[
				'the topics',
				mocks.getConsultingTypes,
				new TypeError('Failed to fetch')
			],
			['the profile', mocks.getUserData, new Error('TIMEOUT')],
			[
				'the profile',
				mocks.getUserData,
				new Response(null, { status: 502 })
			]
		])(
			'keeps the login and tries again when %s gets no usable answer (%#)',
			async (_name, request, failure) => {
				vi.useFakeTimers();
				request.mockRejectedValueOnce(failure);
				render(shell(profile));
				await act(() => vi.advanceTimersByTimeAsync(0));
				expect(screen.getByText('Loading session')).toBeTruthy();
				expect(mocks.localTeardown).not.toHaveBeenCalled();

				await nextTry();
				expect(screen.getByText('Private profile: true')).toBeTruthy();
				expect(mocks.localTeardown).not.toHaveBeenCalled();
				expect(mocks.redirectToErrorPage).not.toHaveBeenCalled();
			}
		);

		it('opens the error page after five server errors and still keeps the login', async () => {
			vi.useFakeTimers();
			mocks.getUserData.mockImplementation(() =>
				Promise.reject(new Response(null, { status: 503 }))
			);
			render(shell(profile));
			await act(() => vi.advanceTimersByTimeAsync(0));
			for (let i = 0; i < 3; i++) await nextTry();
			expect(mocks.redirectToErrorPage).not.toHaveBeenCalled();

			await nextTry();
			expect(mocks.redirectToErrorPage).toHaveBeenCalledExactlyOnceWith(
				500
			);
			await nextTry();
			expect(mocks.getUserData).toHaveBeenCalledTimes(5);
			expect(mocks.localTeardown).not.toHaveBeenCalled();
		});

		it.each([401, 403, 404])(
			'ends the session at once when the server answers %i',
			async (status) => {
				vi.useFakeTimers();
				mocks.getUserData.mockRejectedValueOnce(
					new Response(null, { status })
				);
				render(shell(profile));
				await nextTry();
				expect(mocks.redirectToErrorPage).toHaveBeenCalledWith(status);
				expect(mocks.localTeardown).toHaveBeenCalledTimes(1);
				expect(mocks.getUserData).toHaveBeenCalledTimes(1);
			}
		);
	});
});
