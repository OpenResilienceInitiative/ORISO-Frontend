// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { redeemInviteLink } from '../../api/apiRedeemInviteLink';
import { apiPostRegistration } from '../../api/apiPostRegistration';
import { LocaleContext, TenantContext } from '../../globalState';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { autoLogin, redirectToApp } from '../registration/autoLogin';
import {
	applyRedeemSessionCredentials,
	assignInviteSessionDisplayName
} from './inviteLinkHelpers';
import { apiGetAnonymousEnquiryDetails } from '../../api/apiGetAnonymousEnquiryDetails';
import { apiGetInviteLinkContext } from '../../api/apiGetInviteLinkContext';
import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import { setTokenExpiryInLocalStorage } from '../sessionCookie/accessSessionLocalStorage';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { setActiveAvatarSets } from '../../utils/avatarSets';

vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiRedeemInviteLink', async () => {
	const actual = await vi.importActual<
		typeof import('../../api/apiRedeemInviteLink')
	>('../../api/apiRedeemInviteLink');
	return {
		...actual,
		redeemInviteLink: vi.fn()
	};
});

vi.mock('../../api/apiPostRegistration', () => ({
	apiPostRegistration: vi.fn(),
	// The retry goes through the deadline wrapper; the mocked login behind it
	// is what these tests watch.
	autoLoginWithDeadline: async (props: Parameters<typeof autoLogin>[0]) =>
		(await import('../registration/autoLogin')).autoLogin(props)
}));

vi.mock('../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn()
}));

vi.mock('../registration/autoLogin', () => ({
	redirectToApp: vi.fn(),
	autoLogin: vi.fn()
}));

/* The room owns the pre-session flow; here only what it is handed matters. */
const roomProps = vi.hoisted(() => ({ current: null as any }));
vi.mock('../anonymousChat/entryRoom/LiveChatEntryRoom', () => ({
	LiveChatEntryRoom: (props: any) => {
		roomProps.current = props;
		return (
			<div data-testid="live-chat-entry-room">
				room{' '}
				{props.sessionId ?? `invite ${props.invite?.topicId ?? '?'}`}
			</div>
		);
	}
}));
/* Without a context the page falls back to redeeming on arrival, which is
   what the older describes below exercise. */
vi.mock('../../api/apiFinishAnonymousConversation', () => ({
	apiFinishAnonymousConversation: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiGetInviteLinkContext', () => ({
	apiGetInviteLinkContext: vi.fn(() => Promise.reject(new Error('none')))
}));
vi.mock('./inviteLinkHelpers', () => ({
	applyRedeemSessionCredentials: vi.fn(),
	assignInviteSessionDisplayName: vi.fn()
}));

vi.mock('lottie-web', () => ({ default: {} }));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../stage/stage', () => ({
	Stage: () => null
}));

vi.mock('../stageLayout/StageLayout', () => ({
	StageLayout: ({ children }: { children: React.ReactNode }) => (
		<main>{children}</main>
	)
}));

vi.mock('../pseudonym/AnimalAvatar', () => ({
	AnimalAvatar: () => <div data-testid="animal-avatar" />
}));

/* One stable t, as i18next gives: InviteLink lists t in effect and callback
   deps, so a fresh function per render would re-run them in tests only. */
const i18nMock = vi.hoisted(() => {
	const catalogue: Record<string, string> = {
		'registration.account.username.label': 'User-ID',
		'registration.registering': 'Registrierung läuft...',
		'anonymousChat.pseudonym.changeName': 'Name ändern',
		'anonymousChat.pseudonym.continueWithSelection': 'Weiter mit Auswahl',
		'liveChat.entry.staff.headline': 'Sie sind als Beraterin angemeldet.',
		'inviteLink.error.title': 'This invite link can no longer be used',
		'inviteLink.resume.retry': 'Erneut versuchen',
		'registration.accountCreated.retry':
			'Ihr Zugang wurde angelegt, aber die Anmeldung hat nicht geklappt. Bitte versuchen Sie es noch einmal.'
	};
	return { t: (key: string) => catalogue[key] ?? key };
});

