// @vitest-environment oriso-jsdom
import React from 'react';
import {
	render,
	screen,
	waitFor,
	act,
	cleanup,
	fireEvent,
	within
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi
} from 'vite-plus/test';
import {
	ActiveSessionContext,
	SessionTypeContext,
	UserDataContext,
	ConsultantListContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from './sessionHelpers';
import { SessionStream } from './SessionStream';
import { notifySessionSupervisorsChanged } from './sessionSupervisorsRefresh';
import { chatTransportService } from '../../services/chatTransportService';
import { NotificationsContext } from '../../globalState/provider/NotificationsProvider';
import { apiDecideCaseHandoverClientConsent } from '../../api';
import { markSelfLeave } from '../groupChat/selfLeaveGuard';
import { buildCallLifecycleContent } from '../../utils/callLifecycleMessage';

const ROOM_ID = '!session:matrix.example.org';
/** An event this device cannot read, from the given Megolm session. */
const unreadableEvent = (sessionId: string) => ({
	isDecryptionFailure: () => true,
	getWireContent: () => ({ session_id: sessionId })
});
const LIST_PATH = '/sessions/user/view';

const mocks = vi.hoisted(() => {
	const env = process.env as Record<string, string>;
	env.REACT_APP_API_URL = 'http://localhost:9001';
	env.REACT_APP_KEYCLOAK_REALM = 'oriso';

	return {
		navigate: vi.fn(),
		logout: vi.fn(),
		lifecycleListeners: [] as ((change: any) => void)[],
		timelineListeners: [] as ((
			event: any,
			room: any,
			toStart: boolean
		) => void)[],
		redactionListeners: [] as (() => void)[],
		receiptListeners: [] as (() => void)[],
		detachLifecycle: vi.fn(),
		getMatrixRoomMessages: vi.fn(() => []),
		getSessionSupervisors: vi.fn(() => Promise.resolve([])),
		readActiveSession: vi.fn(),
		getCaseHandoverStatus: vi.fn(() =>
			Promise.resolve({
				sessionId: 1,
				status: 'GRANTED',
				canViewContent: true,
				clientConsentRequired: false,
				auditOutcome: 'ACCESS_GRANTED'
			})
		),
		getCaseHandoverRequestStatus: vi.fn(),
		markNotificationAsRead: vi.fn(),
		refreshNotificationFeed: vi.fn(),
		resolveSession: vi.fn(() => ({
			isMatrixSession: true,
			matrixRoomId: ROOM_ID,
			sessionId: 1
		})),
		sessionItemProps: null as any,
		suspendedSessionId: null as number | null,
		suspendedRender: null as Promise<unknown> | null,
		suspendedRenders: 0,
		clientChangeListeners: [] as ((client: unknown) => void)[],
		matrixServicePublished: true,
		matrixClientService: {
			getClient: () => null,
			onClientChange: (listener: (client: unknown) => void) => {
				mocks.clientChangeListeners.push(listener);
				return () => {
					const index = mocks.clientChangeListeners.indexOf(listener);
					if (index >= 0)
						mocks.clientChangeListeners.splice(index, 1);
				};
			}
		} as any,
		requestHistoryKeys: vi.fn(() => Promise.resolve(true)),
		recoveryStatus: 'ok' as string
	};
});

vi.mock('react-i18next', () => {
	// One t per module, as react-i18next keeps it stable across renders:
	// a fresh t per render would re-run every effect that depends on it.
	const t = (key: string) => key;
	return { useTranslation: () => ({ t }) };
});

vi.mock('react-router-dom', async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import('../../globalState/context/MatrixClientContext')
		>();
	return {
		...actual,
		useNavigate: () => mocks.navigate
	};
});

vi.mock('../../api', () => ({
	apiGetAgencyConsultantList: vi.fn(() => Promise.resolve([])),
	apiGetSessionSupervisors: mocks.getSessionSupervisors,
	apiGetCaseHandoverStatus: mocks.getCaseHandoverStatus,
	apiGetCaseHandoverRequestStatus: mocks.getCaseHandoverRequestStatus,
	apiDecideCaseHandoverClientConsent: vi.fn(() =>
		Promise.resolve({
			sessionId: 1,
			requestId: 11,
			status: 'CLIENT_CONSENT_DECLINED',
			canViewContent: false,
			clientConsentRequired: true
		})
	),
	FETCH_ERRORS: {
		ABORT: 'ABORT',
		X_REASON: 'X-Reason',
		FORBIDDEN: 'FORBIDDEN',
		NO_MATCH: 'NO_MATCH'
	},
	X_REASON: { CASE_OWNER_CHANGED: 'CASE_OWNER_CHANGED' }
}));

vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		resolveSession: mocks.resolveSession,
		getMatrixRoom: vi.fn(() => null),
		getMatrixRoomMessages: mocks.getMatrixRoomMessages,
		sendTyping: vi.fn(() => Promise.resolve()),
		markRoomAsRead: vi.fn(() => Promise.resolve()),
		onMatrixTimeline: vi.fn(
			(
				_roomId: string,
				listener: (event: any, room: any, toStart: boolean) => void
			) => {
				if (!mocks.matrixServicePublished) return null;
				mocks.timelineListeners.push(listener);
				return () => {
					const index = mocks.timelineListeners.indexOf(listener);
					if (index >= 0) mocks.timelineListeners.splice(index, 1);
				};
			}
		),
		onMatrixRedaction: vi.fn((_roomId: string, listener: () => void) => {
			if (!mocks.matrixServicePublished) return null;
			mocks.redactionListeners.push(listener);
			return () => {
				const index = mocks.redactionListeners.indexOf(listener);
				if (index >= 0) mocks.redactionListeners.splice(index, 1);
			};
		}),
		onMatrixReadReceipt: vi.fn((_roomId: string, listener: () => void) => {
			mocks.receiptListeners.push(listener);
			return () => {
				const index = mocks.receiptListeners.indexOf(listener);
				if (index >= 0) mocks.receiptListeners.splice(index, 1);
			};
		}),
		onMatrixRoomLifecycle: vi.fn(
			(_roomId: string, listener: (change: any) => void) => {
				if (!mocks.matrixServicePublished) return null;
				mocks.lifecycleListeners.push(listener);
				return mocks.detachLifecycle;
			}
		)
	}
}));

vi.mock(
	'../../services/matrixRoomHistoryKeyTransfer',
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import('../../globalState/context/MatrixClientContext')
			>();
		return {
			...actual,
			matrixRoomHistoryKeyTransfer: {
				requestKeys: mocks.requestHistoryKeys,
				getPendingApprovals: () => []
			}
		};
	}
);

// The globalState barrel drags in the entire registration UI; provide just
// the contexts and helpers SessionStream consumes.
vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');
	const { UserDataContext } = await import(
		'../../globalState/context/UserDataContext'
	);
	return {
		AUTHORITIES: {
			ASKER_DEFAULT: 'AUTHORIZATION_USER_DEFAULT',
			CONSULTANT_DEFAULT: 'AUTHORIZATION_CONSULTANT_DEFAULT'
		},
		hasUserAuthority: (authority: string, userData: any) =>
			Boolean(userData?.grantedAuthorities?.includes(authority)),
		ConsultantListContext: ReactModule.createContext({
			consultantList: [],
			setConsultantList: () => {}
		}),
		SessionTypeContext: ReactModule.createContext(null),
		UserDataContext,
		ActiveSessionContext: ReactModule.createContext(null),
		useTopic: () => null
	};
});

vi.mock(
	'../../globalState/context/MatrixClientContext',
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import('../../globalState/context/MatrixClientContext')
		>()),
		useMatrixClient: () => ({
			matrixClientService: mocks.matrixServicePublished
				? mocks.matrixClientService
				: null
		})
	})
);

vi.mock('./SessionItemComponent', () => ({
	SessionItemComponent: (props: any) => {
		const supplement = props.mainTimelineSupplement;
		const supplementChildren = React.Children.toArray(
			supplement?.props?.children
		) as any[];
		const supplementSessionId =
			supplement?.props?.sessionId ??
			supplementChildren.find((child) => child?.props?.sessionId)?.props
				?.sessionId;
		if (supplementSessionId === mocks.suspendedSessionId) {
			mocks.suspendedRenders++;
			throw mocks.suspendedRender;
		}
		mocks.sessionItemProps = props;
		return (
			<div data-testid="session-item">{props.mainTimelineSupplement}</div>
		);
	}
}));

vi.mock('../../services/recoveryReminderState', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../services/recoveryReminderState')
	>()),
	useRecoveryRuntimeStatus: () => mocks.recoveryStatus
}));
vi.mock('../historyRequest/HistoryAskCard', () => ({
	HistoryAskCard: (props: { roomId: string; unreadable?: boolean }) => (
		<div
			data-testid="history-ask-card"
			data-room={props.roomId}
			data-unreadable={String(props.unreadable)}
		/>
	)
}));
vi.mock('./CaseHandoverGate', () => ({
	CaseHandoverGate: () => <div data-testid="case-handover-gate" />
}));

vi.mock('./CaseHandoverCurtain', () => ({
	CaseHandoverCurtain: () => <div data-testid="case-handover-curtain" />
}));

vi.mock('../overlay/Overlay', () => ({
	OVERLAY_FUNCTIONS: {
		CLOSE: 'CLOSE',
		REDIRECT: 'REDIRECT',
		LOGOUT: 'LOGOUT'
	},
	Overlay: ({ item }: any) => (
		<div data-testid="overlay">{item?.headline}</div>
	)
}));

vi.mock('../logout/logout', () => ({
	logout: mocks.logout
}));

const askerUserData = {
	userId: 'asker-1',
	grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
} as any;

const consultantUserData = {
	userId: 'consultant-1',
	grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT']
} as any;

const accessControlledSession = (sessionId = 1) =>
	({
		rid: `${ROOM_ID}-${sessionId}`,
		isGroup: false,
		isSession: true,
		consultant: { id: 'owner-2' },
		item: {
			id: sessionId,
			matrixRoomId: `${ROOM_ID}-${sessionId}`,
			active: true,
			status: 2
		}
	}) as any;

type SessionStreamRenderOptions = {
	isGroup: boolean;
	notificationFeed?: any[];
	activeSession?: any;
	userData?: any;
	status?: number;
	refreshActiveSession?: () => Promise<void>;
};

const sessionStreamElement = ({
	isGroup,
	notificationFeed = [],
	status = 2,
	activeSession = {
		rid: ROOM_ID,
		isGroup,
		isSession: !isGroup,
		item: {
			id: 1,
			matrixRoomId: ROOM_ID,
			active: true,
			status,
			conversationType: 'AGENCY_COUNSELLING'
		}
	} as any,
	userData = askerUserData,
	refreshActiveSession
}: SessionStreamRenderOptions) => (
	<MemoryRouter>
		<NotificationsContext.Provider
			value={
				{
					notificationFeed,
					markNotificationAsRead: mocks.markNotificationAsRead,
					refreshNotificationFeed: mocks.refreshNotificationFeed
				} as any
			}
		>
			<UserDataContext.Provider
				value={
					{
						userData,
						setUserData: () => {}
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: LIST_PATH
					}}
				>
					<ConsultantListContext.Provider
						value={
							{
								consultantList: [],
								setConsultantList: () => {}
							} as any
						}
					>
						<ActiveSessionContext.Provider
							value={
								{
									activeSession,
									refreshActiveSession,
									readActiveSession: mocks.readActiveSession
								} as any
							}
						>
							<SessionStream
								readonly={false}
								checkMutedUserForThisSession={() => {}}
								bannedUsers={[]}
							/>
						</ActiveSessionContext.Provider>
					</ConsultantListContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</NotificationsContext.Provider>
	</MemoryRouter>
);

const renderSessionStream = (options: SessionStreamRenderOptions) =>
	render(sessionStreamElement(options));

const deferred = <T,>() => {
	let resolve!: (value: T) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise;
		reject = rejectPromise;
	});
	return { promise, resolve, reject };
};

const pendingHandoverStatus = (sessionId = 1) => ({
	sessionId,
	status: 'PENDING',
	canViewContent: false,
	clientConsentRequired: true,
	auditOutcome: 'CONSENT_REQUIRED'
});

