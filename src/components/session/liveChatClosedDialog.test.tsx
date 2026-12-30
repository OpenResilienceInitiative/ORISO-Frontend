// @vitest-environment oriso-jsdom
/**
 * #1270 — the legacy "Live-Chat ist zurzeit leider geschlossen" dialog in
 * `SessionItemComponent`.
 *
 * It used to open on a single zero poll (the details endpoint reports its own
 * failed availability lookup as zero, so one zero proves nothing) and it closed
 * on a click beside it or Esc, which let the asker walk past a state that
 * says nobody can answer. These tests pin: two consecutive zeros open it, a
 * backdrop click or Esc does not close it, only its buttons do, and a counsellor
 * coming online closes it by itself.
 */
import React from 'react';
import {
	render,
	screen,
	act,
	cleanup,
	fireEvent
} from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { apiGetAnonymousEnquiryDetails } from '../../api/apiGetAnonymousEnquiryDetails';
import { SessionItemComponent } from './SessionItemComponent';
import { LiveChatConversionPage } from '../liveChatConversion/LiveChatConversionPage';
import {
	ActiveSessionContext,
	NotificationsContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from './sessionHelpers';

const SESSION_ID = 4711;
const ROOM_ID = '!live-chat:matrix.example.org';
const conversionFlow = vi.hoisted(() => ({
	enabled: false,
	state: 'PROMOTION_PENDING',
	submit: vi.fn(),
	client: { getUserId: () => '@anon_7:matrix.example.org' }
}));
vi.mock('../liveChatConversion/liveChatConversionApi', () => ({
	getConversionStatus: async () => ({
		userId: 'asker-1',
		username: 'anon_7',
		state: conversionFlow.state,
		intentId: 'original-intent',
		finishedOrigin: true
	}),
	convertLiveChatAccount: (...args: unknown[]) =>
		conversionFlow.submit(...args)
}));
vi.mock('../liveChatConversion/prepareGuestRecovery', () => ({
	prepareGuestRecovery: async () => 'synthetic-key'
}));
vi.mock('../sessionCookie/getMatrixAccessToken', () => ({
	getCurrentAuthSubject: () => 'asker-1'
}));
vi.mock('../profile/EncryptionSettings/RecoveryKeySaveStep', () => ({
	RecoveryKeySaveStep: ({ onConfirm }: { onConfirm: () => void }) => (
		<button onClick={onConfirm}>Confirm saved key</button>
	)
}));
vi.mock('../profile/NewRequestDialog/NewRequestDialog', () => ({
	NewRequestDialog: () => null
}));

// FE#2251: the conversion page now prefills the request dialog from the
// asker's sessions and the app config. This test covers the closed-chat
// dialog, not the prefill, so the hook is stubbed instead of widening the
// hand-rolled globalState mock below.
vi.mock('../furtherCounselling/useFurtherCounsellingPrefill', () => ({
	useFurtherCounsellingPrefill: () => ({
		prefilledPostcode: undefined,
		knownAgencyIds: []
	})
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (_key: string, fallback?: unknown) =>
			typeof fallback === 'string' ? fallback : _key
	})
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');
	return {
		AUTHORITIES: {
			ASKER_DEFAULT: 'AUTHORIZATION_USER_DEFAULT',
			CONSULTANT_DEFAULT: 'AUTHORIZATION_CONSULTANT_DEFAULT'
		},
		hasUserAuthority: (authority: string, userData: any) =>
			Boolean(userData?.grantedAuthorities?.includes(authority)),
		getContact: () => ({ username: 'Beraterin' }),
		useTenant: () => ({}),
		// Added when the side room's call controls landed: `SessionItemComponent`
		// asks the consulting type whether calls are allowed at all. This test
		// and that import came from two different branches and only met in the
		// merge, which is why it was green on either side alone.
		useConsultingType: () => null,
		NOTIFICATION_TYPE_INFO: 'INFO',
		NotificationsContext: ReactModule.createContext({
			addEventNotification: () => {}
		}),
		UserDataContext: ReactModule.createContext(null),
		SessionTypeContext: ReactModule.createContext(null),
		ActiveSessionContext: ReactModule.createContext(null),
		LocaleContext: ReactModule.createContext({ locale: 'de' })
	};
});