vi.mock('react-i18next', () => ({
	useTranslation: () => i18nMock
}));

const { InviteLink } = await import('./InviteLink');

const localeValue = {
	locale: 'de',
	initLocale: 'de',
	setLocale: vi.fn(),
	locales: ['de'],
	selectableLocales: ['de']
};

const tenantValue = {
	tenant: { id: 1 },
	setTenant: vi.fn()
};

const Stage = () => <div data-testid="stage" />;

const renderInvite = () =>
	render(
		<GlobalComponentContext.Provider value={{ Stage }}>
			<TenantContext.Provider value={tenantValue as any}>
				<LocaleContext.Provider value={localeValue}>
					<MemoryRouter initialEntries={['/invite/token-123']}>
						<Routes>
							<Route
								path="/invite/:token"
								element={<InviteLink />}
							/>
						</Routes>
					</MemoryRouter>
				</LocaleContext.Provider>
			</TenantContext.Provider>
		</GlobalComponentContext.Provider>
	);

describe('InviteLink legacy identity', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(redeemInviteLink).mockResolvedValue({
			tenantId: 1,
			agencyId: 7,
			consultingTypeId: 3,
			topicId: 11
		});
		vi.mocked(apiPostRegistration).mockResolvedValue(undefined);
	});

	it('shows a re-rollable User-ID and does not register until continue', async () => {
		renderInvite();

		const usernameField = await screen.findByLabelText('User-ID');
		const username = (usernameField as HTMLInputElement).value;

		expect(username).not.toMatch(/^Anonymous-/);
		expect(username).toMatch(/^[a-z0-9_]+_\d{4}$/);
		expect(usernameField).toHaveProperty('readOnly', true);
		expect(apiPostRegistration).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole('button', { name: 'Name ändern' }));

		await waitFor(() => {
			expect((usernameField as HTMLInputElement).value).not.toMatch(
				/^Anonymous-/
			);
		});

		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);

		await waitFor(() =>
			expect(apiPostRegistration).toHaveBeenCalledWith(
				expect.stringContaining('/service/users/askers/new'),
				expect.objectContaining({
					username: expect.not.stringMatching(/^Anonymous-/),
					agencyId: '7',
					postcode: '00000',
					anonymousStyle: true,
					consultingType: '3',
					mainTopicId: '11',
					preferredLanguage: 'de'
				}),
				false,
				tenantValue.tenant,
				expect.any(Function)
			)
		);
		expect(redirectToApp).toHaveBeenCalled();
	});

	it('only logs in again when the account was created and the login failed', async () => {
		/* The User-ID and password on this screen were generated here. Once
		   the account exists, "this invite link can no longer be used" is not
		   true, and registering again would make a second account — the same
		   button has to try the login again, with the same credentials
		   (#1533). */
		vi.mocked(apiPostRegistration).mockImplementationOnce(
			(_url, _data, _multi, _tenant, onAccountCreated) => {
				onAccountCreated?.();
				return Promise.reject(new Error('auto-login failed'));
			}
		);
		renderInvite();

		const usernameField = await screen.findByLabelText('User-ID');
		const username = (usernameField as HTMLInputElement).value;
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);

		expect(
			await screen.findByText(
				'Ihr Zugang wurde angelegt, aber die Anmeldung hat nicht geklappt. Bitte versuchen Sie es noch einmal.'
			)
		).toBeTruthy();
		expect(
			screen.queryByText('This invite link can no longer be used')
		).toBeNull();
		expect(
			screen.queryByRole('button', { name: 'Name ändern' }),
			'the account exists under this User-ID — it can no longer be re-rolled'
		).toBeNull();
		expect(redirectToApp).not.toHaveBeenCalled();

		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);

		await waitFor(() => expect(redirectToApp).toHaveBeenCalled());
		expect(apiPostRegistration).toHaveBeenCalledTimes(1);
		expect(autoLogin).toHaveBeenCalledWith(
			expect.objectContaining({
				username,
				tenantData: tenantValue.tenant
			})
		);
	});

	it('opens the entry room on this page for a topic-based redeem, no redirect', async () => {
		vi.mocked(redeemInviteLink).mockResolvedValue({
			sessionId: 42,
			userName: 'anon_1',
			accessToken: 'access-token',
			refreshToken: 'refresh-token',
			expiresIn: 300,
			refreshExpiresIn: 600
		});

		// A promise that never settles: the courtesy name is stored in the
		// background, and the room has to appear without waiting for it.
		vi.mocked(assignInviteSessionDisplayName).mockReturnValue(
			new Promise<string | null>(() => undefined)
		);

		renderInvite();

		await waitFor(() =>
			expect(applyRedeemSessionCredentials).toHaveBeenCalled()
		);
		await waitFor(() =>
			expect(assignInviteSessionDisplayName).toHaveBeenCalled()
		);
		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room').textContent).toBe(
				'room 42'
			)
		);
		expect(apiPostRegistration).not.toHaveBeenCalled();
		expect(screen.queryByLabelText('User-ID')).toBeNull();
	});

	it('stores the picture of the admin-chosen set for a redeemed guest (ORISO-Admin#1527)', async () => {
		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		try {
			vi.mocked(redeemInviteLink).mockResolvedValue({
				sessionId: 42,
				userName: 'anon_1',
				accessToken: 'access-token',
				refreshToken: 'refresh-token',
				expiresIn: 300,
				refreshExpiresIn: 600
			});
			vi.mocked(assignInviteSessionDisplayName).mockResolvedValue(null);

			renderInvite();

			await waitFor(() =>
				expect(apiPatchUserData).toHaveBeenCalledWith({
					avatarId: expect.stringMatching(/^person-\d+$/)
				})
			);
		} finally {
			setActiveAvatarSets(undefined);
		}
	});
});