const grantedHandoverStatus = (sessionId = 1) => ({
	sessionId,
	status: 'GRANTED',
	canViewContent: true,
	clientConsentRequired: false,
	auditOutcome: 'ACCESS_GRANTED'
});

const declinedHandoverStatus = (sessionId = 1) => ({
	sessionId,
	status: 'CLIENT_CONSENT_DECLINED',
	canViewContent: false,
	clientConsentRequired: true,
	auditOutcome: 'CLIENT_CONSENT_DECLINED'
});

const handoverNotification = (
	id: string,
	eventType: string,
	sessionId: string,
	readAt?: string
) => ({
	id,
	eventType,
	sourceSessionId: sessionId,
	readAt,
	type: 'info',
	title: 'Case handover',
	text: 'Case handover changed',
	createdAt: '2026-09-13T10:00:00.000Z',
	category: 'system'
});

// The attach-time hydration stamps the 120 ms timeline coalescing window.
const passCoalescingWindow = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 150)));

const emitLifecycle = (change: any) => {
	act(() => {
		mocks.lifecycleListeners.forEach((listener) => listener(change));
	});
};

describe('SessionStream history request card', () => {
	/** Longer than the time a message may need to be unlocked. */
	const afterGracePeriod = async () => {
		await act(async () => {
			await vi.advanceTimersByTimeAsync(12_000);
		});
	};
	const useFakeTimeouts = () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		onTestFinished(() => {
			cleanup();
			vi.useRealTimers();
			mocks.getMatrixRoomMessages.mockImplementation(() => []);
		});
	};

	beforeEach(() => {
		mocks.recoveryStatus = 'needs-recovery-key';
	});
	afterEach(cleanup);

	it('says nothing while messages are still being unlocked (#2893)', async () => {
		useFakeTimeouts();
		mocks.recoveryStatus = 'ok';
		let events: unknown[] = [unreadableEvent('late-key')];
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId === ROOM_ID ? events : []
		);
		renderSessionStream({ isGroup: false });
		await act(async () => {
			await vi.advanceTimersByTimeAsync(11_000);
		});
		expect(screen.queryByTestId('history-ask-card')).toBeNull();

		// The key arrives and the transport reports the readable message.
		const readable = {
			getType: () => 'm.room.message',
			getId: () => '$unlocked',
			getSender: () => '@counsellor:example.org',
			getContent: () => ({ msgtype: 'm.text', body: 'Readable' })
		};
		events = [readable];
		act(() => {
			mocks.timelineListeners.forEach((listener) =>
				listener(readable, { roomId: ROOM_ID }, false)
			);
		});
		await afterGracePeriod();
		expect(screen.queryByTestId('history-ask-card')).toBeNull();
	});

	it('starts to count when the recovery on a new device has finished (#2893)', async () => {
		useFakeTimeouts();
		mocks.recoveryStatus = 'pending';
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId === ROOM_ID ? [unreadableEvent('locked')] : []
		);
		const view = renderSessionStream({ isGroup: false });
		await afterGracePeriod();
		expect(screen.queryByTestId('history-ask-card')).toBeNull();

		mocks.recoveryStatus = 'ok';
		view.rerender(sessionStreamElement({ isGroup: false }));
		expect(screen.queryByTestId('history-ask-card')).toBeNull();
		await afterGracePeriod();
		const lockedCard = () =>
			screen
				.getByTestId('history-ask-card')
				.getAttribute('data-unreadable');
		expect(lockedCard()).toBe('true');

		// A token refresh runs the recovery again: a card in use stays open.
		mocks.recoveryStatus = 'pending';
		view.rerender(sessionStreamElement({ isGroup: false }));
		expect(lockedCard()).toBe('true');
	});

	it('shows the ask card to an advice seeker in a one-to-one chat', () => {
		renderSessionStream({ isGroup: false });
		expect(
			screen.getByTestId('history-ask-card').getAttribute('data-room')
		).toBe(ROOM_ID);
	});

	it('shows history recovery alongside consent identified from event params', async () => {
		mocks.getCaseHandoverRequestStatus.mockRejectedValue(
			new Error('Offline')
		);
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				{
					id: '1482',
					eventType: 'case.handover.consent.requested',
					params: { sourceSessionId: 1, caseHandoverRequestId: 11 },
					actionPath: '/sessions/user/view/session/1'
				}
			]
		});
		expect(screen.getByTestId('history-ask-card')).toBeTruthy();
		expect(
			await screen.findByTestId('case-handover-inline-consent')
		).toBeTruthy();
	});

	it('marks the card readable when every loaded event can be read', () => {
		renderSessionStream({ isGroup: false });
		expect(
			screen
				.getByTestId('history-ask-card')
				.getAttribute('data-unreadable')
		).toBe('false');
	});

	it('marks the card unreadable when a loaded event could not be decrypted', async () => {
		useFakeTimeouts();
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId === ROOM_ID ? [{ isDecryptionFailure: () => true }] : []
		);
		renderSessionStream({ isGroup: false });
		await afterGracePeriod();
		expect(
			screen
				.getByTestId('history-ask-card')
				.getAttribute('data-unreadable')
		).toBe('true');
	});

	it.each([
		['stays away when a message was deleted', false],
		['still shows for an unreadable message next to a deleted one', true]
	])('%s (#3041)', async (_label, withUnreadable) => {
		useFakeTimeouts();
		mocks.recoveryStatus = 'ok';
		mocks.requestHistoryKeys.mockClear();
		// What the SDK leaves of a deleted encrypted message.
		const deletedMessage = {
			getType: () => 'm.room.encrypted',
			getId: () => '$deleted',
			getContent: () => ({}),
			getClearContent: () => null,
			isDecryptionFailure: () => false,
			isRedacted: () => true
		};
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId !== ROOM_ID
				? []
				: withUnreadable
					? [deletedMessage, unreadableEvent('late-join')]
					: [deletedMessage]
		);
		renderSessionStream({ isGroup: false });
		await afterGracePeriod();
		expect(mocks.sessionItemProps.messages).toContainEqual(
			expect.objectContaining({ _id: '$deleted', t: 'rm' })
		);
		expect(screen.queryAllByTestId('history-ask-card')).toHaveLength(
			withUnreadable ? 1 : 0
		);
		expect(mocks.requestHistoryKeys.mock.calls).toEqual(
			withUnreadable
				? expect.arrayContaining([
						[ROOM_ID, { failedSessions: ['session:late-join'] }]
					])
				: []
		);
	});

	it('hides it in a group chat, where the reason would reach every member', () => {
		renderSessionStream({ isGroup: true });
		expect(screen.queryByTestId('history-ask-card')).toBeNull();
	});

	it('hides it from a counsellor, who cannot approve their own request', () => {
		renderSessionStream({
			isGroup: false,
			userData: consultantUserData as any
		});
		expect(screen.queryByTestId('history-ask-card')).toBeNull();
	});

	it('hides it while the recovery key is not missing', () => {
		mocks.recoveryStatus = 'ok';
		renderSessionStream({ isGroup: false });
		expect(screen.queryByTestId('history-ask-card')).toBeNull();
	});
});

