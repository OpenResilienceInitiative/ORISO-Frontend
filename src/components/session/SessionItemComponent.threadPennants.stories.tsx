/**
 * Threads as pennants in the case header (Frank, 2026-12-04): each thread
 * hangs as its own pennant after the topic and the team chat; the open
 * thread's pennant is pressed; what does not fit goes into "+n".
 *
 * Source-bound real composition (SessionStream → SessionItemComponent →
 * SessionHeader → ThreadPennants → SidePanel) with the team-chat story's
 * synthetic HTTP and Matrix SDK; the main room carries thread replies.
 */
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { MatrixEvent, SyncState } from 'matrix-js-sdk';
import { SessionStream } from './SessionStream';
import { SESSION_LIST_TYPES } from './sessionHelpers';
import {
	ActiveSessionContext,
	UserDataContext,
	SessionTypeContext,
	buildExtendedSession,
	ModalProvider
} from '../../globalState';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { setMatrixClientServiceRef } from '../../services/matrixClientRegistry';
import { invalidateTeamDiscussionCache } from '../../services/teamDiscussionCache';
import { ChatStageProviders } from '../chatStage/__storybook__/ChatStageProviders';
import {
	stageSession,
	counsellorUserData
} from '../chatStage/__storybook__/chatStageFixtures';
import { canonicalAgencySettings } from '../../test/fixtures/conversationPolicyFixtures';
import type { ListItemInterface } from '../../globalState/interfaces';
import type { AgencyConversationPolicy } from '../../globalState/interfaces/ConversationFeatureSettings';

const SESSION_ID = 4711;
const ROOM = '!enquiry-team-chat:storybook.invalid';
const TEAM_ROOM = '!enquiry-team-chat-team:storybook.invalid';
const PREVIEW = `/sessions/consultant/sessionPreview/${ROOM}/${SESSION_ID}`;

type Scenario =
	| 'off'
	| 'on'
	| 'closed'
	| 'agencyOff'
	| 'acceptedArchived'
	| 'acceptedOn';
const isAccepted = (scenario: Scenario) =>
	scenario === 'acceptedArchived' || scenario === 'acceptedOn';

const session = (status = 1) => {
	const original = stageSession();
	return buildExtendedSession({
		user: original.user,
		session: {
			...original.item,
			id: SESSION_ID,
			status,
			matrixRoomId: ROOM,
			conversationType: 'AGENCY_COUNSELLING',
			registrationType: 'REGISTERED',
			agencyId: 1,
			askerMatrixUserId: '@asker:storybook.invalid'
		}
	} as ListItemInterface);
};

const message = (
	id: string,
	roomId: string,
	sender: string,
	body: string,
	minutesAgo: number
) =>
	new MatrixEvent({
		event_id: id,
		room_id: roomId,
		sender,
		type: 'm.room.message',
		origin_server_ts: Date.now() - minutesAgo * 60_000,
		content: { msgtype: 'm.text', body }
	});

const roomOf = (roomId: string, events: MatrixEvent[]) => ({
	roomId,
	timeline: events,
	getMyMembership: () => 'join',
	getMembers: () => [],
	getJoinedMembers: () => [],
	getMember: () => null,
	getLiveTimeline: () => ({ getEvents: () => events }),
	currentState: { getStateEvents: () => null, maySendEvent: () => true },
	getUnreadNotificationCount: () => 0
});

const threadReply = (
	id: string,
	root: string,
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
		content: {
			'msgtype': 'm.text',
			body,
			'm.relates_to': {
				'rel_type': 'm.thread',
				'event_id': root,
				'is_falling_back': true,
				'm.in_reply_to': { event_id: root }
			}
		}
	});

