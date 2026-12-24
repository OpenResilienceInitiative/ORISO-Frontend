// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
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
	apiGetInviteLinkContext,
	type InviteLinkContext
} from '../../api/apiGetInviteLinkContext';
import { directLinkRegistration } from '../directLinkEntry/directLinkRegistration';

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
/* Real consulting types are served by another service; calls are allowed
   unless a test says otherwise. */
vi.mock('../../api/apiGetConsultingType', () => ({
	apiGetConsultingType: vi.fn(() =>
		Promise.resolve({ id: 3, isVideoCallAllowed: true })
	)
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
		'registration.account.password.label': 'Passwort',
		'registration.registering': 'Registrierung läuft...',
		'anonymousChat.pseudonym.changeName': 'Name ändern',
		'anonymousChat.pseudonym.continueWithSelection': 'Weiter mit Auswahl',
		'liveChat.entry.staff.headline': 'Sie sind als Beraterin angemeldet.',
		'inviteLink.error.title': 'This invite link can no longer be used',
		'directLink.entry.inactive': 'Dieser Link ist nicht mehr aktiv.',
		'directLink.entry.callsDisabled': 'Anrufe sind nicht möglich.',
		'inviteLink.paused': 'Dieser Link ist aktuell pausiert.',
		'inviteLink.appointmentCancelled': 'Dieser Termin wurde abgesagt.',
		'directLink.entry.haveAccount': 'Sie haben schon ein Konto? Anmelden',
		'inviteLink.resume.retry': 'Erneut versuchen',
		'registration.zipcode.label': 'Ihre Postleitzahl',
		'guestAccountMode.entry.withAccount': 'Konto anlegen',
		'guestAccountMode.entry.withoutAccount': 'Ohne Konto beitreten',
		'registration.accountCreated.retry':
			'Ihr Zugang wurde angelegt, aber die Anmeldung hat nicht geklappt. Bitte versuchen Sie es noch einmal.'
	};
	return { t: (key: string) => catalogue[key] ?? key };
});

vi.mock('react-i18next', () => ({
	useTranslation: () => i18nMock
}));

vi.mock('../../api/apiDirectLinks', async () => {
	const actual = await vi.importActual<
		typeof import('../../api/apiDirectLinks')
	>('../../api/apiDirectLinks');
	return { ...actual, apiStartDirectLinkConversation: vi.fn() };
});
vi.mock('../auth/auth', async () => {
	const actual =
		await vi.importActual<typeof import('../auth/auth')>('../auth/auth');
	return { ...actual, hasActiveAuthSession: vi.fn(() => false) };
});
vi.mock('../directLinkEntry/DirectLinkCallEntry', () => ({
	DirectLinkCallEntry: (props: any) => (
		<div
			data-testid="direct-link-call-entry"
			data-signed-in={String(Boolean(props.signedIn))}
		>
			{props.modality}
		</div>
	)
}));
/* #2356: the join view has its own tests; here only which links get it. */
vi.mock('./staffJoin/StaffCallJoin', async () => {
	const actual = await vi.importActual<
		typeof import('./staffJoin/StaffCallJoin')
	>('./staffJoin/StaffCallJoin');
	return {
		...actual,
		StaffCallJoin: (props: any) => (
			<div data-testid="staff-call-join" data-token={props.token}>
				{props.medium}
			</div>
		)
	};
});
vi.mock('../app/Loading', () => ({
	Loading: () => <div data-testid="loading" />
}));

const { InviteLink } = await import('./InviteLink');
const { apiStartDirectLinkConversation } = await import(
	'../../api/apiDirectLinks'
);
const { hasActiveAuthSession } = await import('../auth/auth');
const { apiGetConsultingType } = await import('../../api/apiGetConsultingType');
const { readPendingKnock } = await import(
	'../directLinkEntry/directLinkEntryFlow'
);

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

const typePostcode = (value: string) =>
	fireEvent.change(screen.getByLabelText('Ihre Postleitzahl'), {
		target: { value }
	});

const directContext = (chatType: string) => ({
	tenantId: 1,
	agencyId: 7,
	consultingTypeId: 3,
	topicId: 11,
	chatType,
	temporaryAccount: chatType !== 'CHAT',
	admission: chatType === 'CHAT' ? 'DIRECT' : 'KNOCK'
});