vi.mock('../../hooks/useMatrixRoomVersion', () => ({
	useMatrixRoomVersion: () => 0
}));
vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({
		matrixClientService: conversionFlow.enabled
			? {
					getClient: () => conversionFlow.client,
					getReadyClient: async () => conversionFlow.client,
					getStaleDeviceRecoveryVersion: () => 0,
					getAuthenticatedSubject: () => 'asker-1',
					holdTokenRefreshDuring: (f: () => Promise<unknown>) => f()
				}
			: undefined
	})
}));

vi.mock('../../globalState/provider/LegalLinksProvider', async () => {
	const ReactModule = await import('react');
	return { LegalLinksContext: ReactModule.createContext([]) };
});

/* Children that would drag in TipTap, MUI dialogs, Tone.js or the Matrix SDK.
   The companion host is the subject of the assertions, so it gets a testid. */
vi.mock('../pseudonym/breathingCompanion/BreathingCompanionHost', () => ({
	BreathingCompanionHost: () => <div data-testid="breathing-companion" />
}));

vi.mock('../pseudonym/WaitingQueueActionBar', () => ({
	WaitingQueueActionBar: ({ onOpenCalmCompanion }: any) => (
		<button type="button" onClick={onOpenCalmCompanion}>
			open-companion
		</button>
	)
}));

vi.mock('../pseudonym/PseudonymCard', () => ({
	PseudonymCard: () => <div data-testid="pseudonym-card" />
}));
vi.mock('../pseudonym/PrivacyMessageCard', () => ({
	PrivacyMessageCard: () => <div data-testid="privacy-card" />
}));
vi.mock('../pseudonym/PseudonymActionBar', () => ({
	PseudonymActionBar: () => <div data-testid="pseudonym-action-bar" />
}));
vi.mock('../pseudonym/AnonymousConsentGate', () => ({
	AnonymousConsentGate: () => <div data-testid="consent-gate" />
}));
vi.mock('../pseudonym/LeaveQueueDialog', () => ({
	LeaveQueueDialog: () => null
}));
vi.mock('../pseudonym/ConsultantAcceptedActionBar', () => ({
	ConsultantAcceptedActionBar: () => (
		<div data-testid="consultant-accepted-bar" />
	)
}));
vi.mock('../sessionHeader/SessionHeaderComponent', () => ({
	SessionHeaderComponent: () => <div data-testid="session-header" />
}));
vi.mock('./EncryptionBanner', () => ({
	EncryptionBanner: () => null
}));
vi.mock('./ThreadListPanel', () => ({ ThreadListPanel: () => null }));
vi.mock('./AcceptAssign', () => ({ AcceptAssign: () => null }));
vi.mock('../message/MessageItemComponent', () => ({
	MessageItemComponent: () => null
}));
vi.mock('../dragAndDropArea/DragAndDropArea', () => ({
	DragAndDropArea: ({ children }: any) => <div>{children}</div>
}));
vi.mock('../messageSubmitInterface/messageSubmitInterfaceComponent', () => ({
	MessageSubmitInterfaceComponent: () => null
}));
vi.mock('../messageSubmitInterface/MessageSubmitErrorBoundary', () => ({
	MessageSubmitErrorBoundary: ({ children }: any) => <>{children}</>
}));
vi.mock('../messageSubmitInterface/messageSubmitInterfaceSkeleton', () => ({
	MessageSubmitInterfaceSkeleton: () => null
}));

vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({
		key: null,
		keyID: null,
		encrypted: false,
		subscriptionKeyLost: false,
		ready: true
	})
}));
vi.mock('../../hooks/useMatrixDecryptionFailures', () => ({
	useMatrixDecryptionFailures: () => new Set()
}));

vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		sendReaction: vi.fn(() => Promise.resolve()),
		removeReaction: vi.fn(() => Promise.resolve()),
		markRoomAsRead: vi.fn(() => Promise.resolve())
	}
}));

