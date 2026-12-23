/**
 * ORISO-Frontend#2974: the whole conversation after the access of a
 * direct-link guest expired. Real composition (SessionStream →
 * SessionItemComponent) with synthetic HTTP and Matrix SDK.
 */
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { MatrixEvent, SyncState } from 'matrix-js-sdk';
import { SessionStream } from './SessionStream';
import { SESSION_LIST_TYPES } from './sessionHelpers';
import {
	ActiveSessionContext,
	UserDataContext,
	SessionTypeContext,
	buildExtendedSession
} from '../../globalState';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { setMatrixClientServiceRef } from '../../services/matrixClientRegistry';
import { ChatStageProviders } from '../chatStage/__storybook__/ChatStageProviders';
import {
	stageSession,
	counsellorUserData
} from '../chatStage/__storybook__/chatStageFixtures';
import type { ListItemInterface } from '../../globalState/interfaces';

const SESSION_ID = 4711;
const ROOM = '!guest-access-expired:storybook.invalid';
const GUEST = '@guest:storybook.invalid';
const ME = '@consultant:storybook.invalid';

const guestSession = (expired: boolean) => {
	const original = stageSession();
	return buildExtendedSession({
		user: {
			...original.user,
			deleted: expired,
			temporaryAccount: { deleted: expired }
		},
		// The stage's counsellor owns the case.
		consultant: {
			id: counsellorUserData.userId,
			firstName: counsellorUserData.firstName,
			lastName: counsellorUserData.lastName
		},
		session: {
			...original.item,
			id: SESSION_ID,
			status: 2,
			supervision: undefined,
			matrixRoomId: ROOM,
			askerMatrixUserId: GUEST
		}
	} as unknown as ListItemInterface);
};

const message = (
	id: string,
	sender: string,
	body: string,
	minutesAgo: number
) =>
	new MatrixEvent({
		event_id: id,
		room_id: ROOM,
		sender,
		type: 'm.room.message',
		origin_server_ts: Date.now() - minutesAgo * 60_000,
		content: { msgtype: 'm.text', body }
	});
const timeline = [
	message(
		'$1',
		GUEST,
		'Guten Tag, ich habe Ihren Link bekommen und eine Frage zu meiner Miete.',
		30
	),
	message('$2', ME, 'Guten Tag, schön, dass Sie da sind.', 28),
	message('$3', GUEST, 'Danke, das hilft mir weiter.', 20)
];
const room = {
	roomId: ROOM,
	timeline,
	getMyMembership: () => 'join',
	getMembers: () => [],
	getJoinedMembers: () => [],
	getMember: () => null,
	getLiveTimeline: () => ({
		getEvents: () => timeline,
		getPaginationToken: () => null
	}),
	currentState: { getStateEvents: () => null, maySendEvent: () => true },
	getUnreadNotificationCount: () => 0
};
const client = {
	getRoom: (id: string) => (id === ROOM ? room : null),
	getRooms: () => [room],
	getUserId: () => ME,
	getSyncState: () => SyncState.Prepared,
	getAccountData: () => null,
	setAccountData: async () => {},
	on: () => {},
	off: () => {},
	addListener: () => {},
	removeListener: () => {}
};
const matrix = {
	getClient: () => client,
	getRoom: client.getRoom,
	getRoomMessages: (id: string) => client.getRoom(id)?.timeline ?? [],
	onClientChange: () => () => {},
	waitUntilReady: async () => {},
	sendTyping: async () => {}
} as any;

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'Content-Type': 'application/json' }
	});

function GuestConversation({ expired }: { expired: boolean }) {
	const activeSession = React.useMemo(() => guestSession(expired), [expired]);
	React.useLayoutEffect(() => {
		const previous = window.fetch;
		setMatrixClientServiceRef(matrix);
		window.fetch = async (input, init) => {
			const url = input instanceof Request ? input.url : String(input);
			if (/\/sessions\/room\/4711/.test(url))
				return json({
					sessions: [
						{
							user: activeSession.user,
							consultant: activeSession.consultant,
							session: activeSession.item
						}
					]
				});
			if (/\/supervisors$/.test(url) || /\/consultants(?:\?|$)/.test(url))
				return json([]);
			if (
				/\/team-discussion/.test(url) ||
				/\/matrix\/sync\/register\/4711$/.test(url)
			)
				return new Response(null, { status: 204 });
			return previous(input, init);
		};
		return () => {
			window.fetch = previous;
			setMatrixClientServiceRef(null);
		};
	}, [activeSession]);
	const user = { ...counsellorUserData, agencies: [{ id: 1 }] } as any;
	return (
		<ChatStageProviders activeSession={activeSession}>
			<UserDataContext.Provider
				value={{
					userData: user,
					setUserData: () => {},
					reloadUserData: async () => user
				}}
			>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: '/sessions/consultant/sessionView'
					}}
				>
					<ActiveSessionContext.Provider
						value={{
							activeSession,
							reloadActiveSession: () => {},
							readActiveSession: () => {}
						}}
					>
						<MatrixClientContext.Provider
							value={{
								matrixClientService: matrix,
								setMatrixClientService: () => {}
							}}
						>
							<main
								style={{
									height: 'calc(100vh - 40px)',
									minHeight: 480,
									display: 'flex',
									flexDirection: 'column',
									padding: 12
								}}
							>
								<SessionStream
									readonly={false}
									bannedUsers={[]}
									checkMutedUserForThisSession={() => {}}
								/>
							</main>
						</MatrixClientContext.Provider>
					</ActiveSessionContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</ChatStageProviders>
	);
}

const meta = {
	title: 'Organisms/Session/GuestAccessExpired',
	component: GuestConversation,
	parameters: { layout: 'fullscreen' },
	args: { expired: true }
} satisfies Meta<typeof GuestConversation>;
export default meta;
type Story = StoryObj<typeof meta>;

const composer = (root: ParentNode) =>
	root.querySelector('[contenteditable="true"]');
const notice = (root: ParentNode) =>
	root.querySelector('[data-cy="guest-access-expired-notice"]');

const readableButLocked: NonNullable<Story['play']> = async ({
	canvas,
	canvasElement
}) => {
	await expect(
		await canvas.findByText(/Danke, das hilft mir weiter/)
	).toBeVisible();
	await waitFor(() => expect(notice(canvasElement)).toBeVisible());
	await expect(composer(canvasElement)).toBeNull();
};

export const Expired: Story = {
	globals: { viewport: { value: 'desktop1280' } },
	play: readableButLocked
};

export const ExpiredPhone: Story = {
	globals: { viewport: { value: 'phone390' } },
	play: readableButLocked
};

/** The counter-example: while the guest reads along, the composer is there. */
export const Running: Story = {
	args: { expired: false },
	globals: { viewport: { value: 'desktop1280' } },
	play: async ({ canvasElement }) => {
		await waitFor(() => expect(composer(canvasElement)).not.toBeNull(), {
			timeout: 8000
		});
		await expect(notice(canvasElement)).toBeNull();
	}
};