const ASKER = '@asker:storybook.invalid';
const ME = '@consultant:storybook.invalid';
const ROOTS = [
	'Jetzt will ich endlich mal eine Anfrage stellen.',
	'Wie lange dauert der Antrag beim Jobcenter?',
	'Danke für den Termin gestern.',
	'Ich habe den Brief vom Vermieter fotografiert.',
	'Können wir über die Schulden sprechen?',
	'Meine Tochter hat wieder Probleme in der Schule.',
	'Kurze Frage zum Wohngeld.',
	'Das Formular ist angekommen.'
];
const mainEvents = ROOTS.slice(0, 8).flatMap((text, index) => {
	const root = `$root-${index + 1}`;
	const at = 200 - index * 20;
	return [
		message(root, ROOM, ASKER, text, at),
		threadReply(
			`$reply-${index + 1}a`,
			root,
			ME,
			'Gerne, erzählen Sie mehr.',
			at - 2
		),
		...(index % 2 === 0
			? [
					threadReply(
						`$reply-${index + 1}b`,
						root,
						ASKER,
						'Ok, mache ich.',
						at - 4
					)
				]
			: [])
	];
});
const mainRoom = roomOf(ROOM, [...mainEvents]);
const teamRoom = roomOf(TEAM_ROOM, [
	message(
		'$team-1',
		TEAM_ROOM,
		'@colleague:storybook.invalid',
		'Ich kenne die Einrichtung in der Nähe – soll ich übernehmen?',
		12
	)
]);
const rooms = [mainRoom, teamRoom];
const client = {
	getRoom: (id: string) => rooms.find(({ roomId }) => roomId === id) ?? null,
	getRooms: () => rooms,
	getUserId: () => '@consultant:storybook.invalid',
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
	sendTyping: async () => {}
} as any;

const initialStatus: Record<Scenario, 'NONE' | 'OPEN' | 'CLOSED' | 'ARCHIVED'> =
	{
		acceptedArchived: 'ARCHIVED',
		acceptedOn: 'OPEN',
		off: 'NONE',
		on: 'OPEN',
		closed: 'CLOSED',
		agencyOff: 'OPEN'
	};

function ThreadPennantsStory({
	scenario,
	threads = 8
}: {
	scenario: Scenario;
	threads?: number;
}) {
	mainRoom.timeline.splice(
		0,
		mainRoom.timeline.length,
		...mainEvents.filter((event) => {
			const id = event.getId() ?? '';
			const n = Number(id.replace(/^\$(root|reply)-(\d+).*$/, '$2'));
			return !n || n <= threads;
		})
	);
	const [activeSession] = React.useState(() =>
		session(isAccepted(scenario) ? 2 : 1)
	);
	const [calls, setCalls] = React.useState<string[]>([]);
	React.useLayoutEffect(() => {
		const previous = window.fetch;
		let status = initialStatus[scenario];
		invalidateTeamDiscussionCache(SESSION_ID);
		setMatrixClientServiceRef(matrix);
		const json = (body: unknown) =>
			new Response(JSON.stringify(body), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			});
		window.fetch = async (input, init) => {
			const url =
				typeof input === 'string'
					? input
					: input instanceof URL
						? input.href
						: input.url;
			const method =
				init?.method ??
				(input instanceof Request ? input.method : 'GET');
			if (/\/sessions\/4711\/team-discussion/.test(url)) {
				// The read-only join (US#1778) never creates or reopens.
				const isJoin = /\/team-discussion\/join/.test(url);
				setCalls((list) => [...list, isJoin ? 'JOIN' : method]);
				if (scenario === 'agencyOff') {
					return new Response(null, { status: 403 });
				}
				if (method === 'POST' && !isJoin) status = 'OPEN';
				if (method === 'DELETE') {
					status = 'CLOSED';
					return new Response(null, { status: 204 });
				}
				return status === 'NONE'
					? new Response(null, { status: 204 })
					: json({ matrixRoomId: TEAM_ROOM, status });
			}
			if (/\/sessions\/room\/4711/.test(url))
				return json({
					sessions: [
						{
							user: activeSession.user,
							session: activeSession.item
						}
					]
				});
			if (/\/supervisors$/.test(url) || /\/consultants(?:\?|$)/.test(url))
				return json([]);
			if (/\/matrix\/sync\/register\/4711$/.test(url))
				return new Response(null, { status: 204 });
			return previous(input, init);
		};
		return () => {
			window.fetch = previous;
			setMatrixClientServiceRef(null);
			invalidateTeamDiscussionCache(SESSION_ID);
		};
	}, [activeSession, scenario]);
	// The Beratungsstelle's answer, as `useSessionAgencyPolicy` hands it to
	// the open conversation (AgencyService#389 serves the team-chat policy).
	const agencyFeaturePolicy: AgencyConversationPolicy = {
		agencyId: 1,
		state: 'ready',
		settings: canonicalAgencySettings({
			featureTeamDiscussionEnabled: scenario !== 'agencyOff',
			// "Team-Chat nach Annahme": off by default (ADR-016 archive).
			featureTeamDiscussionAfterAcceptEnabled: scenario === 'acceptedOn'
		})
	};
	const user = { ...counsellorUserData, agencies: [{ id: 1 }] };
	return (
		<ModalProvider>
			<ChatStageProviders activeSession={activeSession}>
				<UserDataContext.Provider
					value={{
						userData: user as any,
						setUserData: () => {},
						reloadUserData: async () => user as any
					}}
				>
					<SessionTypeContext.Provider
						value={{
							type: isAccepted(scenario)
								? SESSION_LIST_TYPES.MY_SESSION
								: SESSION_LIST_TYPES.ENQUIRY,
							path: isAccepted(scenario)
								? '/sessions/consultant/sessionView'
								: '/sessions/consultant/sessionPreview'
						}}
					>
						<ActiveSessionContext.Provider
							value={
								{
									activeSession,
									agencyFeaturePolicy,
									reloadActiveSession: () => {},
									readActiveSession: () => {}
								} as any
							}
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
									<output hidden data-testid="team-calls">
										{calls.join(',')}
									</output>
								</main>
							</MatrixClientContext.Provider>
						</ActiveSessionContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
				<div id="overlay" />
			</ChatStageProviders>
		</ModalProvider>
	);
}

