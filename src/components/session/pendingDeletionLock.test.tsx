// @vitest-environment oriso-jsdom
/**
 * ORISO-Frontend#2974, ADR-049 D1: while the advice seeker's deletion waits,
 * the counsellor still opens and reads the chat. A notice says who deleted it
 * and until when; the composer is replaced by a locked read-only notice.
 */
import React from 'react';
import { render, screen, cleanup, configure } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { SessionItemComponent } from './SessionItemComponent';
import {
	ActiveSessionContext,
	NotificationsContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from './sessionHelpers';

configure({ testIdAttribute: 'data-cy' });

const SESSION_ID = 194;
const ROOM_ID = '!session:matrix.example.org';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options && Object.keys(options).length
				? `${key} ${Object.values(options).join('|')}`
				: key,
		i18n: { language: 'de' }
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
		getContact: () => ({ username: 'Ratsuchende' }),
		useTenant: () => ({}),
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
	useMatrixClient: () => ({ matrixClientService: undefined })
}));
vi.mock('../../globalState/provider/LegalLinksProvider', async () => {
	const ReactModule = await import('react');
	return { LegalLinksContext: ReactModule.createContext([]) };
});

/* Children that would drag in TipTap, MUI dialogs or the Matrix SDK. The
   composer is the subject of the assertions, so it gets a testid. */
