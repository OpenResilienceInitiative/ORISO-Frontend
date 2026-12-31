/**
 * ORISO-Frontend#3187: the server refuses a text message. The "Sending message
 * failed" card with its retry appears where the text was written. Real
 * composition (SessionStream → SessionItemComponent → composer) with synthetic
 * HTTP and Matrix SDK; only the Matrix send answers 403.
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
const ROOM = '!refused-text:storybook.invalid';
const ASKER = '@asker:storybook.invalid';
const ME = '@consultant:storybook.invalid';
const CASE = `/sessions/consultant/sessionView/${ROOM}/${SESSION_ID}`;

const activeSession = (() => {
	const original = stageSession();
	return buildExtendedSession({
		user: original.user,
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
			askerMatrixUserId: ASKER
		}
	} as unknown as ListItemInterface);
})();

const LINES = [
	'Guten Tag, ich habe eine Frage zu meiner Miete.',
	'Guten Tag, schön, dass Sie schreiben. Worum geht es genau?',
	'Die Nebenkosten sind viel höher als im letzten Jahr.',
	'Haben Sie die Abrechnung schon vor sich liegen?',
	'Ja, sie kam letzte Woche mit der Post.',
	'Dann schauen wir sie uns am besten gemeinsam an.',
	'Das wäre gut. Haben Sie nächste Woche Zeit?'
];
// Longer than the pane, so the card would land below the visible part.
const timeline = [...LINES, ...LINES].map(
	(body, index, all) =>
		new MatrixEvent({
			event_id: `$${index}`,
			room_id: ROOM,
			sender: (index % LINES.length) % 2 === 0 ? ASKER : ME,
			type: 'm.room.message',
			origin_server_ts: Date.now() - (all.length - index) * 60_000,
			content: { msgtype: 'm.text', body }
		})
);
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
	sendTyping: async () => {},
	sendMessage: async () => {
		throw Object.assign(new Error('Forbidden'), {
			errcode: 'M_FORBIDDEN',
			httpStatus: 403
		});
	}
} as any;

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'Content-Type': 'application/json' }
	});

function RefusingConversation() {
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
				// The refused send is reported like any client error.
				/\/service\/error-reports$/.test(url) ||
				/\/matrix\/sync\/register\/4711$/.test(url)
			)
				return new Response(null, { status: 204 });
			return previous(input, init);
		};
		return () => {
			window.fetch = previous;
			setMatrixClientServiceRef(null);
		};
	}, []);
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
	title: 'Organisms/Session/RefusedText',
	component: RefusingConversation,
	parameters: { layout: 'fullscreen', router: { initialPath: CASE } }
} satisfies Meta<typeof RefusingConversation>;
export default meta;
type Story = StoryObj<typeof meta>;

const MAIN_PANE = '.chatStage__mainPane';
const SIDE_PANE = '.chatStage__panel';
const sendRefusedTextIn =
	(pane: string, otherPane: string): NonNullable<Story['play']> =>
	async ({ canvasElement, userEvent }) => {
		const inPane = <T extends HTMLElement>(selector: string) =>
			canvasElement.querySelector<T>(`${pane} ${selector}`);
		const shown = (selector: string) =>
			waitFor(() => expect(inPane(selector)).not.toBeNull(), {
				timeout: 10000
			});
		const input = '[contenteditable="true"]';
		const send = 'button[aria-label="Nachricht senden"]';
		const retry = '.messageItem__sendFailedRetry';
		await shown('.messageItem');
		await shown(input);
		await userEvent.click(inPane(input)!);
		await userEvent.keyboard('Bis Dienstag um 10 Uhr');
		await waitFor(() => expect(inPane(send)).toBeEnabled());
		await userEvent.click(inPane(send)!);

		await shown(retry);
		await expect(
			canvasElement.querySelector(`${otherPane} ${retry}`)
		).toBeNull();
		// In view: above the composer, not below the fold.
		await waitFor(
			() =>
				expect(
					inPane(retry)!.getBoundingClientRect().bottom
				).toBeLessThan(
					inPane('.messageSubmit__wrapper')!.getBoundingClientRect()
						.top
				),
			{ timeout: 5000 }
		);
	};

export const MainChat: Story = {
	globals: { viewport: { value: 'desktop1280' } },
	play: sendRefusedTextIn(MAIN_PANE, SIDE_PANE)
};

export const MainChatPhone: Story = {
	globals: { viewport: { value: 'phone390' } },
	play: sendRefusedTextIn(MAIN_PANE, SIDE_PANE)
};

export const Thread: Story = {
	parameters: { router: { initialPath: `${CASE}?channel=thread:%240` } },
	globals: { viewport: { value: 'desktop1280' } },
	play: sendRefusedTextIn(SIDE_PANE, MAIN_PANE)
};