/* The guest's own sign-in from the first visit (a refresh token only, so a
   counsellor check on the access token is not involved). */
const holdGuestSignIn = () => {
	document.cookie = 'refreshToken=guest-refresh; path=/';
};
const dropGuestSignIn = () => {
	document.cookie =
		'refreshToken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
};
afterEach(dropGuestSignIn);

describe('InviteLink queue entries', () => {
	beforeEach(() => {
		/* The suite has no global auto-cleanup, so the rooms rendered by the
		   previous describe would still be in the document. */
		cleanup();
		vi.clearAllMocks();
		localStorage.clear();
		vi.mocked(assignInviteSessionDisplayName).mockResolvedValue(null);
		vi.mocked(redeemInviteLink).mockResolvedValue({
			sessionId: 42,
			userName: 'anon_1',
			accessToken: 'access-token',
			refreshToken: 'refresh-token',
			expiresIn: 300,
			refreshExpiresIn: 600
		});
	});

	it('walks the guest back into the session they already have, instead of taking a second place in the queue', async () => {
		/* What a reload looks like: the browser still holds the session the
		   first visit opened, and the server still has it waiting. */
		holdGuestSignIn();
		localStorage.setItem('oriso.invite.session.token-123', '42');
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
			numAvailableConsultants: 1,
			status: 'NEW'
		});

		renderInvite();

		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room').textContent).toBe(
				'room 42'
			)
		);
		expect(redeemInviteLink).not.toHaveBeenCalled();
	});

	it('retries only the session lookup after a transient failure', async () => {
		holdGuestSignIn();
		localStorage.setItem('oriso.invite.session.token-123', '41');
		vi.mocked(apiGetAnonymousEnquiryDetails)
			.mockRejectedValueOnce(new Error('TIMEOUT'))
			.mockResolvedValue({ numAvailableConsultants: 1, status: 'NEW' });
		renderInvite();
		fireEvent.click(
			await screen.findByRole('button', { name: 'Erneut versuchen' })
		);
		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room').textContent).toBe(
				'room 41'
			)
		);
		expect(redeemInviteLink).not.toHaveBeenCalled();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
	});

	it('redeems a fresh session once the remembered one is over', async () => {
		holdGuestSignIn();
		localStorage.setItem('oriso.invite.session.token-123', '41');
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
			numAvailableConsultants: 0,
			status: 'DONE'
		});

		renderInvite();

		await waitFor(() => expect(redeemInviteLink).toHaveBeenCalled());
		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room').textContent).toBe(
				'room 42'
			)
		);
	});

	it('remembers the session a fresh redeem opened, so the next visit can reuse it', async () => {
		renderInvite();

		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room').textContent).toBe(
				'room 42'
			)
		);
		expect(localStorage.getItem('oriso.invite.session.token-123')).toBe(
			'42'
		);
	});
});