describe('SessionStream Matrix room lifecycle', () => {
	beforeEach(() => {
		vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
			const request =
				input instanceof Request ? input : new Request(String(input));
			if (
				request.method !== 'GET' ||
				!request.url.endsWith(
					'/sessions/1/case-handover/consent-preference'
				)
			)
				throw new Error('Unexpected future-preference HTTP request');
			return new Response(
				JSON.stringify({
					sessionId: 1,
					alwaysAskBeforeAdditionalAccess: false
				}),
				{
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				}
			);
		});
		vi.clearAllMocks();
		mocks.getCaseHandoverStatus.mockReset();
		// Without a server answer the mount-time check leaves the card as it is.
		mocks.getCaseHandoverRequestStatus.mockReset();
		mocks.getCaseHandoverRequestStatus.mockRejectedValue(
			new Error('Offline')
		);
		mocks.lifecycleListeners.length = 0;
		mocks.timelineListeners.length = 0;
		mocks.redactionListeners.length = 0;
		mocks.receiptListeners.length = 0;
		mocks.clientChangeListeners.length = 0;
		mocks.sessionItemProps = null;
		mocks.recoveryStatus = 'ok';
		mocks.suspendedSessionId = null;
		mocks.suspendedRender = null;
		mocks.suspendedRenders = 0;
		mocks.getCaseHandoverStatus.mockResolvedValue({
			sessionId: 1,
			status: 'GRANTED',
			canViewContent: true,
			clientConsentRequired: false,
			auditOutcome: 'ACCESS_GRANTED'
		});
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	it.each([0, 1, 2])(
		'never mounts an access setting outside the message rail (session status %s)',
		(status) => {
			const { container } = renderSessionStream({
				isGroup: false,
				status
			});
			expect(
				container.querySelector('.session__wrapper > button')
			).toBeNull();
			expect(
				screen.queryByRole('button', {
					name: 'caseHandover.consent.info.title'
				})
			).toBeNull();
		}
	);

	it('offers notification setup from the optional handover dialog without deciding consent', async () => {
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				{
					id: '1481',
					eventType: 'case.handover.consent.requested',
					sourceSessionId: '1',
					actionPath:
						'/sessions/user/view/session/1?caseHandoverRequestId=11'
				}
			]
		});
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		expect(
			await screen.findByRole('button', {
				name: 'caseHandover.consent.info.notificationsAction'
			})
		).toBeTruthy();
		expect(apiDecideCaseHandoverClientConsent).not.toHaveBeenCalled();
	});

	it('shows the consent card for an event that names its request and session in params (#1888)', async () => {
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				{
					id: '1482',
					eventType: 'case.handover.consent.requested',
					params: { sourceSessionId: 1, caseHandoverRequestId: 11 },
					actionPath: '/sessions/user/view/session/1'
				}
			]
		});
		expect(
			await screen.findByTestId('case-handover-inline-consent')
		).toBeTruthy();
	});

	it('lets the asker decide pending case-handover consent inside the conversation', async () => {
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				{
					id: '1481',
					eventType: 'case.handover.consent.requested',
					sourceSessionId: '1',
					actionPath:
						'/sessions/user/view/session/1?caseHandoverRequestId=11'
				}
			]
		});

		const consentCard = await screen.findByTestId(
			'case-handover-inline-consent'
		);
		expect(screen.getByTestId('session-item').contains(consentCard)).toBe(
			true
		);
		fireEvent.click(
			within(consentCard).getByRole('button', {
				name: 'caseHandover.consent.approve'
			})
		);

		await waitFor(() => {
			expect(apiDecideCaseHandoverClientConsent).toHaveBeenCalledWith(
				1,
				11,
				true
			);
		});
	});

	it('reports the confirmed takeover outcome instead of promising revocation', async () => {
		vi.mocked(apiDecideCaseHandoverClientConsent).mockResolvedValueOnce({
			sessionId: 1,
			requestId: 11,
			status: 'GRANTED',
			canViewContent: true,
			clientConsentRequired: false,
			clientConsent: 'OPT_OUT',
			auditOutcome: 'CLIENT_OPTOUT_DECLINED_AFTER_TAKEOVER'
		});
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				{
					id: '1481',
					eventType: 'case.handover.consent.requested',
					sourceSessionId: '1',
					actionPath:
						'/sessions/user/view/session/1?caseHandoverRequestId=11',
					params: { clientConsent: 'OPT_OUT' }
				}
			]
		});
		fireEvent.click(
			await screen.findByRole('switch', {
				name: 'caseHandover.consent.optOut.switchLabel'
			})
		);
		// Switching the opt-out off asks first (product owner, 2 Dec 2026).
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'caseHandover.objectConfirm.confirm'
			})
		);
		expect(
			(
				await screen.findByText(
					'caseHandover.consent.info.takeoverContinues'
				)
			).getAttribute('role')
		).toBe('status');
		expect(
			screen.queryByRole('switch', {
				name: 'caseHandover.consent.optOut.switchLabel'
			})
		).toBeNull();
	});

	const consentNotification = (extra: Record<string, unknown> = {}) => ({
		id: '1481',
		eventType: 'case.handover.consent.requested',
		sourceSessionId: '1',
		actionPath: '/sessions/user/view/session/1?caseHandoverRequestId=11',
		...extra
	});
	const requestStatus = (overrides: Record<string, unknown> = {}) => ({
		sessionId: 1,
		requestId: 11,
		canViewContent: false,
		clientConsentRequired: true,
		...overrides
	});
	// What fetchData rejects with for a 409 (CONFLICT_WITH_RESPONSE): the response.
	const conflict = (reason?: string) =>
		new Response(null, {
			status: 409,
			headers: reason ? { 'X-Reason': reason } : {}
		});
	// Open when the card loads, closed by the time the asker's decision fails.
	const closedAfterTheDecision = (closed: Record<string, unknown>) =>
		mocks.getCaseHandoverRequestStatus
			.mockResolvedValueOnce(
				requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
			)
			.mockResolvedValue(requestStatus(closed));
	const clickApprove = async () =>
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'caseHandover.consent.approve'
			})
		);
	const expectCardSettled = async (text: string) => {
		expect((await screen.findByText(text)).getAttribute('role')).toBe(
			'status'
		);
		expect(
			screen.queryByRole('button', {
				name: 'caseHandover.consent.approve'
			})
		).toBeNull();
		expect(
			screen.queryByRole('button', {
				name: 'caseHandover.consent.decline'
			})
		).toBeNull();
		expect(screen.queryByRole('alert')).toBeNull();
	};

	it('keeps the real request available when saving fails', async () => {
		vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
			new Error('Server failed')
		);
		mocks.getCaseHandoverRequestStatus.mockResolvedValue(
			requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
		);
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				consentNotification({ params: { clientConsent: 'OPT_OUT' } })
			]
		});
		fireEvent.click(
			await screen.findByRole('switch', {
				name: 'caseHandover.consent.optOut.switchLabel'
			})
		);
		// Switching the opt-out off asks first (product owner, 2 Dec 2026).
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'caseHandover.objectConfirm.confirm'
			})
		);
		expect((await screen.findByRole('alert')).textContent).toBe(
			'caseHandover.error.failed'
		);
		// Frank, 2 Dec 2026: the opt-out notice carries one switch only; the
		// standing rule is offered in the objection popup instead.
		expect(
			screen.queryByRole('switch', {
				name: 'caseHandover.standingPreference.label'
			})
		).toBeNull();
		expect(
			(
				screen.getByRole('switch', {
					name: 'caseHandover.consent.optOut.switchLabel'
				}) as HTMLInputElement
			).checked
		).toBe(true);
	});

	it('saves "always ask" from the objection popup only when ticked and confirmed', async () => {
		const saved: boolean[] = [];
		let alwaysAsk = false;
		vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
			const request =
				input instanceof Request ? input : new Request(String(input));
			if (
				!request.url.endsWith(
					'/sessions/1/case-handover/consent-preference'
				)
			)
				throw new Error('Unexpected future-preference HTTP request');
			if (request.method === 'PUT') {
				alwaysAsk = JSON.parse(
					await request.text()
				).alwaysAskBeforeAdditionalAccess;
				saved.push(alwaysAsk);
			}
			return new Response(
				JSON.stringify({
					sessionId: 1,
					alwaysAskBeforeAdditionalAccess: alwaysAsk
				}),
				{
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				}
			);
		});
		mocks.getCaseHandoverRequestStatus.mockResolvedValue(
			requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
		);
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				consentNotification({ params: { clientConsent: 'OPT_OUT' } })
			]
		});
		const notice = await screen.findByTestId(
			'case-handover-inline-consent'
		);
		// A platform notice (round info icon), not the Carimat bubble.
		expect(notice.getAttribute('data-cy')).toBe('chat-system-message');
		fireEvent.click(
			within(notice).getByRole('switch', {
				name: 'caseHandover.consent.optOut.switchLabel'
			})
		);
		fireEvent.click(
			await screen.findByRole('checkbox', {
				name: 'caseHandover.objectConfirm.alwaysAskOption'
			})
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'caseHandover.objectConfirm.confirm'
			})
		);
		await waitFor(() => {
			expect(apiDecideCaseHandoverClientConsent).toHaveBeenCalledWith(
				1,
				11,
				false
			);
		});
		await waitFor(() => expect(saved).toEqual([true]));
	});

	it('hides a consent card when the exact request is unavailable on load', async () => {
		const load = deferred<never>();
		mocks.getCaseHandoverRequestStatus.mockReturnValueOnce(load.promise);
		renderSessionStream({
			isGroup: false,
			notificationFeed: [consentNotification()]
		});
		await screen.findByTestId('case-handover-inline-consent');

		await act(async () => load.reject(new Error('NO_MATCH')));

		expect(screen.queryByTestId('case-handover-inline-consent')).toBeNull();
		expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalledWith(1, 11);
		expect(apiDecideCaseHandoverClientConsent).not.toHaveBeenCalled();
		expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
		expect(mocks.refreshNotificationFeed).not.toHaveBeenCalled();
	});

	describe('stale consent card after a failed decision (#1705)', () => {
		it('settles the visible request when another session render suspends before commit', async () => {
			const decision = deferred<any>();
			vi.mocked(apiDecideCaseHandoverClientConsent).mockReturnValueOnce(
				decision.promise
			);
			const options = {
				isGroup: false,
				notificationFeed: [consentNotification()]
			};
			const frame = (next: SessionStreamRenderOptions) => (
				<React.Suspense fallback={<div>Pending session</div>}>
					{sessionStreamElement(next)}
				</React.Suspense>
			);
			const view = render(frame(options));
			await clickApprove();
			mocks.suspendedSessionId = 2;
			mocks.suspendedRender = new Promise(() => {});
			await act(async () => {
				React.startTransition(() =>
					view.rerender(
						frame({
							...options,
							activeSession: accessControlledSession(2),
							notificationFeed: [
								consentNotification({
									id: 'session-2-request',
									sourceSessionId: '2',
									actionPath:
										'/sessions/user/view/session/2?caseHandoverRequestId=12'
								})
							]
						})
					)
				);
			});
			expect(mocks.suspendedRenders).toBeGreaterThan(0);
			expect(screen.queryByText('Pending session')).toBeNull();
			expect(
				await screen.findByRole('button', {
					name: 'caseHandover.consent.approve'
				})
			).toBeTruthy();
			await act(async () => {
				decision.resolve(requestStatus({ status: 'GRANTED' }));
			});
			expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('1481');
		});

		it.each(['PENDING_RECIPIENT_ACCEPTANCE', 'SOME_FUTURE_STATUS'])(
			'keeps the consent card and notification unread for status %s',
			async (status) => {
				vi.mocked(
					apiDecideCaseHandoverClientConsent
				).mockResolvedValueOnce(requestStatus({ status }));
				renderSessionStream({
					isGroup: false,
					notificationFeed: [consentNotification()]
				});
				await clickApprove();
				await waitFor(() =>
					expect(
						apiDecideCaseHandoverClientConsent
					).toHaveBeenCalledTimes(1)
				);
				const approve = () =>
					screen.getByRole('button', {
						name: 'caseHandover.consent.approve'
					}) as HTMLButtonElement;
				await waitFor(() => expect(approve().disabled).toBe(false));
				expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
				expect(mocks.refreshNotificationFeed).not.toHaveBeenCalled();
				expect(screen.queryByRole('alert')).toBeNull();
				expect(approve()).toBeTruthy();
			}
		);

		it.each(['closed', 'missing'])(
			'ignores a %s request load after the signed-in asker changes',
			async (result) => {
				const oldLoad = deferred<any>();
				mocks.getCaseHandoverRequestStatus
					.mockReturnValueOnce(oldLoad.promise)
					.mockResolvedValue(
						requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
					);
				const options = {
					isGroup: false,
					notificationFeed: [consentNotification()]
				};
				const view = renderSessionStream(options);
				await screen.findByRole('button', {
					name: 'caseHandover.consent.approve'
				});
				view.rerender(
					sessionStreamElement({
						...options,
						userData: { ...askerUserData, userId: 'asker-2' }
					})
				);
				await act(async () => {
					if (result === 'missing') {
						oldLoad.reject(new Error('NO_MATCH'));
					} else {
						oldLoad.resolve(
							requestStatus({ status: 'CLIENT_CONSENT_DECLINED' })
						);
					}
				});
				expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
				expect(
					await screen.findByRole('button', {
						name: 'caseHandover.consent.approve'
					})
				).toBeTruthy();
			}
		);

		it('ignores a failed old decision after another request becomes the active card', async () => {
			const decision = deferred<any>();
			vi.mocked(apiDecideCaseHandoverClientConsent).mockReturnValueOnce(
				decision.promise
			);
			const view = renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});
			await clickApprove();
			view.rerender(
				sessionStreamElement({
					isGroup: false,
					notificationFeed: [
						consentNotification({
							id: 'new-request',
							actionPath:
								'/sessions/user/view/session/1?caseHandoverRequestId=12'
						})
					]
				})
			);
			await act(async () => {
				decision.reject(new Error('old request failure'));
			});
			expect(screen.queryByText('caseHandover.error.failed')).toBeNull();
			expect(
				(
					await screen.findByRole('button', {
						name: 'caseHandover.consent.approve'
					})
				).hasAttribute('disabled')
			).toBe(false);
			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
		});

		it.each(['closed', 'missing'])(
			'ignores the %s old request fallback after another request becomes the active card',
			async (result) => {
				const fallback = deferred<any>();
				mocks.getCaseHandoverRequestStatus
					.mockRejectedValueOnce(new Error('Offline'))
					.mockReturnValueOnce(fallback.promise)
					.mockRejectedValue(new Error('Offline'));
				vi.mocked(
					apiDecideCaseHandoverClientConsent
				).mockRejectedValueOnce(new Error('decision failure'));
				const view = renderSessionStream({
					isGroup: false,
					notificationFeed: [consentNotification()]
				});
				await clickApprove();
				await waitFor(() =>
					expect(
						mocks.getCaseHandoverRequestStatus
					).toHaveBeenCalledTimes(2)
				);
				view.rerender(
					sessionStreamElement({
						isGroup: false,
						notificationFeed: [
							consentNotification({
								id: 'new-request',
								actionPath:
									'/sessions/user/view/session/1?caseHandoverRequestId=12'
							})
						]
					})
				);
				await act(async () => {
					if (result === 'missing') {
						fallback.reject(new Error('NO_MATCH'));
					} else {
						fallback.resolve(
							requestStatus({ status: 'CLIENT_CONSENT_DECLINED' })
						);
					}
				});
				expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
				expect(
					screen.queryByText('caseHandover.error.failed')
				).toBeNull();
				expect(
					(
						await screen.findByRole('button', {
							name: 'caseHandover.consent.approve'
						})
					).hasAttribute('disabled')
				).toBe(false);
			}
		);

		it('settles on the request own final status, read through the asker-allowed per-request endpoint', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				new Error('CATCH_ALL')
			);
			closedAfterTheDecision({ status: 'GRANTED', canViewContent: true });
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			await expectCardSettled('caseHandover.consent.info.granted');
			expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalledWith(
				1,
				11
			);
			// The session-level read is consultant-only and answers 403 to an
			// advice seeker, so it must never be the reconcile path.
			expect(mocks.getCaseHandoverStatus).not.toHaveBeenCalled();
			expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('1481');
		});

		it('settles on the own status of this request when the decision response names another request', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockResolvedValueOnce(
				{
					sessionId: 1,
					requestId: 12,
					status: 'GRANTED',
					canViewContent: true,
					clientConsentRequired: false
				}
			);
			closedAfterTheDecision({ status: 'CLIENT_CONSENT_DECLINED' });
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			await expectCardSettled('caseHandover.consent.info.closed');
			expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('1481');
		});

		it('ignores a status that belongs to another request and keeps the controls and the error', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				new Error('CATCH_ALL')
			);
			mocks.getCaseHandoverRequestStatus.mockResolvedValue(
				requestStatus({ requestId: 12, status: 'GRANTED' })
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			expect(await screen.findByRole('alert')).toBeTruthy();
			expect(
				screen.getByRole('button', {
					name: 'caseHandover.consent.approve'
				})
			).toBeTruthy();
			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
		});

		// The per-request URL already scopes the answer, and requestId is optional
		// on CaseHandoverStatus: only a non-null id that differs is a mismatch.
		it.each([undefined, null])(
			'accepts a successful decision response whose requestId is absent (%s)',
			async (absent) => {
				vi.mocked(
					apiDecideCaseHandoverClientConsent
				).mockResolvedValueOnce({
					sessionId: 1,
					requestId: absent,
					status: 'GRANTED',
					canViewContent: true,
					clientConsentRequired: false
				} as never);
				renderSessionStream({
					isGroup: false,
					notificationFeed: [consentNotification()]
				});

				await clickApprove();

				await expectCardSettled('caseHandover.consent.info.granted');
				expect(mocks.markNotificationAsRead).toHaveBeenCalledWith(
					'1481'
				);
			}
		);

		// UserService: a counsellor may take back their own access request while
		// consent is pending; deciding it afterwards answers WITHDRAWN.
		it('settles a withdrawn access request with the neutral line', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockResolvedValueOnce(
				{
					sessionId: 1,
					requestId: 11,
					status: 'WITHDRAWN',
					auditOutcome: 'ACCESS_REQUEST_WITHDRAWN',
					canViewContent: false,
					clientConsentRequired: true
				} as never
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			await expectCardSettled(
				'caseHandover.consent.info.requestWithdrawn'
			);
		});

		it.each([undefined, null])(
			'accepts a reconcile read whose requestId is absent after a failed decision (%s)',
			async (absent) => {
				vi.mocked(
					apiDecideCaseHandoverClientConsent
				).mockRejectedValueOnce(new Error('CATCH_ALL'));
				closedAfterTheDecision({
					requestId: absent,
					status: 'GRANTED',
					canViewContent: true
				});
				renderSessionStream({
					isGroup: false,
					notificationFeed: [consentNotification()]
				});

				await clickApprove();

				await expectCardSettled('caseHandover.consent.info.granted');
				expect(mocks.markNotificationAsRead).toHaveBeenCalledWith(
					'1481'
				);
			}
		);

		it('settles on load from a closed status whose requestId is absent', async () => {
			mocks.getCaseHandoverRequestStatus.mockResolvedValue(
				requestStatus({
					requestId: undefined,
					status: 'CLIENT_CONSENT_DECLINED'
				})
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await expectCardSettled('caseHandover.consent.info.closed');
			expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('1481');
		});

		it('hides the consent card when a failed decision finds the exact request unavailable', async () => {
			mocks.getCaseHandoverRequestStatus
				.mockResolvedValueOnce(
					requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
				)
				.mockRejectedValueOnce(new Error('NO_MATCH'));
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				new Error('CATCH_ALL')
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			await waitFor(() =>
				expect(
					screen.queryByTestId('case-handover-inline-consent')
				).toBeNull()
			);
			expect(mocks.getCaseHandoverRequestStatus.mock.calls).toEqual([
				[1, 11],
				[1, 11]
			]);
			expect(apiDecideCaseHandoverClientConsent).toHaveBeenCalledTimes(1);
			expect(screen.queryByRole('alert')).toBeNull();
			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
			expect(mocks.refreshNotificationFeed).not.toHaveBeenCalled();
		});

		it.each(['FORBIDDEN', 'Offline'])(
			'keeps the controls and the error when the status read is refused (%s)',
			async (refusal) => {
				vi.mocked(
					apiDecideCaseHandoverClientConsent
				).mockRejectedValueOnce(new Error('CATCH_ALL'));
				mocks.getCaseHandoverRequestStatus.mockRejectedValue(
					new Error(refusal)
				);
				renderSessionStream({
					isGroup: false,
					notificationFeed: [consentNotification()]
				});

				await clickApprove();

				expect(await screen.findByRole('alert')).toBeTruthy();
				expect(
					screen.getByRole('button', {
						name: 'caseHandover.consent.approve'
					})
				).toBeTruthy();
				expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
			}
		);

		it('keeps the controls and the error while the request is really still open', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				new Error('CATCH_ALL')
			);
			mocks.getCaseHandoverRequestStatus.mockResolvedValue(
				requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			expect(await screen.findByRole('alert')).toBeTruthy();
			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
		});

		it('treats a 409 "owner changed" as settled without another read and marks the notification read', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				conflict('CASE_OWNER_CHANGED')
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			await expectCardSettled('caseHandover.consent.info.closed');
			expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('1481');
			expect(mocks.refreshNotificationFeed).toHaveBeenCalled();
			// Only the read made when the card loaded; settling asked nothing more.
			expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalledTimes(1);
		});

		it('does not settle on a 409 without the owner-changed reason (e.g. a lock conflict) while the request is still open', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				conflict()
			);
			mocks.getCaseHandoverRequestStatus.mockResolvedValue(
				requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			expect(await screen.findByRole('alert')).toBeTruthy();
			expect(
				screen.getByRole('button', {
					name: 'caseHandover.consent.approve'
				})
			).toBeTruthy();
			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
			expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalledTimes(2);
		});

		it('settles a 409 without the reason only from the server state of the request', async () => {
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				conflict()
			);
			closedAfterTheDecision({ status: 'CLIENT_CONSENT_DECLINED' });
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await clickApprove();

			await expectCardSettled('caseHandover.consent.info.closed');
			expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('1481');
		});

		it('stays gone after a reload once the owner-changed card was settled', async () => {
			const feed: any[] = [consentNotification()];
			mocks.markNotificationAsRead.mockImplementation((id: string) => {
				feed.forEach((item) => {
					if (item.id === id) item.readAt = '2026-10-17T10:00:00Z';
				});
			});
			vi.mocked(apiDecideCaseHandoverClientConsent).mockRejectedValueOnce(
				conflict('CASE_OWNER_CHANGED')
			);
			const first = renderSessionStream({
				isGroup: false,
				notificationFeed: feed
			});
			await clickApprove();
			await expectCardSettled('caseHandover.consent.info.closed');
			first.unmount();

			renderSessionStream({ isGroup: false, notificationFeed: feed });

			await screen.findByTestId('session-item');
			expect(
				screen.queryByTestId('case-handover-inline-consent')
			).toBeNull();
			expect(
				screen.queryByRole('button', {
					name: 'caseHandover.consent.approve'
				})
			).toBeNull();
		});

		it('settles an unread card on load when the request is already closed', async () => {
			mocks.getCaseHandoverRequestStatus.mockResolvedValue(
				requestStatus({ status: 'CLIENT_CONSENT_DECLINED' })
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await expectCardSettled('caseHandover.consent.info.closed');
			expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalledWith(
				1,
				11
			);
			expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('1481');
			expect(apiDecideCaseHandoverClientConsent).not.toHaveBeenCalled();
		});

		it('keeps the opt-out switch on load while the takeover waits for the opt-out', async () => {
			mocks.getCaseHandoverRequestStatus.mockResolvedValue(
				requestStatus({
					status: 'GRANTED_PENDING_CLIENT_OPTOUT',
					clientConsent: 'OPT_OUT'
				})
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [
					consentNotification({
						params: { clientConsent: 'OPT_OUT' }
					})
				]
			});

			const toggle = await screen.findByRole('switch');
			await waitFor(() =>
				expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalledWith(
					1,
					11
				)
			);
			expect(toggle).toBeTruthy();
			expect(screen.queryByRole('status')).toBeNull();
			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
		});

		it('ignores a load-time answer that arrives after the card is gone', async () => {
			const late = deferred<any>();
			mocks.getCaseHandoverRequestStatus.mockReturnValue(late.promise);
			const view = renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});
			await waitFor(() =>
				expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalled()
			);
			view.unmount();

			await act(async () =>
				late.resolve(
					requestStatus({ status: 'CLIENT_CONSENT_DECLINED' })
				)
			);

			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
		});

		it('keeps the decision controls on load while the request is still open', async () => {
			mocks.getCaseHandoverRequestStatus.mockResolvedValue(
				requestStatus({ status: 'PENDING_CLIENT_CONSENT' })
			);
			renderSessionStream({
				isGroup: false,
				notificationFeed: [consentNotification()]
			});

			await waitFor(() =>
				expect(mocks.getCaseHandoverRequestStatus).toHaveBeenCalled()
			);
			expect(
				screen.getByRole('button', {
					name: 'caseHandover.consent.approve'
				})
			).toBeTruthy();
			expect(mocks.markNotificationAsRead).not.toHaveBeenCalled();
		});
	});

	it('does not inject a standalone team-access message into an ordinary counselling session', async () => {
		renderSessionStream({ isGroup: false });

		await waitFor(() => {
			expect(mocks.sessionItemProps).not.toBeNull();
		});
		expect(mocks.sessionItemProps).not.toHaveProperty('systemMessages');
	});

	it('lets the asker decline the request and shows the confirmed result', async () => {
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				{
					id: '1481',
					eventType: 'case.handover.consent.requested',
					sourceSessionId: '1',
					actionPath:
						'/sessions/user/view/session/1?caseHandoverRequestId=11'
				}
			]
		});

		const consentCard = await screen.findByTestId(
			'case-handover-inline-consent'
		);
		fireEvent.click(
			within(consentCard).getByRole('button', {
				name: 'caseHandover.consent.decline'
			})
		);

		await waitFor(() => {
			expect(apiDecideCaseHandoverClientConsent).toHaveBeenCalledWith(
				1,
				11,
				false
			);
		});
		await waitFor(() => {
			expect(screen.getByRole('status').textContent).toBe(
				'caseHandover.consent.info.closed'
			);
		});
	});

	it('does not resurface the card for an already-answered (read) request', async () => {
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				{
					id: '1481',
					eventType: 'case.handover.consent.requested',
					sourceSessionId: '1',
					readAt: '2026-08-01T10:00:00.000Z',
					actionPath:
						'/sessions/user/view/session/1?caseHandoverRequestId=11'
				}
			]
		});

		await waitFor(() => {
			expect(screen.getByTestId('session-item')).toBeDefined();
		});
		expect(screen.queryByTestId('case-handover-inline-consent')).toBeNull();
	});

	it('redirects a removed 1:1 participant back to the session list', async () => {
		renderSessionStream({ isGroup: false });

		await waitFor(() => {
			expect(screen.getByTestId('session-item')).toBeDefined();
		});
		await waitFor(() => {
			expect(mocks.lifecycleListeners.length).toBeGreaterThan(0);
		});

		emitLifecycle({
			type: 'myMembership',
			membership: 'leave',
			prevMembership: 'join'
		});

		expect(mocks.navigate).toHaveBeenCalledWith(LIST_PATH);
	});

	it('shows the "group chat stopped" overlay when a group room is ended', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(screen.getByTestId('session-item')).toBeDefined();
		});
		await waitFor(() => {
			expect(mocks.lifecycleListeners.length).toBeGreaterThan(0);
		});

		emitLifecycle({ type: 'tombstoned' });

		await waitFor(() => {
			expect(screen.getByTestId('overlay').textContent).toBe(
				'groupChat.stopped.overlay.headline'
			);
		});
		expect(mocks.navigate).not.toHaveBeenCalled();
	});

	// #1923: leaving from the list card must not also say the group ended.
	it('stays quiet when the person left the group on purpose from the list card', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(screen.getByTestId('session-item')).toBeDefined();
		});
		await waitFor(() => {
			expect(mocks.lifecycleListeners.length).toBeGreaterThan(0);
		});

		markSelfLeave(ROOM_ID);
		emitLifecycle({
			type: 'myMembership',
			membership: 'leave',
			prevMembership: 'join'
		});

		expect(screen.queryByTestId('overlay')).toBeNull();
	});

	// #1923: a banned asker read "the chat has ended" although it kept running.
	it('tells a banned group member they were removed, not that the chat ended', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(screen.getByTestId('session-item')).toBeDefined();
		});
		await waitFor(() => {
			expect(mocks.lifecycleListeners.length).toBeGreaterThan(0);
		});

		emitLifecycle({
			type: 'myMembership',
			membership: 'ban',
			prevMembership: 'join'
		});

		await waitFor(() => {
			expect(screen.getByTestId('overlay').textContent).toBe(
				'groupChat.removed.overlay.headline'
			);
		});
	});

	it('hydrates a mounted live chat when the first Matrix service arrives after the listener timeout', async () => {
		const options = {
			isGroup: false,
			notificationFeed: [],
			activeSession: {
				rid: ROOM_ID,
				isGroup: false,
				isSession: true,
				item: {
					id: 1,
					matrixRoomId: ROOM_ID,
					active: true,
					status: 2,
					conversationType: 'LIVE_CHAT'
				}
			}
		};
		const existingMessage = {
			getType: () => 'm.room.message',
			getSender: () => '@counsellor:example.org',
			getId: () => '$during-throttle',
			getTs: () => 1000,
			getContent: () => ({ msgtype: 'm.text', body: 'First reply' }),
			isRedacted: () => false
		};
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		mocks.matrixServicePublished = false;
		try {
			const view = renderSessionStream(options);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(11_000);
			});
			expect(mocks.timelineListeners).toHaveLength(0);
			expect(mocks.lifecycleListeners).toHaveLength(0);

			// Initialization already happened before the provider exposed the
			// service, so no later client-change notification will wake us.
			mocks.getMatrixRoomMessages.mockImplementation(() => [
				existingMessage
			]);
			mocks.matrixServicePublished = true;
			view.rerender(sessionStreamElement(options));

			expect(mocks.timelineListeners).toHaveLength(1);
			expect(mocks.lifecycleListeners).toHaveLength(1);
			expect(mocks.sessionItemProps?.messages).toEqual([
				expect.objectContaining({ message: 'First reply' })
			]);
		} finally {
			mocks.getMatrixRoomMessages.mockImplementation(() => []);
			mocks.matrixServicePublished = true;
			vi.useRealTimers();
		}
	});

	it('re-attaches room listeners after a token refresh swaps the Matrix client', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(mocks.lifecycleListeners.length).toBeGreaterThan(0);
		});
		const lifecycleAttachesBefore = vi.mocked(
			chatTransportService.onMatrixRoomLifecycle
		).mock.calls.length;
		const timelineAttachesBefore = vi.mocked(
			chatTransportService.onMatrixTimeline
		).mock.calls.length;

		// A token refresh replaces the matrix-js-sdk client instance; the old
		// one got removeAllListeners(), so SessionStream must re-attach every
		// room listener to the replacement client.
		act(() => {
			mocks.clientChangeListeners.forEach((listener) => listener({}));
		});

		await waitFor(() => {
			expect(
				vi.mocked(chatTransportService.onMatrixRoomLifecycle).mock.calls
					.length
			).toBeGreaterThan(lifecycleAttachesBefore);
		});
		expect(
			vi.mocked(chatTransportService.onMatrixTimeline).mock.calls.length
		).toBeGreaterThan(timelineAttachesBefore);
		expect(mocks.detachLifecycle).toHaveBeenCalled();

		// The freshly attached listener must still drive the stopped overlay.
		emitLifecycle({ type: 'tombstoned' });
		await waitFor(() => {
			expect(screen.getByTestId('overlay').textContent).toBe(
				'groupChat.stopped.overlay.headline'
			);
		});
	});

	it('suppresses the overlay when this user initiated the stop/leave themselves', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(mocks.lifecycleListeners.length).toBeGreaterThan(0);
		});
		await waitFor(() => {
			expect(mocks.sessionItemProps).not.toBeNull();
		});

		// SessionMenu sets this ref before calling the stop/leave API; the
		// self-initiated flow already shows its own success overlay.
		mocks.sessionItemProps.hasUserInitiatedStopOrLeaveRequest.current = true;

		emitLifecycle({
			type: 'myMembership',
			membership: 'leave',
			prevMembership: 'join'
		});

		expect(screen.queryByTestId('overlay')).toBeNull();
		// The flag is consumed so a later external stop still notifies.
		expect(
			mocks.sessionItemProps.hasUserInitiatedStopOrLeaveRequest.current
		).toBe(false);
	});

	it('detaches the lifecycle listener on unmount', async () => {
		const { unmount } = renderSessionStream({ isGroup: false });

		await waitFor(() => {
			expect(mocks.lifecycleListeners.length).toBeGreaterThan(0);
		});

		unmount();
		expect(mocks.detachLifecycle).toHaveBeenCalled();
	});

	describe('coalesced live timeline refresh', () => {
		const emitTimelineEvent = (type: string) => {
			const room = {
				roomId: ROOM_ID,
				myUserId: '@me:matrix.example.org'
			};
			const event = {
				getType: () => type,
				getSender: () => room.myUserId
			};
			act(() =>
				mocks.timelineListeners.forEach((listener) =>
					listener(event, room, false)
				)
			);
		};
		const advance = (ms: number) =>
			act(async () => {
				await vi.advanceTimersByTimeAsync(ms);
			});

		beforeEach(() => {
			vi.useFakeTimers({
				toFake: ['Date', 'setTimeout', 'clearTimeout']
			});
		});

		afterEach(() => {
			cleanup();
			vi.useRealTimers();
		});

		it('refreshes once more when a second metadata event arrives in the window', async () => {
			renderSessionStream({ isGroup: true });
			await advance(120);
			expect(mocks.timelineListeners).toHaveLength(1);
			const reads = mocks.getMatrixRoomMessages.mock.calls.length;

			emitTimelineEvent('m.reaction');
			await advance(20);
			emitTimelineEvent('m.reaction');
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 1
			);
			await advance(99);
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 1
			);

			await advance(1);
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 2
			);
			await advance(120);
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 2
			);
		});

		it('cancels a pending refresh when navigation replaces the room', async () => {
			const view = renderSessionStream({ isGroup: true });
			await advance(120);
			const reads = mocks.getMatrixRoomMessages.mock.calls.length;
			emitTimelineEvent('m.reaction');
			emitTimelineEvent('m.reaction');
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 1
			);

			const nextRoom = '!other:matrix.example.org';
			const nextSession = {
				rid: nextRoom,
				isGroup: true,
				isSession: false,
				item: { id: 2, matrixRoomId: nextRoom, active: true, status: 2 }
			};
			mocks.resolveSession.mockReturnValue({
				isMatrixSession: true,
				matrixRoomId: nextRoom,
				sessionId: 2
			});
			try {
				view.rerender(
					sessionStreamElement({
						isGroup: true,
						activeSession: nextSession
					})
				);
				await advance(0);
				expect(mocks.getMatrixRoomMessages).toHaveBeenCalledWith(
					nextRoom,
					Infinity
				);
				const readsAfterNavigation =
					mocks.getMatrixRoomMessages.mock.calls.length;
				await advance(120);
				expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
					readsAfterNavigation
				);
			} finally {
				mocks.resolveSession.mockReturnValue({
					isMatrixSession: true,
					matrixRoomId: ROOM_ID,
					sessionId: 1
				});
			}
		});

		it('refreshes clear messages and redactions immediately during the window', async () => {
			renderSessionStream({ isGroup: true });
			await advance(120);
			const reads = mocks.getMatrixRoomMessages.mock.calls.length;
			emitTimelineEvent('m.reaction');
			emitTimelineEvent('m.reaction');

			emitTimelineEvent('m.room.message');
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 2
			);
			act(() =>
				mocks.redactionListeners.forEach((listener) => listener())
			);
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 3
			);

			await advance(120);
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
				reads + 3
			);
		});
	});

	it('refreshes a clear message when delayed decryption lands inside the coalescing window', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(mocks.timelineListeners.length).toBe(1);
		});
		await passCoalescingWindow();
		const callsBeforeTimelineEvents =
			mocks.getMatrixRoomMessages.mock.calls.length;
		const encryptedEvent = { getType: () => 'm.room.encrypted' };
		const decryptedEvent = { getType: () => 'm.room.message' };
		const room = { roomId: ROOM_ID };

		act(() => {
			mocks.timelineListeners.forEach((listener) => {
				listener(encryptedEvent, room, false);
				listener(decryptedEvent, room, false);
			});
		});

		await waitFor(
			() => {
				expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(
					callsBeforeTimelineEvents + 2
				);
			},
			{ timeout: 500 }
		);
	});

	it('refreshes the messages when a message is redacted, without waiting for another timeline event', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(mocks.redactionListeners.length).toBe(1);
		});
		const callsBeforeRedaction =
			mocks.getMatrixRoomMessages.mock.calls.length;

		act(() => {
			mocks.redactionListeners.forEach((listener) => listener());
		});

		await waitFor(
			() => {
				expect(
					mocks.getMatrixRoomMessages.mock.calls.length
				).toBeGreaterThan(callsBeforeRedaction);
			},
			{ timeout: 500 }
		);
	});

	it('still refreshes an encrypted message that arrives right after a redaction', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => {
			expect(mocks.redactionListeners.length).toBe(1);
		});
		await passCoalescingWindow();

		// Our own redaction's remote echo fires Room.redaction only; an
		// encrypted message in the same sync batch must not be coalesced
		// away, or a failed decryption leaves it invisible.
		act(() => {
			mocks.redactionListeners.forEach((listener) => listener());
		});
		const callsAfterRedaction =
			mocks.getMatrixRoomMessages.mock.calls.length;
		await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

		act(() => {
			mocks.timelineListeners.forEach((listener) =>
				listener(
					{ getType: () => 'm.room.encrypted' },
					{ roomId: ROOM_ID },
					false
				)
			);
		});

		await waitFor(
			() => {
				expect(
					mocks.getMatrixRoomMessages.mock.calls.length
				).toBeGreaterThan(callsAfterRedaction);
			},
			{ timeout: 500 }
		);
	});

	it('re-reads the room when a peer read receipt arrives (FE#1802)', async () => {
		renderSessionStream({ isGroup: true });

		await waitFor(() => expect(mocks.receiptListeners.length).toBe(1));
		const callsBefore = mocks.getMatrixRoomMessages.mock.calls.length;

		act(() => mocks.receiptListeners.forEach((listener) => listener()));

		await waitFor(() =>
			expect(
				mocks.getMatrixRoomMessages.mock.calls.length
			).toBeGreaterThan(callsBefore)
		);
	});

	describe('read receipt for messages that arrive while the conversation is open (FE#1802)', () => {
		const me = '@me:example.org';
		const room = { roomId: ROOM_ID, myUserId: me };
		const messageFrom = (sender: string) => ({
			getType: () => 'm.room.message',
			getSender: () => sender,
			isEncrypted: () => true,
			isDecryptionFailure: () => false
		});
		const setVisibility = (state: 'visible' | 'hidden') => {
			Object.defineProperty(document, 'visibilityState', {
				configurable: true,
				get: () => state
			});
		};
		const emitLive = (event: any, toStart = false) =>
			act(() =>
				mocks.timelineListeners.forEach((listener) =>
					listener(event, room, toStart)
				)
			);
		const openConversation = async () => {
			renderSessionStream({ isGroup: true });
			await waitFor(() => expect(mocks.timelineListeners.length).toBe(1));
			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalled()
			);
			await passCoalescingWindow();
			mocks.readActiveSession.mockClear();
		};

		afterEach(() => {
			delete (document as any).visibilityState;
			mocks.resolveSession.mockImplementation(() => ({
				isMatrixSession: true,
				matrixRoomId: ROOM_ID,
				sessionId: 1
			}));
		});

		it('marks the room read when the other side writes', async () => {
			setVisibility('visible');
			await openConversation();

			emitLive(messageFrom('@peer:example.org'));

			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalledTimes(1)
			);
		});

		it('marks read only once a peer message is decrypted, never for one that failed', async () => {
			setVisibility('visible');
			await openConversation();
			const peer = '@peer:example.org';

			emitLive({
				getType: () => 'm.room.encrypted',
				getSender: () => peer
			});
			emitLive({
				getType: () => 'm.room.message',
				getSender: () => peer,
				isEncrypted: () => true,
				isDecryptionFailure: () => true
			});
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
			expect(mocks.readActiveSession).not.toHaveBeenCalled();

			emitLive(messageFrom(peer));
			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalledTimes(1)
			);
		});

		it('does not mark read for its own message or older history', async () => {
			setVisibility('visible');
			await openConversation();

			emitLive(messageFrom(me));
			emitLive(messageFrom('@peer:example.org'), true);
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

			expect(mocks.readActiveSession).not.toHaveBeenCalled();
		});

		it('waits while a phone side panel hides the conversation, then marks read on return', async () => {
			setVisibility('visible');
			await openConversation();
			act(() => mocks.sessionItemProps.onMainChatHiddenChange(true));

			emitLive(messageFrom('@peer:example.org'));
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
			expect(mocks.readActiveSession).not.toHaveBeenCalled();

			act(() => mocks.sessionItemProps.onMainChatHiddenChange(false));
			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalledTimes(1)
			);
		});

		it('drops a deferred read when the conversation changes before the tab is visible again', async () => {
			setVisibility('visible');
			const view = renderSessionStream({ isGroup: true });
			await waitFor(() => expect(mocks.timelineListeners.length).toBe(1));
			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalled()
			);
			await passCoalescingWindow();
			setVisibility('hidden');
			emitLive(messageFrom('@peer:example.org'));
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

			mocks.resolveSession.mockImplementation((session: any) => ({
				isMatrixSession: true,
				matrixRoomId: session?.item?.matrixRoomId ?? ROOM_ID,
				sessionId: session?.item?.id ?? 1
			}));
			view.rerender(
				sessionStreamElement({
					isGroup: true,
					activeSession: {
						rid: '!other:example.org',
						isGroup: true,
						isSession: true,
						item: {
							id: 2,
							matrixRoomId: '!other:example.org',
							active: true,
							status: 2,
							conversationType: 'AGENCY_COUNSELLING'
						}
					} as any
				})
			);
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
			mocks.readActiveSession.mockClear();

			setVisibility('visible');
			act(() => {
				document.dispatchEvent(new Event('visibilitychange'));
			});
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
			expect(mocks.readActiveSession).not.toHaveBeenCalled();
		});

		it('keeps a deferred read when the same conversation re-attaches for its supervision room', async () => {
			const supervisors = deferred<any[]>();
			mocks.getSessionSupervisors.mockReturnValueOnce(
				supervisors.promise
			);
			setVisibility('visible');
			renderSessionStream({
				isGroup: false,
				userData: consultantUserData,
				activeSession: {
					rid: ROOM_ID,
					isGroup: false,
					isSession: true,
					item: {
						id: 1,
						matrixRoomId: ROOM_ID,
						active: true,
						status: 2
					}
				} as any
			});
			await waitFor(() => expect(mocks.timelineListeners.length).toBe(1));
			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalled()
			);
			await passCoalescingWindow();
			mocks.readActiveSession.mockClear();

			setVisibility('hidden');
			emitLive(messageFrom('@peer:example.org'));
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
			await act(async () => {
				supervisors.resolve([
					{
						id: 7,
						supervisorConsultantId: 'someone-else',
						matrixRoomId: '!supervision:example.org'
					}
				]);
			});
			await waitFor(() => expect(mocks.timelineListeners.length).toBe(2));

			setVisibility('visible');
			act(() => {
				document.dispatchEvent(new Event('visibilitychange'));
			});
			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalledTimes(1)
			);
		});

		it('waits until the tab is visible again before marking read', async () => {
			setVisibility('visible');
			await openConversation();
			setVisibility('hidden');

			emitLive(messageFrom('@peer:example.org'));
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
			expect(mocks.readActiveSession).not.toHaveBeenCalled();

			setVisibility('visible');
			act(() => {
				document.dispatchEvent(new Event('visibilitychange'));
			});
			await waitFor(() =>
				expect(mocks.readActiveSession).toHaveBeenCalledTimes(1)
			);
		});
	});

	it('counts only the asker receipt for a counsellor message in a 1:1 (FE#1802, ADR-002)', async () => {
		const counsellor = '@counsellor:example.org';
		const asker = '@asker:example.org';
		const readBy = new Set(['@silent-colleague:example.org']);
		const room = {
			roomId: ROOM_ID,
			myUserId: counsellor,
			getJoinedMembers: () =>
				[counsellor, asker, '@silent-colleague:example.org'].map(
					(userId) => ({ userId })
				),
			hasUserReadEvent: (userId: string, eventId: string) =>
				eventId === '$mine' && readBy.has(userId)
		};
		const ownMessage = {
			getType: () => 'm.room.message',
			getSender: () => counsellor,
			getId: () => '$mine',
			getTs: () => 1000,
			getContent: () => ({ msgtype: 'm.text', body: 'Hello' }),
			isRedacted: () => false
		};
		vi.mocked(chatTransportService.getMatrixRoom).mockImplementation(
			(roomId: string) => (roomId === ROOM_ID ? (room as any) : null)
		);
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId === ROOM_ID ? [ownMessage] : []
		);
		try {
			renderSessionStream({
				isGroup: false,
				userData: consultantUserData,
				activeSession: {
					rid: ROOM_ID,
					isGroup: false,
					isSession: true,
					item: {
						id: 1,
						matrixRoomId: ROOM_ID,
						active: true,
						status: 2,
						conversationType: 'AGENCY_COUNSELLING',
						askerMatrixUserId: asker,
						consultantMatrixUserId: counsellor
					}
				}
			});

			await waitFor(() =>
				expect(mocks.sessionItemProps?.messages?.[0]?.isNotRead).toBe(
					true
				)
			);

			await waitFor(() => expect(mocks.receiptListeners.length).toBe(1));
			readBy.add(asker);
			act(() => mocks.receiptListeners.forEach((listener) => listener()));
			await waitFor(() =>
				expect(mocks.sessionItemProps?.messages?.[0]?.isNotRead).toBe(
					false
				)
			);
		} finally {
			vi.mocked(chatTransportService.getMatrixRoom).mockImplementation(
				() => null
			);
			mocks.getMatrixRoomMessages.mockImplementation(() => []);
		}
	});

	it('hydrates the initial timeline after its listener attaches', async () => {
		let callsAtAttach = -1;
		vi.mocked(chatTransportService.onMatrixTimeline).mockImplementationOnce(
			(_roomId: string, listener: any) => {
				callsAtAttach = mocks.getMatrixRoomMessages.mock.calls.length;
				mocks.timelineListeners.push(listener);
				return () => undefined;
			}
		);
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId === ROOM_ID ? [unreadableEvent('late-join')] : []
		);
		try {
			renderSessionStream({ isGroup: true });

			await waitFor(() =>
				expect(callsAtAttach).toBeGreaterThanOrEqual(0)
			);
			await waitFor(() =>
				expect(
					mocks.getMatrixRoomMessages.mock.calls.length
				).toBeGreaterThan(callsAtAttach)
			);
			// The hydration found the late-join failure and asked about its session.
			await waitFor(() =>
				expect(mocks.requestHistoryKeys).toHaveBeenCalledWith(ROOM_ID, {
					failedSessions: ['session:late-join']
				})
			);
		} finally {
			mocks.getMatrixRoomMessages.mockImplementation(() => []);
		}
	});

	it('asks nobody for history keys when the opened conversation is readable (B10)', async () => {
		vi.mocked(chatTransportService.onMatrixTimeline).mockImplementationOnce(
			(_roomId: string, listener: any) => {
				mocks.timelineListeners.push(listener);
				return () => undefined;
			}
		);
		renderSessionStream({ isGroup: true });

		await waitFor(() => expect(mocks.timelineListeners.length).toBe(1));
		await waitFor(() =>
			expect(mocks.getMatrixRoomMessages).toHaveBeenCalled()
		);
		// Before B10 every opening asked each member device, readable or not.
		expect(mocks.requestHistoryKeys).not.toHaveBeenCalled();
	});

	it('gives a call in the conversation the room id its card is matched on', async () => {
		/*
		 * `MessageItemComponent` only draws the card when the lifecycle
		 * record's `roomRef` matches the item's `rid`, so that a supervision
		 * call never surfaces in the client timeline. The main timeline did
		 * not stamp `rid` at all, so that compared a room id against
		 * `undefined` and the card never appeared — a call in the
		 * conversation rendered as an ordinary message. The component's own
		 * tests pass `rid` by hand and so could not see it; this one goes
		 * through the stream that builds the items.
		 */
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId !== ROOM_ID
				? []
				: [
						{
							getType: () => 'm.room.message',
							getContent: () =>
								buildCallLifecycleContent({
									callId: 'call-1',
									roomRef: ROOM_ID,
									callRoomId: '!media:matrix.example.org',
									callType: 'video',
									state: 'running',
									participants: []
								}),
							getSender: () => '@consultant:matrix.example.org',
							getId: () => '$call-card:matrix.example.org',
							getTs: () => 1700000000000
						}
					]
		);

		renderSessionStream({ isGroup: true });

		await waitFor(() =>
			expect(mocks.sessionItemProps?.messages?.length).toBe(1)
		);
		const item = mocks.sessionItemProps.messages[0];
		expect(item.callLifecycle?.roomRef).toBe(ROOM_ID);
		// The comparison the card is gated on, which must be able to hold.
		expect(item.rid).toBe(item.callLifecycle.roomRef);
	});

	it('folds the revisions of a supervision call card too', async () => {
		/*
		 * A call card is a series of REVISIONS: an edit per membership change
		 * and a terminal one at the end. The main timeline folded them; the
		 * side timelines ran only `applyMessageEdits`, which DROPS every
		 * `m.replace` without folding it. So a call started in a supervision
		 * room — `startSupervisionCall` does exactly that — stayed at
		 * whatever it was first written as: still "running" after it had
		 * ended, with a Join button for a call nobody was in.
		 */
		const SUPERVISION = '!supervision:matrix.example.org';
		const card = {
			callId: 'call-sv',
			roomRef: SUPERVISION,
			callRoomId: '!media-sv:matrix.example.org',
			callType: 'video' as const,
			participants: []
		};
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId !== SUPERVISION
				? []
				: [
						{
							getType: () => 'm.room.message',
							getContent: () =>
								buildCallLifecycleContent({
									...card,
									state: 'running'
								}),
							getSender: () => '@supervisor:matrix.example.org',
							getId: () => '$sv-card:matrix.example.org',
							getTs: () => 1700000000000
						},
						{
							getType: () => 'm.room.message',
							getContent: () =>
								buildCallLifecycleContent(
									{
										...card,
										state: 'ended',
										startedAt: new Date(
											1700000001000
										).toISOString(),
										endedAt: new Date(
											1700000061000
										).toISOString(),
										durationSeconds: 60
									},
									'$sv-card:matrix.example.org'
								),
							getSender: () => '@supervisor:matrix.example.org',
							getId: () => '$sv-edit:matrix.example.org',
							getTs: () => 1700000061000
						}
					]
		);

		mocks.getSessionSupervisors.mockResolvedValueOnce([
			{
				id: 7,
				supervisorConsultantId: 'supervisor-1',
				supervisorUsername: 'supervisor@example.invalid',
				matrixRoomId: SUPERVISION
			}
		]);
		renderSessionStream({
			isGroup: false,
			activeSession: {
				rid: ROOM_ID,
				isGroup: false,
				isSession: true,
				consultant: { id: 'owner-2' },
				item: { id: 1, matrixRoomId: ROOM_ID, active: true, status: 2 }
			} as any,
			userData: {
				userId: 'supervisor-1',
				grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT']
			} as any
		});

		await waitFor(() =>
			expect(
				mocks.sessionItemProps?.supervisionMessages?.length
			).toBeGreaterThan(0)
		);
		const cards = mocks.sessionItemProps.supervisionMessages.filter(
			(message: { callLifecycle?: unknown }) => message.callLifecycle
		);
		// One card for one call, carrying the revision rather than the
		// original — the edit is folded on, not discarded.
		expect(cards).toHaveLength(1);
		expect(cards[0].callLifecycle.state).toBe('ended');
		expect(cards[0].callLifecycle.durationSeconds).toBe(60);
	});

	it('does not curtain a backend-authorized session supervisor', async () => {
		mocks.getMatrixRoomMessages.mockImplementation((roomId: string) =>
			roomId === ROOM_ID
				? [unreadableEvent('client-room')]
				: roomId === '!supervision:matrix.example.org'
					? [unreadableEvent('supervision-room')]
					: []
		);
		onTestFinished(() =>
			mocks.getMatrixRoomMessages.mockImplementation(() => [])
		);
		mocks.getSessionSupervisors.mockResolvedValueOnce([
			{
				id: 7,
				supervisorConsultantId: 'supervisor-1',
				supervisorUsername: 'supervisor@example.invalid',
				matrixRoomId: '!supervision:matrix.example.org'
			}
		]);
		const activeSession = {
			rid: ROOM_ID,
			isGroup: false,
			isSession: true,
			consultant: { id: 'owner-2' },
			item: { id: 1, matrixRoomId: ROOM_ID, active: true, status: 2 }
		} as any;
		const consultantUserData = {
			userId: 'supervisor-1',
			grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT']
		} as any;

		render(
			<MemoryRouter>
				<UserDataContext.Provider
					value={{ userData: consultantUserData } as any}
				>
					<SessionTypeContext.Provider
						value={{
							type: SESSION_LIST_TYPES.MY_SESSION,
							path: LIST_PATH
						}}
					>
						<ConsultantListContext.Provider
							value={
								{
									consultantList: [],
									setConsultantList: () => {}
								} as any
							}
						>
							<ActiveSessionContext.Provider
								value={
									{
										activeSession,
										readActiveSession: () => {}
									} as any
								}
							>
								<SessionStream
									readonly={false}
									checkMutedUserForThisSession={() => {}}
									bannedUsers={[]}
								/>
							</ActiveSessionContext.Provider>
						</ConsultantListContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		await waitFor(() =>
			expect(screen.getByTestId('session-item')).toBeDefined()
		);
		expect(screen.queryByTestId('case-handover-curtain')).toBeNull();
		// A supervisor joined after the first messages: both rooms hold events
		// sent before they could receive the keys, and both are asked about.
		await waitFor(() => {
			expect(mocks.requestHistoryKeys).toHaveBeenCalledWith(ROOM_ID, {
				failedSessions: ['session:client-room']
			});
			expect(mocks.requestHistoryKeys).toHaveBeenCalledWith(
				'!supervision:matrix.example.org',
				{ failedSessions: ['session:supervision-room'] }
			);
		});
	});

	it('does not attach or request history before case handover is granted', async () => {
		mocks.getCaseHandoverStatus.mockResolvedValueOnce({
			sessionId: 1,
			status: 'PENDING',
			canViewContent: false,
			clientConsentRequired: true,
			auditOutcome: 'CONSENT_REQUIRED'
		});
		const activeSession = {
			rid: ROOM_ID,
			isGroup: false,
			isSession: true,
			consultant: { id: 'owner-2' },
			item: { id: 1, matrixRoomId: ROOM_ID, active: true, status: 2 }
		} as any;
		const consultantUserData = {
			userId: 'consultant-1',
			grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT']
		} as any;

		render(
			<MemoryRouter>
				<UserDataContext.Provider
					value={{ userData: consultantUserData } as any}
				>
					<SessionTypeContext.Provider
						value={{
							type: SESSION_LIST_TYPES.MY_SESSION,
							path: LIST_PATH
						}}
					>
						<ConsultantListContext.Provider
							value={
								{
									consultantList: [],
									setConsultantList: () => {}
								} as any
							}
						>
							<ActiveSessionContext.Provider
								value={
									{
										activeSession,
										readActiveSession: () => {}
									} as any
								}
							>
								<SessionStream
									readonly={false}
									checkMutedUserForThisSession={() => {}}
									bannedUsers={[]}
								/>
							</ActiveSessionContext.Provider>
						</ConsultantListContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		await waitFor(() =>
			expect(screen.getByTestId('case-handover-curtain')).toBeDefined()
		);
		expect(mocks.requestHistoryKeys).not.toHaveBeenCalled();
		expect(chatTransportService.onMatrixTimeline).not.toHaveBeenCalled();
	});

	it('reconciles a same-session grant notification through a deferred authoritative status read before loading history once', async () => {
		const refreshedStatus = deferred<any>();
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus())
			.mockReturnValueOnce(refreshedStatus.promise);
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(options);

		await screen.findByTestId('case-handover-curtain');
		expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(1);
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();

		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [
					handoverNotification(
						'grant-1',
						'case.handover.granted',
						'1'
					)
				]
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();

		await act(async () => refreshedStatus.resolve(grantedHandoverStatus()));

		await screen.findByTestId('session-item');
		expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(1);
	});

	it('refreshes the open team case owner after the advice seeker approves takeover', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce({
				...pendingHandoverStatus(),
				canViewContent: true,
				accessType: 'TAKEOVER'
			})
			.mockResolvedValueOnce({
				...grantedHandoverStatus(),
				auditOutcome: 'ACTIVE_OWNER'
			});
		const session = accessControlledSession();
		const refreshActiveSession = vi.fn().mockResolvedValue(undefined);
		const options = {
			isGroup: false,
			activeSession: {
				...session,
				item: { ...session.item, caseSharingModel: 'TEAM_COUNSELLING' }
			},
			userData: consultantUserData,
			refreshActiveSession
		};
		const view = renderSessionStream(options);
		await screen.findByTestId('session-item');
		expect(refreshActiveSession).not.toHaveBeenCalled();
		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [
					handoverNotification(
						'team-grant',
						'case.handover.granted',
						'1'
					)
				]
			})
		);
		await waitFor(() =>
			expect(refreshActiveSession).toHaveBeenCalledTimes(1)
		);
	});

	it('keeps a different case gated when a former session item publishes a late grant', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(grantedHandoverStatus())
			.mockResolvedValueOnce(pendingHandoverStatus(2));
		const options = { isGroup: false, userData: consultantUserData };
		const view = renderSessionStream({
			...options,
			activeSession: accessControlledSession()
		});
		await screen.findByTestId('session-item');
		const publishOldStatus =
			mocks.sessionItemProps.onCaseHandoverStatusChange;
		mocks.requestHistoryKeys.mockClear();
		view.rerender(
			sessionStreamElement({
				...options,
				activeSession: accessControlledSession(2)
			})
		);
		await screen.findByTestId('case-handover-curtain');
		await act(async () => publishOldStatus(grantedHandoverStatus()));
		expect(screen.queryByTestId('session-item')).toBeNull();
		expect(mocks.requestHistoryKeys).not.toHaveBeenCalled();
	});

	it('keeps the curtain and loads no history after a same-session decline notification', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus())
			.mockResolvedValueOnce(declinedHandoverStatus());
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(options);

		await screen.findByTestId('case-handover-curtain');
		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [
					handoverNotification(
						'decline-1',
						'case.handover.consent.declined',
						'1'
					)
				]
			})
		);

		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();
	});

	it('does not let an older delayed grant override a newer locked result', async () => {
		const olderStatus = deferred<any>();
		const newerStatus = deferred<any>();
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus())
			.mockReturnValueOnce(olderStatus.promise)
			.mockReturnValueOnce(newerStatus.promise);
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(options);
		await screen.findByTestId('case-handover-curtain');

		const olderEvent = handoverNotification(
			'grant-older',
			'case.handover.granted',
			'1'
		);
		const newerEvent = handoverNotification(
			'decline-newer',
			'case.handover.consent.declined',
			'1'
		);
		view.rerender(
			sessionStreamElement({ ...options, notificationFeed: [olderEvent] })
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);
		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [newerEvent, olderEvent]
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(3)
		);

		await act(async () => newerStatus.resolve(declinedHandoverStatus()));
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
		await act(async () => olderStatus.resolve(grantedHandoverStatus()));

		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();
	});

	it('does not let an older delayed pending result relock a newer grant or load history twice', async () => {
		const olderStatus = deferred<any>();
		const newerStatus = deferred<any>();
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus())
			.mockReturnValueOnce(olderStatus.promise)
			.mockReturnValueOnce(newerStatus.promise);
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(options);
		await screen.findByTestId('case-handover-curtain');

		const olderEvent = handoverNotification(
			'decline-older',
			'case.handover.consent.declined',
			'1'
		);
		const newerEvent = handoverNotification(
			'grant-newer',
			'case.handover.granted',
			'1'
		);
		view.rerender(
			sessionStreamElement({ ...options, notificationFeed: [olderEvent] })
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);
		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [newerEvent, olderEvent]
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(3)
		);

		await act(async () => newerStatus.resolve(grantedHandoverStatus()));
		await screen.findByTestId('session-item');
		expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(1);
		await act(async () => olderStatus.resolve(pendingHandoverStatus()));

		expect(screen.getByTestId('session-item')).toBeDefined();
		expect(screen.queryByTestId('case-handover-curtain')).toBeNull();
		expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(1);
	});

	it('ignores unrelated and other-session notifications but reconciles a read event only once by id', async () => {
		mocks.getCaseHandoverStatus.mockResolvedValue(pendingHandoverStatus());
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(options);
		await screen.findByTestId('case-handover-curtain');

		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [
					handoverNotification('message-1', 'message.received', '1'),
					handoverNotification(
						'grant-elsewhere',
						'case.handover.granted',
						'2'
					)
				]
			})
		);
		await act(async () => Promise.resolve());
		expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(1);

		const readGrant = handoverNotification(
			'grant-read',
			'case.handover.granted',
			'1',
			'2026-09-13T10:01:00.000Z'
		);
		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [readGrant]
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);

		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [{ ...readGrant }]
			})
		);
		await act(async () => Promise.resolve());
		expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2);
	});

	it('keeps a failed event retryable on window focus without retrying each feed snapshot', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus())
			.mockRejectedValueOnce(new Error('temporary failure'))
			.mockResolvedValueOnce(pendingHandoverStatus());
		const notification = handoverNotification(
			'grant-retry',
			'case.handover.granted',
			'1'
		);
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: [notification]
		};
		const view = renderSessionStream({ ...options, notificationFeed: [] });
		await screen.findByTestId('case-handover-curtain');
		view.rerender(sessionStreamElement(options));
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);

		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [{ ...notification }]
			})
		);
		await act(async () => Promise.resolve());
		expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2);

		fireEvent(window, new Event('focus'));
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(3)
		);
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
	});

	it('rejects a mismatched refreshed status instead of unlocking or loading history', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus())
			.mockResolvedValueOnce(grantedHandoverStatus(999));
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(options);
		await screen.findByTestId('case-handover-curtain');

		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [
					handoverNotification(
						'grant-mismatch',
						'case.handover.granted',
						'1'
					)
				]
			})
		);

		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();
	});

	it('rejects a mismatched initial status instead of unlocking or loading history', async () => {
		mocks.getCaseHandoverStatus.mockResolvedValueOnce(
			grantedHandoverStatus(999)
		);

		renderSessionStream({
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData
		});

		await screen.findByTestId('case-handover-curtain');
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();
	});

	it('does not watch handover notifications after the authoritative status is terminal', async () => {
		mocks.getCaseHandoverStatus.mockResolvedValueOnce(
			declinedHandoverStatus()
		);

		renderSessionStream({
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: [
				handoverNotification(
					'grant-terminal',
					'case.handover.granted',
					'1'
				)
			]
		});

		await screen.findByTestId('case-handover-curtain');
		await act(async () => Promise.resolve());
		expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(1);
	});

	it('does not watch handover notifications for a non-controlled asker session', async () => {
		renderSessionStream({
			isGroup: false,
			notificationFeed: [
				handoverNotification(
					'grant-not-controlled',
					'case.handover.granted',
					'1'
				)
			]
		});

		await screen.findByTestId('session-item');
		expect(mocks.getCaseHandoverStatus).not.toHaveBeenCalled();
	});

	it('does not watch handover notifications after supervision bypass is established', async () => {
		mocks.getSessionSupervisors.mockResolvedValueOnce([
			{
				supervisorConsultantId: 'consultant-1',
				supervisorUsername: 'supervisor@example.invalid',
				matrixRoomId: '!supervision:matrix.oriso.org'
			}
		]);
		mocks.getCaseHandoverStatus.mockResolvedValueOnce(
			pendingHandoverStatus()
		);

		renderSessionStream({
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: [
				handoverNotification(
					'grant-supervisor',
					'case.handover.granted',
					'1'
				)
			]
		});

		await screen.findByTestId('session-item');
		await act(async () => Promise.resolve());
		expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(1);
	});

	it('releases an unfinished event across A to B to A churn and accepts only the fresh grant', async () => {
		const oldStatus = deferred<any>();
		const freshStatus = deferred<any>();
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus(1))
			.mockReturnValueOnce(oldStatus.promise)
			.mockResolvedValueOnce(pendingHandoverStatus(2))
			.mockResolvedValueOnce(pendingHandoverStatus(1))
			.mockReturnValueOnce(freshStatus.promise);
		const notification = handoverNotification(
			'grant-late',
			'case.handover.granted',
			'1'
		);
		const firstSessionOptions = {
			isGroup: false,
			activeSession: accessControlledSession(1),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(firstSessionOptions);
		await screen.findByTestId('case-handover-curtain');
		view.rerender(
			sessionStreamElement({
				...firstSessionOptions,
				notificationFeed: [notification]
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);

		view.rerender(
			sessionStreamElement({
				...firstSessionOptions,
				activeSession: accessControlledSession(2),
				notificationFeed: []
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(3)
		);
		view.rerender(
			sessionStreamElement({
				...firstSessionOptions,
				notificationFeed: [notification]
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(4)
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(5)
		);

		await act(async () => oldStatus.resolve(grantedHandoverStatus(1)));
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();

		await act(async () => freshStatus.resolve(grantedHandoverStatus(1)));
		await screen.findByTestId('session-item');
		expect(mocks.getMatrixRoomMessages).toHaveBeenCalledTimes(1);
	});

	it('ignores a late notification refresh after unmount', async () => {
		const lateStatus = deferred<any>();
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(pendingHandoverStatus())
			.mockReturnValueOnce(lateStatus.promise);
		const options = {
			isGroup: false,
			activeSession: accessControlledSession(),
			userData: consultantUserData,
			notificationFeed: []
		};
		const view = renderSessionStream(options);
		await screen.findByTestId('case-handover-curtain');
		view.rerender(
			sessionStreamElement({
				...options,
				notificationFeed: [
					handoverNotification(
						'grant-unmount',
						'case.handover.granted',
						'1'
					)
				]
			})
		);
		await waitFor(() =>
			expect(mocks.getCaseHandoverStatus).toHaveBeenCalledTimes(2)
		);

		view.unmount();
		await act(async () => lateStatus.resolve(grantedHandoverStatus()));
		expect(mocks.getMatrixRoomMessages).not.toHaveBeenCalled();
	});

	it('looks up the supervisors again when accepting attached a standing supervisor (#2386)', async () => {
		mocks.getSessionSupervisors.mockClear();
		mocks.getSessionSupervisors.mockResolvedValueOnce([]);
		renderSessionStream({
			isGroup: false,
			userData: consultantUserData,
			activeSession: {
				rid: ROOM_ID,
				isGroup: false,
				isSession: true,
				item: {
					id: 2386,
					matrixRoomId: ROOM_ID,
					active: true,
					status: 2
				}
			} as any
		});
		await waitFor(() =>
			expect(mocks.getSessionSupervisors).toHaveBeenCalledTimes(1)
		);

		await act(async () => notifySessionSupervisorsChanged(2386));

		await waitFor(() =>
			expect(mocks.getSessionSupervisors).toHaveBeenCalledTimes(2)
		);
		expect(mocks.getSessionSupervisors).toHaveBeenLastCalledWith(2386);
	});

	it('does not look up the supervisors again for another session', async () => {
		mocks.getSessionSupervisors.mockClear();
		renderSessionStream({
			isGroup: false,
			userData: consultantUserData,
			activeSession: {
				rid: ROOM_ID,
				isGroup: false,
				isSession: true,
				item: {
					id: 2387,
					matrixRoomId: ROOM_ID,
					active: true,
					status: 2
				}
			} as any
		});
		await waitFor(() =>
			expect(mocks.getSessionSupervisors).toHaveBeenCalledTimes(1)
		);

		await act(async () => notifySessionSupervisorsChanged(2386));
		await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

		expect(mocks.getSessionSupervisors).toHaveBeenCalledTimes(1);
	});
});

describe('SessionStream — co-access expiry (#200)', () => {
	const NOW = new Date('2026-09-25T07:00:00Z');
	const coAccess = (sessionId: number, expiresAt: string) => ({
		sessionId,
		requestId: 38,
		status: 'GRANTED',
		canViewContent: true,
		clientConsentRequired: false,
		accessType: 'CO_ACCESS',
		expiresAt
	});
	const expired = (sessionId: number) => ({
		sessionId,
		requestId: 38,
		status: 'EXPIRED',
		canViewContent: false,
		clientConsentRequired: false,
		accessType: 'CO_ACCESS'
	});

	const tree = (sessionId: number, ownerId = 'owner-2') => (
		<MemoryRouter>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: 'consultant-1',
							grantedAuthorities: [
								'AUTHORIZATION_CONSULTANT_DEFAULT'
							]
						}
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: LIST_PATH
					}}
				>
					<ConsultantListContext.Provider
						value={
							{
								consultantList: [],
								setConsultantList: () => {}
							} as any
						}
					>
						<ActiveSessionContext.Provider
							value={
								{
									activeSession: {
										rid: ROOM_ID,
										isGroup: false,
										isSession: true,
										consultant: { id: ownerId },
										item: {
											id: sessionId,
											matrixRoomId: ROOM_ID,
											active: true,
											status: 2
										}
									},
									readActiveSession: () => {}
								} as any
							}
						>
							<SessionStream
								readonly={false}
								checkMutedUserForThisSession={() => {}}
								bannedUsers={[]}
							/>
						</ActiveSessionContext.Provider>
					</ConsultantListContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);

	const advance = (ms: number) =>
		act(async () => {
			await vi.advanceTimersByTimeAsync(ms);
		});
	const statusCallsFor = (sessionId: number) =>
		mocks.getCaseHandoverStatus.mock.calls.filter(
			(call: any[]) => call[0] === sessionId
		).length;

	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
		vi.setSystemTime(NOW);
		mocks.sessionItemProps = null;
		mocks.timelineListeners.length = 0;
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it('asks again 5 s after co-access expires and closes the curtain', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(coAccess(1, '2026-09-25T07:10:00'))
			.mockResolvedValueOnce(expired(1));

		render(tree(1));
		await advance(0);
		expect(screen.getByTestId('session-item')).toBeDefined();
		expect(statusCallsFor(1)).toBe(1);
		expect(mocks.timelineListeners.length).toBeGreaterThan(0);

		await advance(10 * 60_000 + 4_999);
		expect(statusCallsFor(1)).toBe(1);

		await advance(1);
		expect(statusCallsFor(1)).toBe(2);
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
		expect(screen.queryByTestId('session-item')).toBeNull();
		// New Matrix events stop arriving once access ends.
		expect(mocks.timelineListeners.length).toBe(0);
	});

	it('asks right away when the expiry has already passed', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(coAccess(1, '2026-09-25T06:59:00'))
			.mockResolvedValueOnce(expired(1));

		render(tree(1));
		await advance(0);
		await advance(0);

		expect(statusCallsFor(1)).toBe(2);
		expect(screen.getByTestId('case-handover-curtain')).toBeDefined();
	});

	it('waits past the setTimeout maximum instead of firing early', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(coAccess(1, '2026-10-25T07:00:00'))
			.mockResolvedValueOnce(expired(1));

		render(tree(1));
		await advance(0);
		await advance(2 ** 31 - 1);
		expect(statusCallsFor(1)).toBe(1);

		await advance(30 * 24 * 60 * 60_000 + 5_000 - (2 ** 31 - 1));
		expect(statusCallsFor(1)).toBe(2);
	});

	it('clears the timer on unmount', async () => {
		mocks.getCaseHandoverStatus.mockResolvedValueOnce(
			coAccess(1, '2026-09-25T07:10:00')
		);

		const { unmount } = render(tree(1));
		await advance(0);
		unmount();
		await advance(11 * 60_000);

		expect(statusCallsFor(1)).toBe(1);
	});

	it('clears the timer when another session opens', async () => {
		mocks.getCaseHandoverStatus
			.mockResolvedValueOnce(coAccess(1, '2026-09-25T07:10:00'))
			.mockResolvedValueOnce({
				sessionId: 2,
				status: 'PENDING',
				canViewContent: false,
				clientConsentRequired: false
			});

		const { rerender } = render(tree(1));
		await advance(0);
		rerender(tree(2));
		await advance(11 * 60_000);

		expect(statusCallsFor(1)).toBe(1);
		expect(statusCallsFor(2)).toBe(1);
	});

	it('schedules nothing for a TAKEOVER recipient', async () => {
		mocks.getCaseHandoverStatus.mockResolvedValueOnce({
			...coAccess(1, '2026-09-25T07:10:00'),
			accessType: 'TAKEOVER'
		});

		render(tree(1));
		await advance(0);
		await advance(24 * 60 * 60_000);

		expect(statusCallsFor(1)).toBe(1);
	});

	it('schedules nothing for the case owner', async () => {
		render(tree(1, 'consultant-1'));
		await advance(24 * 60 * 60_000);

		expect(mocks.getCaseHandoverStatus).not.toHaveBeenCalled();
	});
});