vi.mock('../../api/apiGetSessionSupervisors', () => ({
	apiGetSessionSupervisors: vi.fn(() => Promise.resolve([]))
}));
vi.mock('../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn()
}));
vi.mock('../../api/apiPatchNotificationActiveView', () => ({
	apiPatchNotificationActiveView: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiMatrixSyncRegister', () => ({
	apiRegisterMatrixRoomForSync: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiPutSessionData', () => ({
	apiPutSessionData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiGetUserData', () => ({
	apiGetUserData: vi.fn(() => Promise.resolve({}))
}));
vi.mock('../../api/apiPostError', () => ({
	apiPostError: vi.fn(() => Promise.resolve()),
	TError: {}
}));

const askerUserData = {
	userId: 'asker-1',
	userName: 'anon_7',
	grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'],
	userRoles: ['USER'],
	dataPrivacyConfirmation: '2026-09-06T10:00:00Z'
} as any;

const buildActiveSession = (status: number) =>
	({
		rid: ROOM_ID,
		isGroup: false,
		isSession: true,
		user: { username: 'anon_7' },
		consultant: { id: 'consultant-1', username: 'Beraterin' },
		item: {
			id: SESSION_ID,
			matrixRoomId: ROOM_ID,
			conversationType: 'LIVE_CHAT',
			status,
			active: true,
			askerMatrixUserId: '@anon_7:matrix.example.org'
		}
	}) as any;

const RouteProbe = () => (
	<output data-testid="route">{useLocation().pathname}</output>
);

const ConversionRoute = () => {
	const path = useLocation().pathname;
	return conversionFlow.enabled && path === '/live-chat/convert' ? (
		<LiveChatConversionPage />
	) : null;
};

/* As in the app: /live-chat/convert is its own route, the conversation
   view is gone there. */
const SessionRoute = () =>
	useLocation().pathname === '/live-chat/convert' ? null : (
		<SessionItemComponent
			typingUsers={[]}
			bannedUsers={[]}
			messages={[]}
			hasUserInitiatedStopOrLeaveRequest={{
				current: false
			}}
		/>
	);

const renderSession = (status: number) =>
	render(
		<MemoryRouter>
			<RouteProbe />
			<NotificationsContext.Provider
				value={{ addEventNotification: vi.fn() } as any}
			>
				<UserDataContext.Provider
					value={
						{ userData: askerUserData, setUserData: vi.fn() } as any
					}
				>
					<ConversionRoute />
					<SessionTypeContext.Provider
						value={{ type: SESSION_LIST_TYPES.MY_SESSION } as any}
					>
						<ActiveSessionContext.Provider
							value={
								{
									activeSession: buildActiveSession(status),
									reloadActiveSession: vi.fn()
								} as any
							}
						>
							<SessionRoute />
						</ActiveSessionContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</NotificationsContext.Provider>
		</MemoryRouter>
	);

const poll = (numAvailableConsultants: number) =>
	({
		peopleAhead: 1,
		numAvailableConsultants,
		status: 'ENQUIRY'
	}) as never;
const tick = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
const dialog = () => screen.queryByRole('dialog');
/* Every poll stays unanswered until the test resolves it. */
const deferredPolls = () => {
	const pending: Array<(value: never) => void> = [];
	vi.mocked(apiGetAnonymousEnquiryDetails).mockImplementation(
		() =>
			new Promise((resolve) => {
				pending.push(resolve as (value: never) => void);
			})
	);
	return pending;
};
const NO_AVAILABILITY = 'anonymousChat.noAvailability';