const meta = {
	title: 'Organisms/Session/ThreadPennants',
	component: ThreadPennantsStory,
	parameters: { layout: 'fullscreen' },
	args: { scenario: 'on', threads: 8 }
} satisfies Meta<typeof ThreadPennantsStory>;
export default meta;
type Story = StoryObj<typeof meta>;

const withThread = (n: number) => `${PREVIEW}?channel=thread:%24root-${n}`;

/** In the row plus behind "+n": every thread is reachable. */
const reachableThreads = (root: ParentNode) => {
	const shown = root.querySelectorAll(
		'[data-cy="session-header-thread-pennant"]'
	).length;
	const more = byCy(root, 'session-header-thread-more');
	const behind = more ? Number(more.textContent?.replace(/\D/g, '')) : 0;
	return shown + behind;
};

/** Three threads, the second open: its pennant is pressed and shown. */
export const ThreeThreadsDesktop: Story = {
	args: { threads: 3 },
	parameters: { router: { initialPath: withThread(2) } },
	globals: { viewport: { value: 'desktop1280', isRotated: false } },
	play: async ({ canvasElement }) => {
		await waitFor(
			() => {
				expect(reachableThreads(canvasElement)).toBe(3);
				expect(
					canvasElement.querySelector(
						'[data-thread-root="$root-2"][aria-pressed="true"]'
					)
				).not.toBeNull();
			},
			{ timeout: 8000 }
		);
	}
};

/**
 * Eight threads on the tablet (phone layout: an open thread takes the whole
 * card, so none is open here): the row fills, the rest go into "+n".
 */
export const EightThreadsTablet: Story = {
	args: { scenario: 'off' },
	parameters: { router: { initialPath: PREVIEW } },
	globals: { viewport: { value: 'tablet820', isRotated: false } },
	play: async ({ canvasElement }) => {
		await waitFor(() => expect(reachableThreads(canvasElement)).toBe(8), {
			timeout: 8000
		});
	}
};

/** Eight threads on the phone: bubble and count, the rest in "+n". */
export const EightThreadsPhone: Story = {
	args: { scenario: 'off' },
	parameters: { router: { initialPath: PREVIEW } },
	globals: { viewport: { value: 'phone390', isRotated: false } },
	play: async ({ canvasElement }) => {
		await waitFor(() => expect(reachableThreads(canvasElement)).toBe(8), {
			timeout: 8000
		});
		// Eight threads never fit at 390 px: the "+n" must be there.
		const more = await waitFor(() => {
			const button = byCy(canvasElement, 'session-header-thread-more');
			if (!button) throw new Error('"+n" pennant missing at 390 px');
			return button;
		});
		await userEvent.click(more);
		await expect(more).toHaveAttribute('aria-expanded', 'true');
		await expect(
			within(canvasElement).getAllByRole('menuitem').length
		).toBeGreaterThan(0);
	}
};

const byCy = (root: ParentNode, cy: string) =>
	root.querySelector<HTMLElement>(`[data-cy="${cy}"]`);

/** Eight threads on the phone in dark mode (the overflow menu open). */
export const EightThreadsPhoneDark: Story = {
	...EightThreadsPhone,
	globals: {
		viewport: { value: 'phone390', isRotated: false },
		scheme: 'dark'
	}
};