describe('InviteLink asks who is live before anything is created', () => {
	beforeEach(() => {
		cleanup();
		vi.clearAllMocks();
		localStorage.clear();
		roomProps.current = null;
		vi.mocked(apiGetInviteLinkContext).mockResolvedValue({
			tenantId: 1,
			agencyId: null,
			consultingTypeId: 1,
			topicId: 3,
			chatType: 'LIVE_CHAT'
		});
		vi.mocked(redeemInviteLink).mockResolvedValue({
			sessionId: 42,
			userName: 'anon_1',
			accessToken: 'access-token',
			refreshToken: 'refresh-token',
			expiresIn: 300,
			refreshExpiresIn: 600
		});
	});

	it("opens the room on the link's topic without redeeming it", async () => {
		renderInvite();

		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room').textContent).toBe(
				'room invite 3'
			)
		);
		expect(roomProps.current.invite.consultingTypeId).toBe(1);
		expect(roomProps.current.invite.tenantId).toBe(1);
		expect(redeemInviteLink).not.toHaveBeenCalled();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
		expect(
			localStorage.getItem('oriso.invite.session.token-123')
		).toBeNull();
	});

	it('hands the room a redeem that sets the tokens and remembers the session', async () => {
		renderInvite();
		await waitFor(() => expect(roomProps.current?.invite?.topicId).toBe(3));

		await expect(
			roomProps.current.invite.redeem('katze_sam_4821')
		).resolves.toBe(42);

		/* The rolled User-ID travels with the redeem and becomes the login. */
		expect(redeemInviteLink).toHaveBeenCalledWith(
			'token-123',
			'katze_sam_4821'
		);
		expect(applyRedeemSessionCredentials).toHaveBeenCalled();
		expect(localStorage.getItem('oriso.invite.session.token-123')).toBe(
			'42'
		);
		/* The guest names themselves before the redeem now; no courtesy name. */
		expect(assignInviteSessionDisplayName).not.toHaveBeenCalled();
	});

	it('withdraws a guest when their sign-in cannot be confirmed after redeem', async () => {
		renderInvite();
		await waitFor(() => expect(roomProps.current?.invite?.topicId).toBe(3));
		vi.mocked(applyRedeemSessionCredentials).mockRejectedValueOnce(
			new Error('unavailable')
		);
		await expect(
			roomProps.current.invite.redeem('katze_sam_4821')
		).rejects.toThrow();
		expect(apiFinishAnonymousConversation).toHaveBeenCalledWith(
			42,
			expect.any(String)
		);
		expect(
			localStorage.getItem('oriso.invite.session.token-123')
		).toBeNull();
		expect(redeemInviteLink).toHaveBeenCalledTimes(1);
	});

	it('keeps the room open when the rolled User-ID was taken meanwhile', async () => {
		renderInvite();
		await waitFor(() => expect(roomProps.current?.invite?.topicId).toBe(3));
		const taken = new Response('', { status: 409 });
		vi.mocked(redeemInviteLink).mockRejectedValueOnce(taken);

		await expect(
			roomProps.current.invite.redeem('katze_sam_4821')
		).rejects.toBe(taken);

		/* Not the unusable-invite page: the link is fine, the room rolls again. */
		expect(screen.getByTestId('live-chat-entry-room')).toBeTruthy();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
	});

	/* ORISO-Helm#99: the link still works, so never the "no longer usable" page. */
	it('offers another try when the bot check could not be passed', async () => {
		renderInvite();
		await waitFor(() => expect(roomProps.current?.invite?.topicId).toBe(3));
		vi.mocked(redeemInviteLink).mockRejectedValueOnce(
			new Response('', {
				status: 400,
				headers: { 'X-Reason': 'BOT_CHECK_FAILED' }
			})
		);

		await act(async () => {
			await roomProps.current.invite
				.redeem('katze_sam_4821')
				.catch(() => undefined);
		});

		expect(screen.getByText('inviteLink.resume.title')).toBeTruthy();
		fireEvent.click(
			screen.getByRole('button', { name: 'Erneut versuchen' })
		);
		expect(await screen.findByTestId('live-chat-entry-room')).toBeTruthy();
	});

	it('shows a neutral loader while checking the invitation', async () => {
		vi.mocked(apiGetInviteLinkContext).mockReturnValue(
			new Promise(() => undefined)
		);
		renderInvite();

		await screen.findByRole('status');
		expect(screen.queryByTestId('live-chat-entry-room')).toBeNull();
		expect(screen.queryByText('Registrierung läuft...')).toBeNull();
	});
});