describe('SessionItemComponent — the "live chat is closed" dialog (#1270)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		conversionFlow.enabled = false;
		conversionFlow.state = 'PROMOTION_PENDING';
		localStorage.setItem('matrix_session_subject', 'asker-1');
		sessionStorage.clear();
		sessionStorage.setItem(`anonymous-inquiry-consent-${SESSION_ID}`, '1');
		sessionStorage.setItem(`anonymous-pseudonym-${SESSION_ID}`, '1');
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		vi.useRealTimers();
	});

	/* The endpoint reports its own failed availability lookup as zero. */
	/* FE#2798: the server answers NOT_ELIGIBLE where keeping the account is
	   switched off. */
	it('leaves the guest only signing out where keeping is not offered', async () => {
		conversionFlow.state = 'NOT_ELIGIBLE';
		renderSession(3);
		await tick(0);
		expect(
			screen.getByRole('button', { name: 'liveChat.ended.logout' })
		).toBeTruthy();
		expect(
			screen.queryByRole('button', { name: 'liveChat.ended.continue' })
		).toBeNull();
	});

	it('retries the same pending intent from the signed-in finished conversation', async () => {
		conversionFlow.enabled = true;
		conversionFlow.submit.mockResolvedValue('anon_7');
		renderSession(3);
		await tick(0);
		fireEvent.click(
			screen.getByRole('button', { name: 'liveChat.ended.continue' })
		);
		await tick(0);
		fireEvent.click(
			screen.getByRole('button', { name: 'Prepare recovery key' })
		);
		await tick(0);
		fireEvent.click(
			screen.getByRole('button', { name: 'Confirm saved key' })
		);
		fireEvent.change(screen.getByLabelText('Password'), {
			target: { value: 'chosen-password-123' }
		});
		fireEvent.change(screen.getByLabelText('Repeat password'), {
			target: { value: 'chosen-password-123' }
		});
		fireEvent.click(
			screen.getByRole('button', { name: 'Create my account' })
		);
		await tick(0);
		expect(conversionFlow.submit).toHaveBeenCalledWith(
			'asker-1',
			'original-intent',
			'chosen-password-123'
		);
	});

	it('does not open on a single zero poll', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails)
			.mockResolvedValueOnce(poll(0))
			.mockResolvedValue(poll(1));
		renderSession(1);
		await tick(0);
		expect(dialog()).toBeNull();

		await tick(4000);
		expect(dialog()).toBeNull();
	});

	it('opens once nobody is live twice in a row', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(0));
		renderSession(1);
		await tick(0);
		expect(dialog()).toBeNull();

		await tick(4000);
		expect(dialog()).not.toBeNull();
		expect(
			screen.getByText(`${NO_AVAILABILITY}.title`, { exact: false })
		).toBeTruthy();
		/* It cannot be waved away any more, so a screen reader must at least
		   hear what it is. */
		expect(
			screen.getByRole('dialog', { name: `${NO_AVAILABILITY}.title` })
		).toBeTruthy();
	});

	it('does not let a failed poll between two zeros stand in for the second look', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails)
			.mockResolvedValueOnce(poll(0))
			.mockRejectedValueOnce(new Error('timeout'))
			.mockResolvedValue(poll(0));
		renderSession(1);
		await tick(0);
		await tick(4000);
		expect(dialog()).toBeNull();

		await tick(4000);
		expect(dialog()).not.toBeNull();
	});

	/* `fetchData` allows 30 s per request against a 4 s interval. If polls were
	   allowed to overlap, answers could land out of order, and the dialog cannot be
	   waved away any more: two zeros that were never consecutive must not open it.
	   A tick that finds the previous request still open is skipped. */
	it('does not start another poll while the previous one is unanswered', async () => {
		const pending = deferredPolls();
		renderSession(1);
		await tick(0);
		expect(pending).toHaveLength(1);

		await tick(12000);
		/* Three intervals went by with the first request still open. */
		expect(pending).toHaveLength(1);

		await act(async () => {
			pending[0](poll(0));
		});
		expect(dialog()).toBeNull();
		await tick(4000);
		expect(pending).toHaveLength(2);
	});

	/* A request that hangs must not hold the next sample for fetchData's 30 s:
	   after 15 s it is aborted and the next tick asks again. */
	it('aborts a poll that hangs for 15 s and asks again on the next tick', async () => {
		const pending = deferredPolls();
		renderSession(1);
		await tick(0);
		await tick(12000);
		expect(pending).toHaveLength(1);

		await tick(3000);
		const signal = vi.mocked(apiGetAnonymousEnquiryDetails).mock
			.calls[0][1] as AbortSignal | undefined;
		expect(signal?.aborted).toBe(true);

		await tick(1000);
		expect(pending).toHaveLength(2);
	});

	it('ignores the late answer of a poll it gave up on, and shows no error', async () => {
		const pending = deferredPolls();
		renderSession(1);
		await tick(0);
		await tick(16000);
		expect(pending).toHaveLength(2);

		/* The newer request says somebody is live, the abandoned one then
		   answers zero. Counted, that zero plus the next one would be two in a
		   row although the newest state was "somebody". */
		await act(async () => {
			pending[1](poll(1));
		});
		await act(async () => {
			pending[0](poll(0));
		});
		await tick(4000);
		expect(pending).toHaveLength(3);
		await act(async () => {
			pending[2](poll(0));
		});
		expect(dialog()).toBeNull();
		expect(screen.queryByText(/error/i)).toBeNull();
	});

	it('does not open on zeros that were not consecutive, however the answers arrive', async () => {
		const pending = deferredPolls();
		renderSession(1);
		await tick(0);
		await tick(8000);

		/* The worst case: the oldest and the newest request say nobody, the one
		   in between says somebody. Whatever requests exist, answer them in that
		   order. */
		const last = pending.length - 1;
		await act(async () => {
			pending[0](poll(0));
		});
		if (last > 0) {
			await act(async () => {
				pending[last](poll(0));
			});
		}
		for (let i = 1; i < last; i += 1) {
			await act(async () => {
				pending[i](poll(1));
			});
		}
		expect(dialog()).toBeNull();
	});

	it('stays open on a click beside it and on Esc', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(0));
		renderSession(1);
		await tick(4000);
		expect(dialog()).not.toBeNull();

		const backdrop = document.querySelector('.MuiBackdrop-root');
		expect(backdrop).not.toBeNull();
		await act(async () => {
			fireEvent.click(backdrop as Element);
		});
		await act(async () => {
			fireEvent.keyDown(dialog() as Element, {
				key: 'Escape',
				code: 'Escape'
			});
		});
		await tick(1000);

		expect(dialog()).not.toBeNull();
	});

	it('still closes on its own explicit "come back later" button', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(0));
		renderSession(1);
		await tick(4000);
		expect(dialog()).not.toBeNull();

		await act(async () => {
			fireEvent.click(
				screen.getByRole('button', {
					name: `${NO_AVAILABILITY}.later`
				})
			);
		});
		await tick(1000);

		expect(dialog()).toBeNull();
	});

	/* Dismissing must not leave the asker in a queue that looks normal. */
	it('says that nobody is live, without blocking, after "come back later"', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(0));
		renderSession(1);
		await tick(4000);
		expect(screen.queryByText(`${NO_AVAILABILITY}.laterNotice`)).toBeNull();

		await act(async () => {
			fireEvent.click(
				screen.getByRole('button', {
					name: `${NO_AVAILABILITY}.later`
				})
			);
		});
		await tick(1000);

		expect(dialog()).toBeNull();
		const notice = screen.getByText(`${NO_AVAILABILITY}.laterNotice`);
		expect(notice.closest('[role="status"]')).not.toBeNull();
	});

	it('drops that notice when somebody is live again', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(0));
		renderSession(1);
		await tick(4000);
		await act(async () => {
			fireEvent.click(
				screen.getByRole('button', {
					name: `${NO_AVAILABILITY}.later`
				})
			);
		});
		expect(
			screen.queryByText(`${NO_AVAILABILITY}.laterNotice`)
		).not.toBeNull();

		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(1));
		await tick(4000);
		await tick(1000);

		expect(screen.queryByText(`${NO_AVAILABILITY}.laterNotice`)).toBeNull();
	});

	it('closes by itself when somebody is live again', async () => {
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(0));
		renderSession(1);
		await tick(4000);
		expect(dialog()).not.toBeNull();

		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue(poll(1));
		await tick(4000);
		await tick(1000);

		expect(dialog()).toBeNull();
	});
});
