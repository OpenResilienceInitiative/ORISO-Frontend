// @vitest-environment oriso-jsdom

import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import englishCatalogue from '../../../resources/i18n/en/common.json';
import { UserDataContext } from '../../../globalState';
import { MatrixClientContext } from '../../../globalState/context/MatrixClientContext';
import { callManager } from '../../../services/CallManager';
import { GroupCallWidget } from '../GroupCallWidget';
import {
	FAKE_CALL_ID,
	FAKE_CALLER_USER_ID,
	FAKE_ELEMENT_CALL_ROOM_ID,
	FAKE_SIGNAL_ROOM_ID,
	makeFakeMatrixClientService,
	resetCallManager,
	seedIncomingElementCall
} from './groupCallHarness';

const sessionRooms = vi.hoisted(() => ({ byRoomIds: vi.fn() }));

vi.mock('../../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: sessionRooms.byRoomIds
}));

const ASSIGNED_COUNSELLOR_ID = 'c-1';

const conversationWith = (consultantMatrixUserId: string) => ({
	sessions: [
		{
			session: {
				id: 344,
				matrixRoomId: FAKE_SIGNAL_ROOM_ID,
				askerMatrixUserId: '@asker:matrix.storybook.test',
				consultantMatrixUserId
			},
			consultant: {
				consultantId: 'c-1',
				username: 'bart_getme_2fa',
				displayName: 'Bart Simpson',
				absent: false,
				absenceMessage: '',
				id: ASSIGNED_COUNSELLOR_ID
			},
			user: { username: 'asker', sessionData: {} }
		}
	]
});

const testI18n = createInstance();

const renderIncoming = () =>
	render(
		<I18nextProvider i18n={testI18n}>
			<MatrixClientContext.Provider
				value={{
					matrixClientService:
						makeFakeMatrixClientService('incoming'),
					setMatrixClientService: () => {}
				}}
			>
				<GroupCallWidget />
			</MatrixClientContext.Provider>
		</I18nextProvider>
	);

/** The caller's room profile holds their login, as Matrix registers it. */
const renderRingingWithLogin = (
	authority: string,
	isGroup: boolean,
	userId?: string
) => {
	resetCallManager();
	callManager.receiveCall(
		FAKE_ELEMENT_CALL_ROOM_ID,
		true,
		FAKE_CALL_ID,
		FAKE_CALLER_USER_ID,
		isGroup,
		FAKE_SIGNAL_ROOM_ID,
		true
	);
	const service = makeFakeMatrixClientService('incoming');
	const room = service.getClient()!.getRoom(FAKE_ELEMENT_CALL_ROOM_ID)!;
	room.getMember = () =>
		({ userId: FAKE_CALLER_USER_ID, rawDisplayName: 'Caller' }) as never;
	return render(
		<I18nextProvider i18n={testI18n}>
			<UserDataContext.Provider
				value={
					{
						userData: { grantedAuthorities: [authority], userId }
					} as unknown as React.ContextType<typeof UserDataContext>
				}
			>
				<MatrixClientContext.Provider
					value={{
						matrixClientService: service,
						setMatrixClientService: () => {}
					}}
				>
					<GroupCallWidget />
				</MatrixClientContext.Provider>
			</UserDataContext.Provider>
		</I18nextProvider>
	);
};

