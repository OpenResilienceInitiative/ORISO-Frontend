// @vitest-environment oriso-jsdom
/**
 * ORISO-Frontend#2974: the counsellor on the case still reads what was
 * discussed with a supervisor who is gone. Read-only, and never the advice
 * seeker, whatever the address bar says.
 */
import React from 'react';
import {
	act,
	cleanup,
	configure,
	render,
	screen,
	within
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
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
	MessageItemComponent: ({ _id }: any) => (
		<p data-cy="message" data-message-id={_id}>
			{_id}
		</p>
	)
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
		markRoomAsRead: vi.fn(() => Promise.resolve()),
		onMatrixTimeline: () => null,
		onMatrixRedaction: () => null,
		onMatrixRoomLifecycle: () => null,
		getMatrixRoom: () => null,
		getMyMatrixRoomMembership: () => 'join',
		getMatrixRoomMessages: () => [],
		getMatrixRoomHistoryState: () => ({ hasMoreOnServer: false })
	}
}));
vi.mock('../../api/apiGetSessionSupervisors', () => ({
	apiGetSessionSupervisors: vi.fn(() => Promise.resolve([]))
}));
const apiGetSupervisionHistory = vi.hoisted(() => vi.fn());
vi.mock('../../api/apiGetSupervisionHistory', async (original) => ({
	...(await original<object>()),
	apiGetSupervisionHistory
}));
vi.mock('./roomTimeline', () => ({
	buildRoomTimeline: (_events: unknown, rid: string) => [
		{ _id: 'old-advice', rid, userId: '@gone:example', message: 'x' }
	]
}));
vi.mock('../../hooks/useMatrixRoomVersion', () => ({
	useMatrixRoomVersion: () => 0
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

const renderSession = (
	userData: any,
	session: any = activeSession,
	entry = '/?channel=supervision-history'
) =>
	render(
		<MemoryRouter initialEntries={[entry]}>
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
								caseHandoverStatus={null}
								onCaseHandoverStatusChange={vi.fn()}
							/>
						</ActiveSessionContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</NotificationsContext.Provider>
		</MemoryRouter>
	);

const askerUserData = {
	userId: 'seeker-1',
	userName: 'seeker',
	grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'],
	userRoles: ['USER']
} as any;

describe('SessionItemComponent — ended supervision (FE#2974)', () => {
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('shows the counsellor the kept messages without anything to write with', async () => {
		apiGetSupervisionHistory.mockResolvedValue([
			{ matrixRoomId: '!ended:matrix.example.org' }
		]);
		renderSession(counsellorUserData);

		const panel = await screen.findByTestId('stage-panel');
		expect(apiGetSupervisionHistory).toHaveBeenCalledWith(SESSION_ID);
		expect(panel.textContent).toContain('supervision.history.title');
		expect(panel.textContent).toContain('supervision.history.notice.text');
		expect(within(panel).getByTestId('message').textContent).toBe(
			'old-advice'
		);
		expect(within(panel).queryByTestId('composer')).toBeNull();
	});

	it('jumps to the linked message once the history has loaded', async () => {
		const scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		let answer: (rooms: object[]) => void = () => {};
		apiGetSupervisionHistory.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		renderSession(
			counsellorUserData,
			activeSession,
			'/?channel=supervision-history&at=old-advice'
		);
		await act(async () => {});
		expect(scrollIntoView).not.toHaveBeenCalled();

		await act(async () =>
			answer([{ matrixRoomId: '!ended:matrix.example.org' }])
		);

		await screen.findByTestId('stage-panel');
		expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
	});

	it('never asks for or shows it to the advice seeker', async () => {
		renderSession(askerUserData);

		await act(async () => {});
		expect(apiGetSupervisionHistory).not.toHaveBeenCalled();
		expect(screen.queryByTestId('stage-panel')).toBeNull();
		expect(screen.queryByText('old-advice')).toBeNull();
	});

	it('never asks for it in a group chat', async () => {
		renderSession(counsellorUserData, {
			...activeSession,
			isGroup: true,
			isSession: false
		});

		await act(async () => {});
		expect(apiGetSupervisionHistory).not.toHaveBeenCalled();
		expect(screen.queryByTestId('stage-panel')).toBeNull();
	});
});