vi.mock('../messageSubmitInterface/messageSubmitInterfaceComponent', () => ({
	MessageSubmitInterfaceComponent: () => <div data-cy="composer" />
}));
vi.mock('../messageSubmitInterface/MessageSubmitErrorBoundary', () => ({
	MessageSubmitErrorBoundary: ({ children }: any) => <>{children}</>
}));
vi.mock('../messageSubmitInterface/messageSubmitInterfaceSkeleton', () => ({
	MessageSubmitInterfaceSkeleton: () => null
}));
vi.mock('../sessionHeader/SessionHeaderComponent', () => ({
	SessionHeaderComponent: () => null
}));
vi.mock('./EncryptionBanner', () => ({ EncryptionBanner: () => null }));
vi.mock('./ThreadListPanel', () => ({ ThreadListPanel: () => null }));
vi.mock('./AcceptAssign', () => ({ AcceptAssign: () => null }));
vi.mock('../message/MessageItemComponent', () => ({
	MessageItemComponent: () => null
}));
vi.mock('../dragAndDropArea/DragAndDropArea', () => ({
	DragAndDropArea: () => null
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
vi.mock('../../api/apiPatchNotificationActiveView', () => ({
	apiPatchNotificationActiveView: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiMatrixSyncRegister', () => ({
	apiRegisterMatrixRoomForSync: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiPostError', () => ({
	apiPostError: vi.fn(() => Promise.resolve()),
	TError: {}
}));

const counsellorUserData = {
	userId: 'counsellor-2',
	userName: 'counsellor2',
	grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
	userRoles: ['CONSULTANT']
} as any;

const activeSession = {
	rid: ROOM_ID,
	isGroup: false,
	isSession: true,
	user: { username: 'seeker' },
	consultant: { id: 'counsellor-1', username: 'counsellor1' },
	item: {
		id: SESSION_ID,
		matrixRoomId: ROOM_ID,
		status: 2,
		active: true
	}
} as any;

const withDeletion = (item: object, user: object = {}) => ({
	...activeSession,
	user: { ...activeSession.user, ...user },
	item: { ...activeSession.item, ...item }
});

/** The direct-link guest's temporary account ran out and was deleted. */
const expiredGuestSession = withDeletion(
	{},
	{ deleted: true, temporaryAccount: { deleted: true } }
);

const sessionView = (
	session: any = activeSession,
	userData: any = counsellorUserData,
	caseHandoverStatus: any = null
) => (
	<MemoryRouter>
		<NotificationsContext.Provider
			value={{ addEventNotification: vi.fn() } as any}
		>
			<UserDataContext.Provider
				value={
					{
						userData,
						setUserData: vi.fn()
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={{ type: SESSION_LIST_TYPES.MY_SESSION } as any}
				>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession: session,
								reloadActiveSession: vi.fn()
							} as any
						}
					>
						<SessionItemComponent
							typingUsers={[]}
							bannedUsers={[]}
							messages={[]}
							hasUserInitiatedStopOrLeaveRequest={{
								current: false
							}}
							caseHandoverStatus={caseHandoverStatus}
							onCaseHandoverStatusChange={vi.fn()}
						/>
					</ActiveSessionContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</NotificationsContext.Provider>
	</MemoryRouter>
);

const renderSession = (...args: Parameters<typeof sessionView>) =>
	render(sessionView(...args));

// The notice uses the reader's zone; the expected day must not depend on the
// zone of the runner.
const runnerZone = process.env.TZ;
beforeAll(() => {
	process.env.TZ = 'Europe/Berlin';
});
afterAll(() => {
	if (runnerZone === undefined) delete process.env.TZ;
	else process.env.TZ = runnerZone;
});

describe('SessionItemComponent — pending deletion (FE#2974)', () => {
	// The notice names the day in the reader's zone, not the runner's.
	const runnerZone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = 'Europe/Berlin';
	});
	afterAll(() => {
		if (runnerZone === undefined) delete process.env.TZ;
		else process.env.TZ = runnerZone;
	});
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('locks a chat the advice seeker deleted and says until when the counsellor reads it', async () => {
		renderSession(
			withDeletion({
				status: 5,
				deletionDueAt: '2026-12-25T09:00:00Z',
				deletionRequestedBy: 'ADVICE_SEEKER'
			})
		);

		const notice = await screen.findByTestId('pending-deletion-notice');
		expect(notice.textContent).toContain(
			'sessionDeletion.counsellor.chatTitle'
		);
		expect(notice.textContent).toContain('25.12.2026');
		expect(
			screen.getByTestId('deletion-locked-notice').textContent
		).toContain('sessionDeletion.counsellor.readOnly');
		expect(screen.queryByTestId('composer')).toBeNull();
		expect(screen.queryByTestId('deletion-undo')).toBeNull();
	});

	it('keeps a chat whose advice seeker deleted the account readable, without a composer', async () => {
		renderSession(withDeletion({}, { deleted: true }));

		const notice = await screen.findByTestId('pending-deletion-notice');
		expect(notice.textContent).toContain(
			'sessionDeletion.counsellor.accountTitle'
		);
		expect(screen.queryByTestId('composer')).toBeNull();
	});

	it('names no date of the chat deletion once the account is deleted too', async () => {
		renderSession(
			withDeletion(
				{ status: 4, deletionDueAt: '2026-12-25T09:00:00Z' },
				{ deleted: true }
			)
		);

		const notice = await screen.findByTestId('pending-deletion-notice');
		expect(notice.textContent).toContain(
			'sessionDeletion.counsellor.readableForNow'
		);
		expect(notice.textContent).not.toContain('25.12.2026');
	});

	// Frank, 23 Dec 2026: the guest never reads an answer any more.
	it('locks the chat of an expired direct-link guest and says why, without announcing a deletion (ADR-029 §5)', async () => {
		renderSession(expiredGuestSession);

		const notice = await screen.findByTestId('guest-access-expired-notice');
		expect(notice.textContent).toBe('temporaryAccount.expiredNotice');
		expect(screen.queryByTestId('composer')).toBeNull();
		expect(screen.queryByTestId('pending-deletion-notice')).toBeNull();
		expect(screen.queryByTestId('deletion-locked-notice')).toBeNull();
	});

	it('shows only the pending deletion when the expired guest had deleted the chat', async () => {
		renderSession(
			withDeletion(
				{ status: 4, deletionDueAt: '2026-12-25T09:00:00Z' },
				expiredGuestSession.user
			)
		);

		expect(
			await screen.findByTestId('deletion-locked-notice')
		).toBeTruthy();
		expect(screen.queryByTestId('guest-access-expired-notice')).toBeNull();
		expect(screen.queryByTestId('composer')).toBeNull();
	});

	it('takes the composer away when the guest access expires while the chat is open', async () => {
		const view = renderSession();
		expect(await screen.findByTestId('composer')).toBeTruthy();

		view.rerender(sessionView(expiredGuestSession));

		expect(screen.queryByTestId('composer')).toBeNull();
		expect(screen.getByTestId('guest-access-expired-notice')).toBeTruthy();
	});

	it('keeps the composer while the guest still has access', async () => {
		renderSession(
			withDeletion({}, { temporaryAccount: { deleted: false } })
		);

		expect(await screen.findByTestId('composer')).toBeTruthy();
		expect(screen.queryByTestId('guest-access-expired-notice')).toBeNull();
	});

	it('leaves a co-access reader their own notice', async () => {
		renderSession(expiredGuestSession, counsellorUserData, {
			canViewContent: true,
			accessType: 'CO_ACCESS',
			status: 'GRANTED'
		});
		expect(
			await screen.findByTestId('case-handover-read-only-notice')
		).toBeTruthy();
		expect(screen.queryByTestId('guest-access-expired-notice')).toBeNull();
	});

	it('keeps the composer when nothing is being deleted', async () => {
		renderSession();

		expect(await screen.findByTestId('composer')).toBeTruthy();
		expect(screen.queryByTestId('pending-deletion-notice')).toBeNull();
		expect(screen.queryByTestId('deletion-locked-notice')).toBeNull();
	});
});