// #780: the incoming-call popup showed "G" and "Someone is calling…".
describe('GroupCallWidget incoming call', () => {
	beforeAll(async () => {
		await testI18n.use(initReactI18next).init({
			lng: 'en',
			fallbackLng: 'en',
			defaultNS: 'common',
			resources: { en: { common: englishCatalogue } },
			interpolation: { escapeValue: false }
		});
	});

	beforeEach(() => {
		sessionRooms.byRoomIds.mockReset();
		resetCallManager();
		seedIncomingElementCall();
	});

	afterEach(() => {
		cleanup();
		callManager.endCall(false);
	});

	it('names the caller and draws their avatar, as the session list does', async () => {
		sessionRooms.byRoomIds.mockResolvedValue(
			conversationWith(FAKE_CALLER_USER_ID)
		);

		renderIncoming();

		// The card in the call language (FE#1904), named by the caller.
		const card = await screen.findByRole('alertdialog', {
			name: 'Bart Simpson'
		});
		expect(sessionRooms.byRoomIds).toHaveBeenCalledWith(
			[FAKE_SIGNAL_ROOM_ID],
			expect.anything()
		);
		expect(card.querySelector('[data-testid="user-avatar"]')).toBeTruthy();
		expect(screen.queryByText('G')).toBeNull();
	});

	it('keeps the generic line, without a letter, for a caller who is not a party', async () => {
		sessionRooms.byRoomIds.mockResolvedValue(
			conversationWith('@somebody-else:matrix.storybook.test')
		);

		renderIncoming();

		await waitFor(() => expect(sessionRooms.byRoomIds).toHaveBeenCalled());
		expect(screen.getByText('Someone is calling…')).toBeTruthy();
		expect(screen.queryByText('G')).toBeNull();
		expect(screen.queryByText(/Bart Simpson/)).toBeNull();
	});

	// Dev, 23 Dec 2026: the login stood on the card for two seconds, until
	// the conversation was loaded.
	it.each([
		['an advice seeker', 'AUTHORIZATION_USER_DEFAULT', false],
		['a counsellor in a group', 'AUTHORIZATION_CONSULTANT_DEFAULT', true]
	])(
		'never shows %s the login of the calling counsellor',
		(_viewer, authority, isGroup) => {
			sessionRooms.byRoomIds.mockReturnValue(new Promise(() => {}));

			renderRingingWithLogin(authority, isGroup);

			expect(screen.getByText('Someone is calling…')).toBeTruthy();
			expect(screen.queryByText(/caller/i)).toBeNull();
		}
	);

	it('names a calling advice seeker by their User-ID before the conversation is loaded', () => {
		sessionRooms.byRoomIds.mockReturnValue(new Promise(() => {}));

		renderRingingWithLogin('AUTHORIZATION_CONSULTANT_DEFAULT', false);

		expect(screen.getByText(/Caller/)).toBeTruthy();
		expect(screen.queryByText('Someone is calling…')).toBeNull();
	});

	// FE#2584: the reply is a message in the advice seeker's own chat, where
	// only the assigned counsellor writes; a supervisor is rung there too.
	describe('quick replies', () => {
		const ring = (userId: string, isGroup = false) =>
			renderRingingWithLogin(
				'AUTHORIZATION_CONSULTANT_DEFAULT',
				isGroup,
				userId
			);
		const quickReply = () =>
			screen.queryByRole('button', { name: 'Quick reply' });

		it('are offered to the assigned counsellor', async () => {
			sessionRooms.byRoomIds.mockResolvedValue(
				conversationWith('@counsellor:matrix.storybook.test')
			);

			ring(ASSIGNED_COUNSELLOR_ID);

			await waitFor(() => expect(quickReply()).toBeTruthy());
		});

		it.each([
			['a supervisor', 'c-supervisor', false],
			['a group', ASSIGNED_COUNSELLOR_ID, true]
		])('are not offered to %s', async (_viewer, userId, isGroup) => {
			const answer = Promise.resolve(
				conversationWith('@counsellor:matrix.storybook.test')
			);
			sessionRooms.byRoomIds.mockReturnValue(answer);

			ring(userId, isGroup);
			await act(async () => {
				await answer;
			});

			expect(screen.getByRole('alertdialog')).toBeTruthy();
			expect(quickReply()).toBeNull();
		});

		it('are not offered before the conversation is known', () => {
			sessionRooms.byRoomIds.mockReturnValue(new Promise(() => {}));

			ring(ASSIGNED_COUNSELLOR_ID);

			expect(screen.getByRole('alertdialog')).toBeTruthy();
			expect(quickReply()).toBeNull();
		});
	});
});