describe('InviteLink with a counsellor direct link (#1795)', () => {
	afterEach(cleanup);
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(apiGetInviteLinkContext)
			.mockReset()
			.mockRejectedValue(new Error('none'));
		vi.mocked(apiStartDirectLinkConversation).mockReset();
		sessionStorage.clear();
		vi.mocked(hasActiveAuthSession).mockReturnValue(false);
		vi.mocked(apiPostRegistration).mockResolvedValue(undefined);
		/* clearAllMocks keeps queued one-time results of an unused mock. */
		vi.mocked(apiStartDirectLinkConversation).mockReset();
		vi.mocked(apiGetInviteLinkContext)
			.mockReset()
			.mockImplementation(() => Promise.reject(new Error('none')));
		vi.mocked(apiGetConsultingType)
			.mockReset()
			.mockResolvedValue({ id: 3, isVideoCallAllowed: true } as any);
	});

	afterEach(cleanup);

	it('takes a signed-in person straight into their own chat', async () => {
		vi.mocked(hasActiveAuthSession).mockReturnValue(true);
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 42,
			medium: 'CHAT',
			admission: 'DIRECT',
			created: true
		});
		renderInvite();

		await waitFor(() =>
			expect(redirectToApp).toHaveBeenCalledWith(undefined, {
				sessionId: 42
			})
		);
		expect(apiStartDirectLinkConversation).toHaveBeenCalledWith(
			'token-123'
		);
		expect(redeemInviteLink).not.toHaveBeenCalled();
		expect(apiPostRegistration).not.toHaveBeenCalled();
	});

	it('hands a signed-in caller’s knock to the app', async () => {
		vi.mocked(hasActiveAuthSession).mockReturnValue(true);
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('AUDIO') as any
		);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 42,
			matrixRoomId: '!r:oriso',
			medium: 'AUDIO',
			admission: 'KNOCK',
			created: true,
			knockId: 5,
			knockStatus: 'PENDING'
		});
		renderInvite();

		await waitFor(() => expect(redirectToApp).toHaveBeenCalled());
		expect(readPendingKnock()).toMatchObject({
			knockId: 5,
			sessionId: 42,
			medium: 'AUDIO'
		});
		expect(screen.queryByTestId('direct-link-call-entry')).toBeNull();
	});

	it('opens the call entry for a call guest without an account', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('VIDEO') as any
		);
		renderInvite();

		expect(
			(await screen.findByTestId('direct-link-call-entry')).textContent
		).toBe('video');
		expect(apiStartDirectLinkConversation).not.toHaveBeenCalled();
		expect(redeemInviteLink).not.toHaveBeenCalled();
	});

	it('takes a signed-in CALL-link guest to the device and consent entry', async () => {
		vi.mocked(hasActiveAuthSession).mockReturnValue(true);
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
			...directContext('VIDEO'),
			linkKind: 'CALL'
		} as InviteLinkContext);
		renderInvite();

		const entry = await screen.findByTestId('direct-link-call-entry');
		expect(entry.getAttribute('data-signed-in')).toBe('true');
		expect(entry.textContent).toBe('video');
		expect(apiStartDirectLinkConversation).not.toHaveBeenCalled();
		expect(redeemInviteLink).not.toHaveBeenCalled();
	});

	it('lets a chat guest create an account, then opens the conversation', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 43,
			medium: 'CHAT',
			admission: 'DIRECT',
			created: true
		});
		renderInvite();

		await screen.findByLabelText('User-ID');
		typePostcode('10115');
		const login = screen.getByRole('link', {
			name: 'Sie haben schon ein Konto? Anmelden'
		});
		expect(login.getAttribute('href')).toBe(
			'/login?returnTo=%2Finvite%2Ftoken-123'
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);

		await waitFor(() =>
			expect(redirectToApp).toHaveBeenCalledWith(undefined, {
				sessionId: 43
			})
		);
		expect(apiPostRegistration).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({
				agencyId: '7',
				consultingType: '3',
				mainTopicId: '11',
				// ORISO-UserService#1486: the link and its temporary flag go along.
				directLinkToken: 'token-123',
				temporary: false,
				postcode: '10115'
			}),
			false,
			tenantValue.tenant,
			expect.any(Function)
		);
		expect(redeemInviteLink).not.toHaveBeenCalled();
	});

	it('asks a registered chat guest for the postcode and waits for it (#1795)', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		renderInvite();
		await screen.findByLabelText('User-ID');
		const next = screen.getByRole('button', {
			name: 'Weiter mit Auswahl'
		}) as HTMLButtonElement;
		typePostcode('1011');
		fireEvent.click(next);
		await waitFor(() =>
			expect(
				screen
					.getByLabelText('Ihre Postleitzahl')
					.getAttribute('aria-invalid')
			).toBe('true')
		);
		expect(apiPostRegistration).not.toHaveBeenCalled();
	});

	it('does not ask a temporary chat guest, who keeps the placeholder (#1795)', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
			...directContext('CHAT'),
			temporaryAccount: true
		} as any);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 46,
			medium: 'CHAT',
			admission: 'DIRECT',
			created: true
		});
		renderInvite();
		await screen.findByLabelText('User-ID');
		expect(screen.queryByLabelText('Ihre Postleitzahl')).toBeNull();
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);
		await waitFor(() => expect(apiPostRegistration).toHaveBeenCalled());
		expect(vi.mocked(apiPostRegistration).mock.calls[0][1]).toMatchObject({
			postcode: '00000',
			temporary: true
		});
	});

	it('hides the password of a temporary chat guest when the platform says so', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
			...directContext('CHAT'),
			temporaryAccount: true,
			hidePasswordField: true,
			messageRetention: 'GUEST_DECIDES'
		} as any);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 44,
			medium: 'CHAT',
			admission: 'DIRECT',
			created: true
		});
		renderInvite();

		await screen.findByLabelText('User-ID');
		expect(screen.queryByLabelText('Passwort')).toBeNull();
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);
		await waitFor(() =>
			expect(redirectToApp).toHaveBeenCalledWith(undefined, {
				sessionId: 44
			})
		);
		// The account still gets the generated password.
		const body = vi.mocked(apiPostRegistration).mock.calls[0][1] as any;
		expect(body).toMatchObject({
			directLinkToken: 'token-123',
			temporary: true
		});
		expect(body.password.length).toBeGreaterThan(8);
	});

	describe('guest account mode (UserService#1662)', () => {
		const startChat = () =>
			vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
				sessionId: 47,
				medium: 'CHAT',
				admission: 'DIRECT',
				created: true
			});

		it('lets the guest choose: no account by default, an account after the toggle', async () => {
			vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
				...directContext('CHAT'),
				guestAccountMode: 'GUEST_CHOOSES'
			} as any);
			startChat();
			renderInvite();
			await screen.findByLabelText('User-ID');
			expect(screen.queryByLabelText('Ihre Postleitzahl')).toBeNull();
			fireEvent.click(
				screen.getByRole('button', { name: 'Konto anlegen' })
			);
			expect(
				screen.getByRole('button', { name: 'Ohne Konto beitreten' })
			).toBeTruthy();
			typePostcode('10115');
			fireEvent.click(
				screen.getByRole('button', { name: 'Weiter mit Auswahl' })
			);
			await waitFor(() => expect(apiPostRegistration).toHaveBeenCalled());
			expect(
				vi.mocked(apiPostRegistration).mock.calls[0][1]
			).toMatchObject({ postcode: '10115', temporary: false });
		});

		it('registers a temporary account when the guest keeps the default', async () => {
			vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
				...directContext('CHAT'),
				guestAccountMode: 'GUEST_CHOOSES'
			} as any);
			startChat();
			renderInvite();
			await screen.findByLabelText('User-ID');
			fireEvent.click(
				screen.getByRole('button', { name: 'Weiter mit Auswahl' })
			);
			await waitFor(() => expect(apiPostRegistration).toHaveBeenCalled());
			expect(
				vi.mocked(apiPostRegistration).mock.calls[0][1]
			).toMatchObject({ postcode: '00000', temporary: true });
		});

		it.each(['TEMPORARY', 'PERMANENT'])(
			'offers no choice under %s',
			async (guestAccountMode) => {
				vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
					...directContext('CHAT'),
					temporaryAccount: guestAccountMode === 'TEMPORARY',
					guestAccountMode
				} as any);
				renderInvite();
				await screen.findByLabelText('User-ID');
				expect(
					screen.queryByRole('button', { name: 'Konto anlegen' })
				).toBeNull();
				expect(
					screen.queryByRole('button', {
						name: 'Ohne Konto beitreten'
					})
				).toBeNull();
			}
		);
	});

	it('sends a chat link the same registration as a call link', async () => {
		const context = { ...directContext('CHAT'), agencyId: null };
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			context as any
		);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 45,
			medium: 'CHAT',
			admission: 'DIRECT',
			created: true
		});
		renderInvite();
		await screen.findByLabelText('User-ID');
		typePostcode('10115');
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);
		await waitFor(() => expect(apiPostRegistration).toHaveBeenCalled());
		const body = vi.mocked(apiPostRegistration).mock.calls[0][1] as any;
		expect(body).toEqual(
			directLinkRegistration(
				context as any,
				body,
				body.preferredLanguage,
				'token-123'
			)
		);
	});

	it('shows the password field when the platform does not hide it', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		renderInvite();
		await screen.findByLabelText('User-ID');
		expect(screen.getByLabelText('Passwort')).toBeTruthy();
	});

	it.each([false, true])(
		'puts a paused direct link first (signed in: %s)',
		async (signedIn) => {
			vi.mocked(hasActiveAuthSession).mockReturnValue(signedIn);
			vi.mocked(apiGetInviteLinkContext).mockRejectedValueOnce(
				new Response('{"reason":"DIRECT_LINK_INACTIVE"}', {
					status: 410
				})
			);
			renderInvite();

			expect(
				await screen.findByText('Dieser Link ist aktuell pausiert.')
			).toBeTruthy();
			expect(redeemInviteLink).not.toHaveBeenCalled();
		}
	);
	it('says that the appointment was cancelled and creates no account (US#2035)', async () => {
		vi.mocked(apiGetInviteLinkContext).mockRejectedValueOnce(
			new Response('{"reason":"DIRECT_LINK_APPOINTMENT_CANCELLED"}', {
				status: 410
			})
		);
		renderInvite();

		expect(
			await screen.findByText('Dieser Termin wurde abgesagt.')
		).toBeTruthy();
		expect(redeemInviteLink).not.toHaveBeenCalled();
	});
	it.each([false, true])(
		'puts a paused live-chat link first (signed in: %s)',
		async (signedIn) => {
			vi.mocked(hasActiveAuthSession).mockReturnValue(signedIn);
			vi.mocked(apiGetInviteLinkContext).mockRejectedValueOnce(
				new Response('{"reason":"INVITE_LINK_PAUSED"}', { status: 410 })
			);
			const view = within(renderInvite().container);
			expect(view.getByTestId('loading')).toBeTruthy();
			expect(view.queryByTestId('live-chat-entry-room')).toBeNull();
			expect((await view.findByRole('alert')).textContent).toContain(
				'Dieser Link ist aktuell pausiert.'
			);
			expect(view.queryByLabelText('User-ID')).toBeNull();
			expect(view.queryByTestId('live-chat-entry-room')).toBeNull();
			expect(
				view.queryByText('This invite link can no longer be used')
			).toBeNull();
			expect(redeemInviteLink).not.toHaveBeenCalled();
		}
	);

	/* ORISO-UserService#1563: the link was switched off after the page loaded;
	   the registration answers 410 and the person must not read a generic error. */
	it('shows a link switched off during registration as paused (#2012)', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 46,
			medium: 'CHAT',
			admission: 'DIRECT',
			created: true
		});
		vi.mocked(apiPostRegistration).mockRejectedValueOnce(
			new Response('{"reason":"DIRECT_LINK_INACTIVE"}', { status: 410 })
		);
		renderInvite();

		await screen.findByLabelText('User-ID');
		typePostcode('10115');
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);

		expect(
			await screen.findByText('Dieser Link ist aktuell pausiert.')
		).toBeTruthy();
		expect(redirectToApp).not.toHaveBeenCalled();
		expect(apiStartDirectLinkConversation).not.toHaveBeenCalled();
	});

	it('keeps the generic text for another registration failure', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		vi.mocked(apiPostRegistration).mockRejectedValueOnce(
			new Response('', { status: 500 })
		);
		renderInvite();

		await screen.findByLabelText('User-ID');
		typePostcode('10115');
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);

		await screen.findByText('inviteLink.error.generic');
		expect(
			screen.queryByText('Dieser Link ist nicht mehr aktiv.')
		).toBeNull();
	});

	/* The server allows a call only where the consulting type says so
	   (`=== true`); the page mirrors that for a person without a session. */
	it('does not offer a call link of a form of counselling without calls (#2012)', async () => {
		vi.mocked(apiGetConsultingType).mockResolvedValueOnce({
			id: 3,
			isVideoCallAllowed: false
		} as any);
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('VIDEO') as any
		);
		renderInvite();

		expect(
			await screen.findByText('Anrufe sind nicht möglich.')
		).toBeTruthy();
		expect(screen.queryByTestId('direct-link-call-entry')).toBeNull();
		expect(apiStartDirectLinkConversation).not.toHaveBeenCalled();
	});

	/* Someone signs in in another tab while the page reads the form of
	   counselling: the call entry would register a guest over that session. */
	it('takes a person who signed in during the call read to their own conversation', async () => {
		vi.mocked(apiGetConsultingType).mockImplementationOnce(async () => {
			vi.mocked(hasActiveAuthSession).mockReturnValue(true);
			return { id: 3, isVideoCallAllowed: true } as any;
		});
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('VIDEO') as any
		);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 46,
			medium: 'VIDEO',
			admission: 'DIRECT',
			created: true
		} as any);
		renderInvite();

		await waitFor(() =>
			expect(apiStartDirectLinkConversation).toHaveBeenCalled()
		);
		expect(screen.queryByTestId('direct-link-call-entry')).toBeNull();
	});

	it('does not offer a call link when the flag is missing from a successful read', async () => {
		vi.mocked(apiGetConsultingType).mockResolvedValueOnce({
			id: 3
		} as any);
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('AUDIO') as any
		);
		renderInvite();

		expect(
			await screen.findByText('Anrufe sind nicht möglich.')
		).toBeTruthy();
	});

	it('still offers a chat link where calls are not allowed', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		renderInvite();

		await screen.findByLabelText('User-ID');
		expect(apiGetConsultingType).not.toHaveBeenCalled();
		expect(screen.queryByText('Anrufe sind nicht möglich.')).toBeNull();
	});

	it('lets the server decide when the form of counselling cannot be read', async () => {
		vi.mocked(apiGetConsultingType).mockResolvedValueOnce(null as any);
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('VIDEO') as any
		);
		renderInvite();

		expect(
			await screen.findByTestId('direct-link-call-entry')
		).toBeTruthy();
	});

	it('lets the server decide when the link names no form of counselling', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
			...directContext('VIDEO'),
			consultingTypeId: null
		} as any);
		renderInvite();

		expect(
			await screen.findByTestId('direct-link-call-entry')
		).toBeTruthy();
		expect(apiGetConsultingType).not.toHaveBeenCalled();
	});

	it('keeps the old flow for a signed-in asker, without reading the form of counselling', async () => {
		vi.mocked(hasActiveAuthSession).mockReturnValue(true);
		vi.mocked(apiGetConsultingType).mockResolvedValue({
			id: 3,
			isVideoCallAllowed: false
		} as any);
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('VIDEO') as any
		);
		vi.mocked(apiStartDirectLinkConversation).mockResolvedValueOnce({
			sessionId: 42,
			medium: 'VIDEO',
			admission: 'KNOCK',
			created: true,
			knockId: 5,
			knockStatus: 'PENDING'
		});
		renderInvite();

		await waitFor(() => expect(redirectToApp).toHaveBeenCalled());
		expect(apiGetConsultingType).not.toHaveBeenCalled();
		expect(apiStartDirectLinkConversation).toHaveBeenCalledWith(
			'token-123'
		);
	});

	it('keeps the old flow for a signed-in counsellor on a chat link, without reading the form of counselling', async () => {
		const jwt = [
			btoa(JSON.stringify({ alg: 'none' })),
			btoa(JSON.stringify({ realm_access: { roles: ['consultant'] } })),
			'sig'
		].join('.');
		document.cookie = `keycloak=${jwt}; path=/`;
		try {
			vi.mocked(hasActiveAuthSession).mockReturnValue(true);
			vi.mocked(apiGetConsultingType).mockResolvedValue({
				id: 3,
				isVideoCallAllowed: false
			} as any);
			vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
				directContext('CHAT') as any
			);
			renderInvite();

			expect(
				await screen.findByText('Sie sind als Beraterin angemeldet.')
			).toBeTruthy();
			expect(apiGetConsultingType).not.toHaveBeenCalled();
			expect(apiStartDirectLinkConversation).not.toHaveBeenCalled();
		} finally {
			document.cookie =
				'keycloak=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
		}
	});

	it.each(['VIDEO', 'AUDIO'])(
		'offers a signed-in counsellor to join the %s call of an appointment link (#2356)',
		async (medium) => {
			const jwt = [
				btoa(JSON.stringify({ alg: 'none' })),
				btoa(
					JSON.stringify({ realm_access: { roles: ['consultant'] } })
				),
				'sig'
			].join('.');
			document.cookie = `keycloak=${jwt}; path=/`;
			try {
				vi.mocked(hasActiveAuthSession).mockReturnValue(true);
				vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
					...directContext(medium),
					appointmentStartTime: '2026-11-25T14:00:00Z'
				} as any);
				renderInvite();

				const join = await screen.findByTestId('staff-call-join');
				expect(join.textContent).toBe(medium);
				expect(join.getAttribute('data-token')).toBe('token-123');
				expect(
					screen.queryByText('Sie sind als Beraterin angemeldet.')
				).toBeNull();
				expect(apiStartDirectLinkConversation).not.toHaveBeenCalled();
			} finally {
				document.cookie =
					'keycloak=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
			}
		}
	);

	/* Product owner, 1 Dec 2026: the join is offered without an appointment
	   too; before, the counsellor hit the "privates Fenster" notice. */
	it.each(['VIDEO', 'AUDIO'])(
		'offers a signed-in counsellor to join the %s call of a link without an appointment (#2356)',
		async (medium) => {
			const jwt = [
				btoa(JSON.stringify({ alg: 'none' })),
				btoa(
					JSON.stringify({ realm_access: { roles: ['consultant'] } })
				),
				'sig'
			].join('.');
			document.cookie = `keycloak=${jwt}; path=/`;
			try {
				vi.mocked(hasActiveAuthSession).mockReturnValue(true);
				vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
					directContext(medium) as any
				);
				renderInvite();

				const join = await screen.findByTestId('staff-call-join');
				expect(join.textContent).toBe(medium);
				expect(
					screen.queryByText('Sie sind als Beraterin angemeldet.')
				).toBeNull();
				expect(apiStartDirectLinkConversation).not.toHaveBeenCalled();
			} finally {
				document.cookie =
					'keycloak=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
			}
		}
	);

	it('keeps the notice for a counsellor on an appointment chat link (#2356)', async () => {
		const jwt = [
			btoa(JSON.stringify({ alg: 'none' })),
			btoa(JSON.stringify({ realm_access: { roles: ['consultant'] } })),
			'sig'
		].join('.');
		document.cookie = `keycloak=${jwt}; path=/`;
		try {
			vi.mocked(hasActiveAuthSession).mockReturnValue(true);
			vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce({
				...directContext('CHAT'),
				appointmentStartTime: '2026-11-25T14:00:00Z'
			} as any);
			renderInvite();

			expect(
				await screen.findByText('Sie sind als Beraterin angemeldet.')
			).toBeTruthy();
			expect(screen.queryByTestId('staff-call-join')).toBeNull();
		} finally {
			document.cookie =
				'keycloak=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
		}
	});

	/* The account exists and is signed in; only the conversation start is
	   refused. Sending the person back to the identity step would offer a
	   login retry that can never work. */
	it('shows a link switched off after the account was created as paused (#2012)', async () => {
		vi.mocked(apiGetInviteLinkContext).mockResolvedValueOnce(
			directContext('CHAT') as any
		);
		vi.mocked(apiPostRegistration).mockImplementation((async (
			...args: any[]
		) => {
			args[4]?.();
		}) as any);
		vi.mocked(apiStartDirectLinkConversation).mockRejectedValueOnce(
			new Response('{"reason":"DIRECT_LINK_INACTIVE"}', { status: 410 })
		);
		renderInvite();

		await screen.findByLabelText('User-ID');
		typePostcode('10115');
		fireEvent.click(
			screen.getByRole('button', { name: 'Weiter mit Auswahl' })
		);

		expect(
			await screen.findByText('Dieser Link ist aktuell pausiert.')
		).toBeTruthy();
		expect(screen.queryByLabelText('User-ID')).toBeNull();
		expect(redirectToApp).not.toHaveBeenCalled();
	});
});