describe('InviteLink never takes over a counsellor who is signed in', () => {
	const jwt = (roles: string[]) =>
		[
			btoa(JSON.stringify({ alg: 'none' })),
			btoa(JSON.stringify({ realm_access: { roles } })),
			'sig'
		].join('.');
	const signIn = (roles: string[]) => {
		document.cookie = `keycloak=${jwt(roles)}; path=/`;
	};

	beforeEach(() => {
		cleanup();
		vi.clearAllMocks();
		localStorage.clear();
		vi.mocked(apiGetInviteLinkContext).mockResolvedValue({
			tenantId: 1,
			agencyId: null,
			consultingTypeId: 1,
			topicId: 20,
			chatType: 'LIVE_CHAT'
		});
	});
	afterEach(() => {
		document.cookie =
			'keycloak=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
	});

	/* Redeeming writes the guest's tokens where the counsellor's are. Her next
	   heartbeat then goes out as the guest and is refused, and she drops out of
	   the live count without anything on her screen saying so (Dev, 2026-09-21). */
	it('does not redeem, and says why, when this browser holds a counsellor session', async () => {
		signIn(['consultant', 'user']);
		setTokenExpiryInLocalStorage('auth.refresh_token_valid_until', 600);
		renderInvite();

		await screen.findByText(/als Beraterin angemeldet/);
		expect(redeemInviteLink).not.toHaveBeenCalled();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
		expect(screen.queryByTestId('live-chat-entry-room')).toBeNull();
	});

	/* A counsellor who signed out long ago may still have the cookie: the
	   invite route runs outside the app that would tear it down. An expired
	   session signs nobody out, so it must not block anyone either. */
	it('does not block on a counsellor session that has expired', async () => {
		signIn(['consultant', 'user']);
		setTokenExpiryInLocalStorage('auth.access_token_valid_until', -60);
		setTokenExpiryInLocalStorage('auth.refresh_token_valid_until', -60);
		renderInvite();

		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room')).toBeTruthy()
		);
		expect(screen.queryByText(/als Beraterin angemeldet/)).toBeNull();
	});

	/* Cookies and token expiry are shared across tabs: a counsellor who signs
	   in elsewhere while this tab sits on the closed or name view must still
	   not be overwritten when the guest presses "Zum Warteraum". */
	it('checks again right before redeeming, and never overwrites a counsellor who signed in meanwhile', async () => {
		renderInvite();
		await waitFor(() =>
			expect(roomProps.current?.invite?.topicId).toBe(20)
		);

		signIn(['consultant', 'user']);
		setTokenExpiryInLocalStorage('auth.refresh_token_valid_until', 600);
		await expect(roomProps.current.invite.redeem()).rejects.toThrow();

		expect(redeemInviteLink).not.toHaveBeenCalled();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
		await screen.findByText(/als Beraterin angemeldet/);
	});

	/* The fallback (no usable context) redeems on arrival. A counsellor may
	   sign in in another tab while the context lookup is still pending — up to
	   its timeout — so the fallback must check again too. */
	it('checks again before the on-arrival fallback redeems', async () => {
		let failContext: (reason: Error) => void = () => undefined;
		vi.mocked(apiGetInviteLinkContext).mockReturnValue(
			new Promise((_resolve, reject) => {
				failContext = reject;
			})
		);
		renderInvite();
		await waitFor(() => expect(apiGetInviteLinkContext).toHaveBeenCalled());

		signIn(['consultant', 'user']);
		setTokenExpiryInLocalStorage('auth.refresh_token_valid_until', 600);
		failContext(new Error('timeout'));

		await screen.findByText(/als Beraterin angemeldet/);
		expect(redeemInviteLink).not.toHaveBeenCalled();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
	});

	/* The redeem POST itself takes time: a counsellor signing in during it
	   must not get the guest's tokens written over hers when it returns. */
	it('does not apply the guest tokens when a counsellor signed in while the redeem was pending', async () => {
		let finishRedeem: (value: unknown) => void = () => undefined;
		vi.mocked(redeemInviteLink).mockReturnValue(
			new Promise((resolve) => {
				finishRedeem = resolve;
			}) as never
		);
		renderInvite();
		await waitFor(() =>
			expect(roomProps.current?.invite?.topicId).toBe(20)
		);

		const pending = roomProps.current.invite.redeem();
		signIn(['consultant', 'user']);
		setTokenExpiryInLocalStorage('auth.refresh_token_valid_until', 600);
		finishRedeem({
			sessionId: 42,
			userName: 'anon_1',
			accessToken: 'guest-access',
			refreshToken: 'guest-refresh',
			expiresIn: 300,
			refreshExpiresIn: 600
		});

		await expect(pending).rejects.toThrow();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
		/* The POST already created the guest and its queue entry: finish it
		   with the guest's own token, so no phantom waits in the queue. */
		expect(apiFinishAnonymousConversation).toHaveBeenCalledWith(
			42,
			'guest-access'
		);
		await screen.findByText(/als Beraterin angemeldet/);
	});

	it('does not apply the guest tokens on the fallback path either, when a counsellor signed in during the POST', async () => {
		vi.mocked(apiGetInviteLinkContext).mockRejectedValue(new Error('none'));
		let finishRedeem: (value: unknown) => void = () => undefined;
		vi.mocked(redeemInviteLink).mockReturnValue(
			new Promise((resolve) => {
				finishRedeem = resolve;
			}) as never
		);
		renderInvite();
		await waitFor(() => expect(redeemInviteLink).toHaveBeenCalled());

		signIn(['consultant', 'user']);
		setTokenExpiryInLocalStorage('auth.refresh_token_valid_until', 600);
		finishRedeem({
			sessionId: 42,
			userName: 'anon_1',
			accessToken: 'guest-access',
			refreshToken: 'guest-refresh',
			expiresIn: 300,
			refreshExpiresIn: 600
		});

		await screen.findByText(/als Beraterin angemeldet/);
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
		expect(apiFinishAnonymousConversation).toHaveBeenCalledWith(
			42,
			'guest-access'
		);
	});

	/* The remembered-session lookup can take a moment too; a counsellor who
	   signed in meanwhile must see the lock, not a guest room running under
	   her credentials. */
	it('checks again after walking back into a remembered session', async () => {
		holdGuestSignIn();
		localStorage.setItem('oriso.invite.session.token-123', '41');
		let answer: (value: unknown) => void = () => undefined;
		vi.mocked(apiGetAnonymousEnquiryDetails).mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}) as never
		);
		renderInvite();
		await waitFor(() =>
			expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalled()
		);

		signIn(['consultant', 'user']);
		setTokenExpiryInLocalStorage('auth.refresh_token_valid_until', 600);
		answer({ numAvailableConsultants: 1, status: 'NEW' });

		await screen.findByText(/als Beraterin angemeldet/);
		expect(screen.queryByTestId('live-chat-entry-room')).toBeNull();
	});

	/* Leaving the page while the context lookup is pending must not let the
	   fallback create a guest and a queue entry behind the person's back. */
	it('does not redeem after the page was left while the context was loading', async () => {
		let failContext: (reason: Error) => void = () => undefined;
		vi.mocked(apiGetInviteLinkContext).mockReturnValue(
			new Promise((_resolve, reject) => {
				failContext = reject;
			})
		);
		const { unmount } = renderInvite();
		await waitFor(() => expect(apiGetInviteLinkContext).toHaveBeenCalled());

		unmount();
		failContext(new Error('timeout'));
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(redeemInviteLink).not.toHaveBeenCalled();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
	});

	it('withdraws the guest instead of installing it when the page was left during the redeem', async () => {
		vi.mocked(apiGetInviteLinkContext).mockRejectedValue(new Error('none'));
		let finishRedeem: (value: unknown) => void = () => undefined;
		vi.mocked(redeemInviteLink).mockReturnValue(
			new Promise((resolve) => {
				finishRedeem = resolve;
			}) as never
		);
		const { unmount } = renderInvite();
		await waitFor(() => expect(redeemInviteLink).toHaveBeenCalled());

		unmount();
		finishRedeem({
			sessionId: 42,
			userName: 'anon_1',
			accessToken: 'guest-access',
			refreshToken: 'guest-refresh',
			expiresIn: 300,
			refreshExpiresIn: 600
		});
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
		expect(apiFinishAnonymousConversation).toHaveBeenCalledWith(
			42,
			'guest-access'
		);
	});

	it('withdraws the guest when the page was left after "Zum Warteraum", during the redeem', async () => {
		let finishRedeem: (value: unknown) => void = () => undefined;
		vi.mocked(redeemInviteLink).mockReturnValue(
			new Promise((resolve) => {
				finishRedeem = resolve;
			}) as never
		);
		const { unmount } = renderInvite();
		await waitFor(() =>
			expect(roomProps.current?.invite?.topicId).toBe(20)
		);

		const pending = roomProps.current.invite.redeem();
		unmount();
		finishRedeem({
			sessionId: 42,
			userName: 'anon_1',
			accessToken: 'guest-access',
			refreshToken: 'guest-refresh',
			expiresIn: 300,
			refreshExpiresIn: 600
		});

		await expect(pending).rejects.toThrow();
		expect(applyRedeemSessionCredentials).not.toHaveBeenCalled();
		expect(apiFinishAnonymousConversation).toHaveBeenCalledWith(
			42,
			'guest-access'
		);
	});

	/* A link consumed or withdrawn while the guest picked a name can never
	   succeed on retry: it is an unusable invite, not a name that failed to
	   save — the same error page the on-arrival flow showed. */
	it('shows an unusable invite, not a name error, when the redeem itself fails', async () => {
		vi.mocked(redeemInviteLink).mockRejectedValue(
			new Error('Redeem failed (HTTP 410)')
		);
		renderInvite();
		await waitFor(() =>
			expect(roomProps.current?.invite?.topicId).toBe(20)
		);

		await expect(roomProps.current.invite.redeem()).rejects.toThrow();

		await screen.findByText('This invite link can no longer be used');
		expect(screen.queryByTestId('live-chat-entry-room')).toBeNull();
	});

	it('lets a guest who already holds a guest session through as before', async () => {
		signIn(['user']);
		renderInvite();

		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room')).toBeTruthy()
		);
		expect(screen.queryByText(/als Beraterin angemeldet/)).toBeNull();
	});
});