describe('SessionStream typing indicator', () => {
	const PEER = '@peer:matrix.example.org';
	let typingListeners: ((event: unknown, member: any) => void)[];
	let syncListeners: ((state: string, prevState: string) => void)[];
	let syncState: string;
	let peer: { userId: string; name: string; typing: boolean; roomId: string };
	const originalGetClient = mocks.matrixClientService.getClient;

	beforeEach(() => {
		vi.clearAllMocks();
		mocks.sessionItemProps = null;
		mocks.matrixServicePublished = true;
		typingListeners = [];
		syncListeners = [];
		syncState = 'SYNCING';
		peer = { userId: PEER, name: 'Peer', typing: false, roomId: ROOM_ID };
		const room = { getMembers: () => [peer] };
		const client = {
			getUserId: () => '@me:matrix.example.org',
			getSyncState: () => syncState,
			getRoom: (roomId: string) => (roomId === ROOM_ID ? room : null),
			on: (name: string, listener: any) => {
				if (name === 'RoomMember.typing')
					typingListeners.push(listener);
				if (name === 'sync') syncListeners.push(listener);
			},
			off: (name: string, listener: any) => {
				if (name === 'RoomMember.typing')
					typingListeners = typingListeners.filter(
						(l) => l !== listener
					);
				if (name === 'sync')
					syncListeners = syncListeners.filter((l) => l !== listener);
			}
		};
		mocks.matrixClientService.getClient = () => client;
		vi.useFakeTimers({
			toFake: [
				'Date',
				'setTimeout',
				'clearTimeout',
				'setInterval',
				'clearInterval'
			]
		});
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		mocks.matrixClientService.getClient = originalGetClient;
	});

	const setPeerTyping = (typing: boolean) => {
		peer.typing = typing;
		act(() => {
			typingListeners.forEach((listener) => listener({}, peer));
		});
	};

	const typingUserIds = () =>
		(mocks.sessionItemProps?.typingUsers || []).map(
			(user: { userId: string }) => user.userId
		);

	it('keeps showing someone who types without a pause', () => {
		renderSessionStream({ isGroup: false });
		setPeerTyping(true);
		expect(typingUserIds()).toEqual([PEER]);

		// The server sends no new m.typing while the set of typing people
		// stays the same, however long the person keeps typing.
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		expect(typingUserIds()).toEqual([PEER]);
	});

	it('hides the indicator as soon as Matrix reports the end of typing', () => {
		renderSessionStream({ isGroup: false });
		setPeerTyping(true);
		setPeerTyping(false);
		expect(typingUserIds()).toEqual([]);
	});

	it('shows nobody typing while sync is down, and recomputes when it returns', () => {
		renderSessionStream({ isGroup: false });
		setPeerTyping(true);
		expect(typingUserIds()).toEqual([PEER]);

		const emitSync = (state: string) => {
			const prevState = syncState;
			syncState = state;
			act(() =>
				syncListeners.forEach((listener) => listener(state, prevState))
			);
		};
		emitSync('RECONNECTING');
		expect(typingUserIds()).toEqual([]);

		emitSync('SYNCING');
		expect(typingUserIds()).toEqual([PEER]);
	});
});

describe('SessionStream supervision lookup (ADR-008, per 1:1 case)', () => {
	beforeEach(() => mocks.getSessionSupervisors.mockClear());
	afterEach(cleanup);

	it('asks with the session id of a 1:1 case', async () => {
		renderSessionStream({
			isGroup: false,
			userData: consultantUserData as any
		});
		await waitFor(() =>
			expect(mocks.getSessionSupervisors).toHaveBeenCalledWith(1)
		);
	});

	it('never asks with a group chat id, which can name an unrelated case', async () => {
		renderSessionStream({
			isGroup: true,
			userData: consultantUserData as any
		});
		// The 1:1 case above resolves in the same tick; give the group the same.
		await act(async () => {
			await Promise.resolve();
		});
		expect(mocks.getSessionSupervisors).not.toHaveBeenCalled();
	});
});
