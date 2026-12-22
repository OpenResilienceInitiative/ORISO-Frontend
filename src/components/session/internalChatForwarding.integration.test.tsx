// @vitest-environment oriso-jsdom
/**
 * FE#3071: in an internal chat as UserService returns it, the message menu
 * offers "Forward message"; in a conversation with an advice seeker it never does.
 */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { SessionItemComponent, TypingUser } from './SessionItemComponent';
import {
	ActiveSessionContext,
	NotificationsContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from './sessionHelpers';
import { buildExtendedSession } from '../../globalState/helpers/stateHelpers';
import { listedInternalChat } from '../messageForward/internalChat.fixtures';

const ROOM_ID = '!session:matrix.example.org';
const COUNSELLOR_ID = '@counsellor1:matrix.example.org';

vi.hoisted(() => {
	Element.prototype.scrollTo = () => {};
});
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, values?: { name?: string; text?: string }) =>
			values?.name !== undefined
				? `${key}|${values.name}|${values.text ?? ''}`
				: key,
		i18n: { language: 'en' }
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
		getContact: (session: any) => session?.user ?? null,
		useTenant: () => ({}),
		useConsultingType: () => null,
		NOTIFICATION_TYPE_INFO: 'INFO',
		NotificationsContext: ReactModule.createContext({
			addEventNotification: () => {}
		}),
		UserDataContext: ReactModule.createContext(null),
		SessionTypeContext: ReactModule.createContext(null),
		ActiveSessionContext: ReactModule.createContext(null),
		LocaleContext: ReactModule.createContext({ locale: 'en' })
	};
});

vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({ matrixClientService: undefined })
}));
vi.mock('../../globalState/provider/LegalLinksProvider', async () => {
	const ReactModule = await import('react');
	return { LegalLinksContext: ReactModule.createContext([]) };
});

vi.mock('../messageSubmitInterface/messageSubmitInterfaceComponent', () => ({
	MessageSubmitInterfaceComponent: () => null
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
	MessageItemComponent: ({ onForward }: { onForward?: () => void }) => (
		<span data-testid="row" data-forward={String(Boolean(onForward))} />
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

const chat = (activeSession: any) => (
	<MemoryRouter>
		<NotificationsContext.Provider
			value={{ addEventNotification: vi.fn() } as any}
		>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: 'counsellor-1',
							userName: 'counsellor1',
							grantedAuthorities: [
								'AUTHORIZATION_CONSULTANT_DEFAULT'
							],
							userRoles: ['CONSULTANT']
						},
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
								activeSession,
								reloadActiveSession: vi.fn()
							} as any
						}
					>
						<SessionItemComponent
							typingUsers={[] as TypingUser[]}
							bannedUsers={[]}
							messages={[message]}
							hasUserInitiatedStopOrLeaveRequest={{
								current: false
							}}
						/>
					</ActiveSessionContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</NotificationsContext.Provider>
	</MemoryRouter>
);

const message = {
	_id: '$1',
	message: 'Dienstplan: Montag tauschen wir.',
	userId: COUNSELLOR_ID,
	displayName: 'Someone',
	username: 'someone',
	messageTime: '1',
	t: null
} as any;

const forwardOffered = async (activeSession: any) => {
	await act(async () => {
		render(chat(activeSession));
	});
	return screen.getByTestId('row').dataset.forward;
};

describe('forwarding in the message menu', () => {
	afterEach(cleanup);

	it('is offered in an internal chat with its technical session', async () => {
		expect(
			await forwardOffered(
				buildExtendedSession(
					listedInternalChat(1, ROOM_ID, 'Team Nord')
				)
			)
		).toBe('true');
	});

	it('is not offered in a conversation with an advice seeker', async () => {
		const { session } = listedInternalChat(1, ROOM_ID, 'Team Nord');
		expect(
			await forwardOffered(
				buildExtendedSession({
					session: {
						...session!,
						conversationType: 'AGENCY_COUNSELLING',
						askerMatrixUserId: '@seeker:matrix.example.org'
					},
					user: { username: 'robbe_aven_9676', sessionData: {} }
				})
			)
		).toBe('false');
	});
});