/* ADR-041 (ORISO-Frontend#2346): only the Frontend rolls guest names. When
   the context lookup fails, the on-arrival redeem still carries a User-ID
   from the shared generator, and the courtesy name is that same roll. */
describe('InviteLink on-arrival redeem without a context', () => {
	/* toRegistrationUsername: `animal_name_1234`, at most 30 characters. */
	const GENERATOR_HANDLE = /^[a-z0-9]+(?:_[a-z0-9]+)*_[1-9]\d{3}$/;

	const sessionFor = (username?: string) => ({
		sessionId: 42,
		userName: username ?? 'missing',
		accessToken: 'access-token',
		refreshToken: 'refresh-token',
		expiresIn: 300,
		refreshExpiresIn: 600
	});

	beforeEach(() => {
		cleanup();
		vi.clearAllMocks();
		localStorage.clear();
		vi.mocked(apiGetInviteLinkContext).mockRejectedValue(
			new Error('context unavailable')
		);
		vi.mocked(assignInviteSessionDisplayName).mockResolvedValue(null);
		vi.mocked(redeemInviteLink).mockImplementation(
			async (_token: string, userId?: string) => sessionFor(userId)
		);
	});

	it('sends a User-ID rolled by the shared generator with the redeem', async () => {
		renderInvite();

		await waitFor(() => expect(redeemInviteLink).toHaveBeenCalled());
		const [token, userId] = vi.mocked(redeemInviteLink).mock.calls[0];
		expect(token).toBe('token-123');
		expect(userId).toMatch(GENERATOR_HANDLE);
		expect(userId!.length).toBeLessThanOrEqual(30);
		expect(userId).not.toMatch(/^anon/i);
	});

	/* #2988 (Frank, 11 Dec 2026): one identity. The session alias is the
	   redeemed User-ID itself — the exact login string — not a three-word
	   display spelling of the same roll. */
	it('names the guest with the redeemed User-ID itself, never a second name', async () => {
		renderInvite();

		await waitFor(() =>
			expect(assignInviteSessionDisplayName).toHaveBeenCalled()
		);
		const userId = vi.mocked(redeemInviteLink).mock.calls[0][1]!;
		const [, alias] = vi.mocked(assignInviteSessionDisplayName).mock
			.calls[0];
		expect(userId).toMatch(GENERATOR_HANDLE);
		expect(alias).toBe(userId);
		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room')).toBeTruthy()
		);
		expect(document.body.textContent).not.toMatch(/anon_|Anonymous/);
	});

	it('rolls again when the name was taken meanwhile (409)', async () => {
		vi.mocked(redeemInviteLink)
			.mockRejectedValueOnce(new Response('', { status: 409 }))
			.mockImplementationOnce(async (_token: string, userId?: string) =>
				sessionFor(userId)
			);

		renderInvite();

		await waitFor(() =>
			expect(screen.getByTestId('live-chat-entry-room').textContent).toBe(
				'room 42'
			)
		);
		expect(redeemInviteLink).toHaveBeenCalledTimes(2);
		const [first, second] = vi
			.mocked(redeemInviteLink)
			.mock.calls.map(([, userId]) => userId);
		expect(first).toMatch(GENERATOR_HANDLE);
		expect(second).toMatch(GENERATOR_HANDLE);
		expect(second).not.toBe(first);
	});
});
