/** Source-bound real session composition; synthetic HTTP and Matrix SDK ports. */
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { MatrixEvent, SyncState } from 'matrix-js-sdk';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import { AuthenticatedBuildIdentityBoundary } from '../app/BuildIdentity';
import { KeyBackupRecoveryBoundary } from '../E2EEncryptionSupportBanner/KeyBackupRecoveryPrompt';
import {
	clearRecoveryRuntimeState,
	setRecoveryRuntimeStatus
} from '../../services/recoveryReminderState';
import '../app/authenticatedApp.styles.scss';

const ROOM = '!enquiry-rejection:storybook.invalid';
const TEAM_ROOM = '!enquiry-rejection-team:storybook.invalid';
const sessionFor = (status: number) => {
	const original = stageSession();
	return buildExtendedSession({
		user: original.user,
		session: {
			...original.item,
			id: 4711,
			status,
			matrixRoomId: ROOM,
			conversationType: 'AGENCY_COUNSELLING',
			registrationType: 'REGISTERED',
			agencyId: 1,
			askerMatrixUserId: '@asker:storybook.invalid'
		}
	} as ListItemInterface);
};
const timeline = [
	new MatrixEvent({
		event_id: '$original',
		room_id: ROOM,
		sender: '@asker:storybook.invalid',
		type: 'm.room.message',
		origin_server_ts: Date.now(),
		content: {
			msgtype: 'm.text',
			body: 'Ich habe eine Anfrage eingereicht und möchte den bisherigen Verlauf weiter lesen können.'
		}
	})
];
/** Dev test 2 Dec 2026: an enquiry long enough to fill a phone screen. */
const longHistory = [
	'Guten Tag, ich weiß gar nicht genau, wo ich anfangen soll. Ich habe letzte Woche eine Mahnung bekommen und seitdem schlafe ich schlecht.',
	'Entschuldigung, zu früh abgeschickt. Es geht um meinen Stromanbieter: Die wollen eine Nachzahlung von 847,30 € für das letzte Jahr.',
	'Was ich schon versucht habe: den Brief dreimal gelesen und meine Schwester gefragt. Können Sie mir sagen, was ich als Nächstes tun soll?'
].map(
	(body, index) =>
		new MatrixEvent({
			event_id: `$history-${index}`,
			room_id: ROOM,
			sender: '@asker:storybook.invalid',
			type: 'm.room.message',
			origin_server_ts: Date.now() - (3 - index) * 60_000,
			content: { msgtype: 'm.text', body }
		})
);
/** Events the server still holds before the synced window. */
const olderHistory: MatrixEvent[] = [];
const withLongHistory = () => {
	timeline.unshift(...longHistory);
	return () => {
		timeline.splice(0, longHistory.length);
	};
};
const room = {
	roomId: ROOM,
	timeline,
	getMyMembership: () => 'join',
	getMembers: () => [],
	getJoinedMembers: () => [],
	getMember: () => null,
	getLiveTimeline: () => ({
		getEvents: () => timeline,
		getPaginationToken: () => (olderHistory.length ? 'older' : null)
	}),
	currentState: { getStateEvents: () => null, maySendEvent: () => true },
	getUnreadNotificationCount: () => 0
};
const teamRoom = {
	...room,
	roomId: TEAM_ROOM,
	timeline: [],
	getLiveTimeline: () => ({ getEvents: () => [] })
};
const rooms = [room, teamRoom];
const client = {
	getRoom: (id: string) => rooms.find(({ roomId }) => roomId === id) ?? null,
	scrollback: async (target: typeof room) => {
		if (target === room) timeline.unshift(...olderHistory.splice(0));
		return target;
	},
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
	waitUntilReady: async () => {},
	sendTyping: async () => {}
} as any;
type Scenario =
	| 'actions'
	| 'team-actions'
	| 'confirmation'
	| 'pending'
	| 'incomplete'
	| 'confirmed'
	| 'history';
/** The authenticated app's build identity and recovery notice, as in `AuthenticatedApp`. */
const AppShell = ({
	enabled,
	children
}: React.PropsWithChildren<{ enabled: boolean }>) =>
	enabled ? (
		<AuthenticatedBuildIdentityBoundary>
			<KeyBackupRecoveryBoundary>{children}</KeyBackupRecoveryBoundary>
		</AuthenticatedBuildIdentityBoundary>
	) : (
		<>{children}</>
	);
function EnquiryRejectionStory({
	scenario,
	shell = false
}: {
	scenario: Scenario;
	/** The app shell's build identity and recovery notice around the chat. */
	shell?: boolean;
}) {
	const { t } = useTranslation();
	const history = scenario === 'history';
	const [session, setSession] = React.useState(() =>
		sessionFor(history ? 5 : 1)
	);
	const statusRef = React.useRef(history ? 5 : 1);
	const requests = React.useRef(0);
	const [requestCount, setRequestCount] = React.useState(0);
	const [teamLookupCount, setTeamLookupCount] = React.useState(0);
	const { pathname } = useLocation();
	React.useLayoutEffect(() => {
		const previous = window.fetch;
		let teamCreated = false;
		setMatrixClientServiceRef(matrix);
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
			if (/\/sessions\/4711\/rejection$/.test(url)) {
				if (method !== 'POST')
					throw new Error('The synthetic command must use POST');
				requests.current += 1;
				setRequestCount(requests.current);
				statusRef.current = 5;
				if (scenario === 'pending')
					return new Promise<Response>(() => {});
				if (scenario === 'incomplete' && requests.current === 1)
					return new Response(null, { status: 503 });
				return new Response(null, { status: 204 });
			}
			const json = (body: unknown) =>
				new Response(JSON.stringify(body), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				});
			if (/\/sessions\/room\/4711/.test(url))
				return json({
					sessions: [
						{
							user: sessionFor(statusRef.current).user,
							session: sessionFor(statusRef.current).item
						}
					]
				});
			if (/\/supervisors$/.test(url) || /\/consultants(?:\?|$)/.test(url))
				return json([]);
			if (/\/team-discussion/.test(url)) {
				setTeamLookupCount((count) => count + 1);
				if (scenario === 'team-actions' && method === 'POST') {
					teamCreated = true;
				}
				return teamCreated
					? json({ matrixRoomId: TEAM_ROOM, status: 'OPEN' })
					: new Response(null, { status: 204 });
			}
			// #1338: opening the session registers its room for the sync listener.
			if (/\/matrix\/sync\/register\/4711$/.test(url))
				return new Response(null, { status: 204 });
			return previous(input, init);
		};
		return () => {
			window.fetch = previous;
			setMatrixClientServiceRef(null);
		};
	}, [scenario]); // Session state is served through statusRef, independent of renders.
	const user = history
		? {
				...counsellorUserData,
				userId: 'asker',
				grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'],
				userRoles: ['USER']
			}
		: { ...counsellorUserData, agencies: [{ id: 1 }] };
	return (
		<ChatStageProviders activeSession={session}>
			<UserDataContext.Provider
				value={{
					userData: user as any,
					setUserData: () => {},
					reloadUserData: async () => user as any
				}}
			>
				<SessionTypeContext.Provider
					value={{
						type: history
							? SESSION_LIST_TYPES.MY_SESSION
							: SESSION_LIST_TYPES.ENQUIRY,
						path: '/sessions/consultant/sessionPreview'
					}}
				>
					<ActiveSessionContext.Provider
						value={{
							activeSession: session,
							reloadActiveSession: () =>
								setSession(sessionFor(statusRef.current)),
							readActiveSession: () => {}
						}}
					>
						<MatrixClientContext.Provider
							value={{
								matrixClientService: matrix,
								setMatrixClientService: () => {}
							}}
						>
							<AppShell enabled={shell}>
								<main
									style={{
										height: 'calc(100vh - 40px)',
										minHeight: 400,
										display: 'flex',
										flexDirection: 'column',
										padding: 12
									}}
								>
									<SessionStream
										readonly={history}
										bannedUsers={[]}
										checkMutedUserForThisSession={() => {}}
									/>
									<output
										hidden
										data-testid="team-lookup-proof"
									>
										{teamLookupCount}
									</output>
									{scenario !== 'actions' &&
										scenario !== 'team-actions' && (
											<output data-testid="rejection-proof">
												{requestCount}:{pathname}
											</output>
										)}
									{pathname ===
										'/sessions/consultant/sessionPreview' &&
										requestCount > 0 && (
											<p role="status">
												{t('enquiry.rejection.closed')}
											</p>
										)}
								</main>
							</AppShell>
						</MatrixClientContext.Provider>
					</ActiveSessionContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</ChatStageProviders>
	);
}
const meta = {
	title: 'Organisms/Session/EnquiryRejection',
	component: EnquiryRejectionStory,
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Actual SessionStream, AcceptAssign, header, menu and shared confirmation dialog. Synthetic no-body POST and Matrix SDK history only. Local source proof; this is not deployed or remote Matrix closure acceptance.'
			}
		}
	}
} satisfies Meta<typeof EnquiryRejectionStory>;
export default meta;
type Story = StoryObj<typeof meta>;
const openConfirmation: NonNullable<Story['play']> = async ({
	canvasElement
}) => {
	const canvas = within(canvasElement);
	const document = within(canvasElement.ownerDocument.body);
	await userEvent.click(
		await canvas.findByRole('button', {
			name: /Anfrage ablehnen|Decline request|Refuser la demande|Отклонить запрос|Talebi reddet|ሕቶ ንጸግ/
		})
	);
	await waitFor(() => expect(document.getByRole('dialog')).toBeVisible());
	await expect(
		document.getByRole('dialog').querySelector('textarea')
	).toBeNull();
};
export const AvailableActions: Story = {
	args: { scenario: 'actions' },
	globals: { viewport: { value: 'phone390' } },
	play: async ({ canvas }) => {
		const accept = await canvas.findByRole('button', {
			name: /Anfrage annehmen|Accept request/
		});
		const decline = canvas.getByRole('button', {
			name: /Anfrage ablehnen|Decline request/
		});
		const acceptBounds = accept.getBoundingClientRect();
		const declineBounds = decline.getBoundingClientRect();
		expect(Math.abs(acceptBounds.top - declineBounds.top)).toBeLessThan(2);
		expect(
			Math.max(
				declineBounds.left - acceptBounds.right,
				acceptBounds.left - declineBounds.right
			)
		).toBeGreaterThan(0);
	}
};

export const Confirmation: Story = {
	args: { scenario: 'confirmation' },
	play: openConfirmation
};
export const Pending: Story = {
	args: { scenario: 'pending' },
	play: async (ctx) => {
		await openConfirmation(ctx);
		const dialog = within(ctx.canvasElement.ownerDocument.body).getByRole(
			'dialog'
		);
		const buttons = within(dialog).getAllByRole('button');
		await userEvent.click(buttons.at(-1)!);
		await waitFor(() => expect(buttons.at(-1)).toBeDisabled());
		await expect(within(dialog).getByRole('status')).toBeVisible();
	}
};
export const IncompleteRetry: Story = {
	args: { scenario: 'incomplete' },
	play: async (ctx) => {
		await openConfirmation(ctx);
		const dialog = within(ctx.canvasElement.ownerDocument.body).getByRole(
			'dialog'
		);
		await userEvent.click(within(dialog).getAllByRole('button').at(-1)!);
		await expect(await within(dialog).findByRole('alert')).toBeVisible();
		await expect(
			within(dialog).getAllByRole('button').at(-1)
		).toBeEnabled();
		await expect(
			within(ctx.canvasElement).getByTestId('rejection-proof')
		).toHaveTextContent('1:');
	}
};
export const Confirmed: Story = {
	args: { scenario: 'confirmed' },
	play: async (ctx) => {
		await openConfirmation(ctx);
		const doc = within(ctx.canvasElement.ownerDocument.body);
		await userEvent.click(
			within(doc.getByRole('dialog')).getAllByRole('button').at(-1)!
		);
		await waitFor(() => expect(doc.queryByRole('dialog')).toBeNull());
		await waitFor(() =>
			expect(
				within(ctx.canvasElement).getByTestId('rejection-proof')
			).toHaveTextContent('1:/sessions/consultant/sessionPreview')
		);
	}
};
export const SeekerReadOnlyHistory: Story = {
	args: { scenario: 'history' },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(canvasElement.textContent).toContain(
				'Ich habe eine Anfrage eingereicht'
			)
		);
		await expect(
			canvasElement.querySelector('[contenteditable="true"]')
		).toBeNull();
		await expect(
			within(canvasElement).getAllByRole('status').length
		).toBeGreaterThan(0);
	}
};

/** A confirmed absent team room does not create a team button or room. */
export const NoTeamRoom: Story = {
	args: { scenario: 'confirmation' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				Number(canvas.getByTestId('team-lookup-proof').textContent)
			).toBeGreaterThan(0)
		);
		// FE#2491 (23 Nov): no team button beside "Annehmen" — the team chat
		// is switched on in "Weitere Funktionen". No team-only switcher.
		await expect(
			canvasElement.querySelector('[data-cy="enquiry-open-team"]')
		).toBeNull();
		await expect(
			canvasElement.querySelector('[data-cy="channel-switcher-fab"]')
		).toBeNull();
		const accept = canvas.getByRole('button', {
			name: /Anfrage annehmen|Accept request/i
		});
		const decline = canvas.getByRole('button', {
			name: /Anfrage ablehnen|Decline request/i
		});
		await waitFor(() => {
			const a = accept.getBoundingClientRect();
			const b = decline.getBoundingClientRect();
			const gap =
				b.top >= a.bottom
					? b.top - a.bottom
					: Math.max(b.left - a.right, a.left - b.right);
			// #2391 owns the decision layout: an 8px gap, decline as a link.
			expect(Math.round(gap)).toBeGreaterThanOrEqual(8);
		});
	}
};

/** "Weitere Funktionen" → Team-Chat einschalten creates the team room and opens it beside the enquiry. */
export const TeamActions: Story = {
	args: { scenario: 'team-actions' },
	play: async ({ canvasElement }) => {
		const trigger = await waitFor(() => {
			const node = Array.from(
				canvasElement.querySelectorAll<HTMLButtonElement>(
					'.sessionMenu__icon'
				)
			).find((button) => button.getClientRects().length > 0);
			expect(node).toBeTruthy();
			return node!;
		});
		expect(canvasElement.querySelector('.sidePanel')).toBeNull();
		await userEvent.click(trigger);
		const action = await waitFor(() => {
			const node = canvasElement.ownerDocument.querySelector<HTMLElement>(
				'[data-cy="session-menu-team-chat-on"]'
			);
			expect(node).not.toBeNull();
			return node!;
		});
		await userEvent.click(action);
		await waitFor(
			() =>
				expect(
					canvasElement.querySelector('.sidePanel')
				).not.toBeNull(),
			{ timeout: 5000 }
		);
	}
};

const overlaps = (a: DOMRect, b: DOMRect) =>
	a.left < b.right &&
	b.left < a.right &&
	a.top < b.bottom &&
	b.top < a.bottom;
const appShell = (needsSignIn: boolean) => () => {
	const runtimeWindow: Window & {
		__ORISO_RUNTIME_CONFIG__?: Record<string, string | undefined>;
	} = window;
	const previous = runtimeWindow.__ORISO_RUNTIME_CONFIG__;
	runtimeWindow.__ORISO_RUNTIME_CONFIG__ = {
		...previous,
		REACT_APP_PLATFORM_VERSION: 'v2.0.19'
	};
	if (needsSignIn)
		setRecoveryRuntimeStatus(client.getUserId(), 'needs-sign-in');
	const restoreHistory = withLongHistory();
	return () => {
		restoreHistory();
		clearRecoveryRuntimeState();
		runtimeWindow.__ORISO_RUNTIME_CONFIG__ = previous;
	};
};

/**
 * Dev test 2 Dec 2026: after a reload the recovery notice ("Ihr bisheriger
 * Verlauf öffnet sich auf diesem Gerät …") floated over "Anfrage annehmen".
 * It rests above the decision bar, as it does above a composer.
 */
export const RecoveryNoticeLeavesAcceptReachable: Story = {
	args: { scenario: 'actions', shell: true },
	globals: { viewport: { value: 'desktop1440' } },
	beforeEach: appShell(true),
	play: async ({ canvas, canvasElement }) => {
		const accept = await canvas.findByRole('button', {
			name: /Anfrage annehmen|Accept request/
		});
		const notice = await within(
			canvasElement.ownerDocument.body
		).findByTestId('key-backup-recovery-action');
		await waitFor(() => expect(notice).toBeVisible());
		await waitFor(() =>
			expect(notice.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				accept.getBoundingClientRect().top
			)
		);
	}
};

export const RecoveryNoticeLeavesAcceptReachableTablet: Story = {
	...RecoveryNoticeLeavesAcceptReachable,
	globals: { viewport: { value: 'tablet834' } }
};

/**
 * Dev test 2 Dec 2026: on a phone the fixed version label ("v2.0.19 - …")
 * lay over the conversation. In a phone chat it closes the timeline instead.
 */
export const BuildIdentityClearOfConversationPhone: Story = {
	args: { scenario: 'actions', shell: true },
	globals: { viewport: { value: 'phone390' } },
	beforeEach: appShell(false),
	play: async ({ canvas, canvasElement }) => {
		const accept = await canvas.findByRole('button', {
			name: /Anfrage annehmen|Accept request/
		});
		await canvas.findByText(/Können Sie mir sagen/);
		const identity = await canvas.findByTestId('build-identity');
		await expect(identity).toHaveTextContent('v2.0.19');
		const timeline = canvasElement.querySelector<HTMLElement>(
			'#session-scroll-container'
		)!;
		await expect(timeline).toContainElement(identity);
		timeline.scrollTop = timeline.scrollHeight;
		await waitFor(() => {
			const label = identity.getBoundingClientRect();
			for (const target of [
				accept,
				...canvasElement.querySelectorAll('.messageItem__message')
			])
				expect(overlaps(label, target.getBoundingClientRect())).toBe(
					false
				);
		});
	}
};

/** From 900 px the label keeps its place under the chat card. */
export const BuildIdentityUnderTheCardDesktop: Story = {
	args: { scenario: 'actions', shell: true },
	globals: { viewport: { value: 'desktop1440' } },
	beforeEach: appShell(false),
	play: async ({ canvas, canvasElement }) => {
		const identity = await canvas.findByTestId('build-identity');
		await expect(
			canvasElement.querySelector('#session-scroll-container')
		).not.toContainElement(identity);
		await expect(identity.closest('.app__platformVersion')).not.toBeNull();
	}
};

/** The handover's room state: the new counsellor joins and gets rights. */
const handoverState = [
	new MatrixEvent({
		event_id: '$handover-member',
		room_id: ROOM,
		sender: '@consultant:storybook.invalid',
		type: 'm.room.member',
		state_key: '@consultant:storybook.invalid',
		origin_server_ts: Date.now(),
		content: { membership: 'join' }
	}),
	new MatrixEvent({
		event_id: '$handover-power',
		room_id: ROOM,
		sender: '@consultant:storybook.invalid',
		type: 'm.room.power_levels',
		state_key: '',
		origin_server_ts: Date.now(),
		content: { users: { '@consultant:storybook.invalid': 100 } }
	}),
	new MatrixEvent({
		event_id: '$handover-invite',
		room_id: ROOM,
		sender: '@previous-consultant:storybook.invalid',
		type: 'm.room.member',
		state_key: '@consultant:storybook.invalid',
		origin_server_ts: Date.now(),
		content: { membership: 'invite' }
	}),
	new MatrixEvent({
		event_id: '$handover-leave',
		room_id: ROOM,
		sender: '@previous-consultant:storybook.invalid',
		type: 'm.room.member',
		state_key: '@previous-consultant:storybook.invalid',
		origin_server_ts: Date.now(),
		content: { membership: 'leave' }
	})
];
/**
 * Short replies that complete the synced window to 20 events (the sync
 * limit): 16 messages and the handover's 4 state events.
 */
const windowReplies = Array.from(
	{ length: 13 },
	(_, index) =>
		new MatrixEvent({
			event_id: `$reply-${index}`,
			room_id: ROOM,
			sender: '@asker:storybook.invalid',
			type: 'm.room.message',
			origin_server_ts: Date.now() - 60_000 + index,
			content: { msgtype: 'm.text', body: `Nachtrag ${index + 1}.` }
		})
);

/**
 * Dev test 2 Dec 2026: a counsellor saw 16 of 17 messages of a handed-over
 * case until they scrolled to the very top. Here the synced window holds
 * the handover's room state and ends just after the first message, as on
 * Dev; the phone chat opens at its newest message and still shows it.
 */
export const FirstMessageWithoutScrollingToTheTop: Story = {
	args: { scenario: 'actions' },
	globals: { viewport: { value: 'phone390' } },
	beforeEach: () => {
		const restoreHistory = withLongHistory();
		olderHistory.push(timeline.shift()!);
		timeline.splice(timeline.length - 1, 0, ...windowReplies);
		timeline.push(...handoverState);
		return () => {
			olderHistory.splice(0);
			timeline.splice(timeline.length - handoverState.length);
			timeline.splice(
				timeline.length - 1 - windowReplies.length,
				windowReplies.length
			);
			restoreHistory();
		};
	},
	play: async ({ canvas, canvasElement }) => {
		await canvas.findByText(/Ich habe eine Anfrage eingereicht/);
		const timelineElement = canvasElement.querySelector<HTMLElement>(
			'#session-scroll-container'
		)!;
		await waitFor(() =>
			expect(timelineElement.scrollHeight).toBeGreaterThan(
				timelineElement.clientHeight
			)
		);
		await expect(
			await canvas.findByText(/Guten Tag, ich weiß gar nicht genau/)
		).toBeInTheDocument();
		// Shown without a scroll to the top: the reader is still at the end.
		await expect(timelineElement.scrollTop).toBeGreaterThan(48);
	}
};

/**
 * #1718 contract: a window of plain messages that fills the screen asks
 * for nothing when it opens; the older page waits for the reader's
 * top-scroll and keeps the reading position.
 */
export const PlainWindowWaitsForTheTopScroll: Story = {
	args: { scenario: 'actions' },
	globals: { viewport: { value: 'phone390' } },
	beforeEach: () => {
		const restoreHistory = withLongHistory();
		olderHistory.push(timeline.shift()!);
		return () => {
			olderHistory.splice(0);
			restoreHistory();
		};
	},
	play: async ({ canvas, canvasElement }) => {
		await canvas.findByText(/Ich habe eine Anfrage eingereicht/);
		const timelineElement = canvasElement.querySelector<HTMLElement>(
			'#session-scroll-container'
		)!;
		await waitFor(() =>
			expect(timelineElement.scrollHeight).toBeGreaterThan(
				timelineElement.clientHeight
			)
		);
		await new Promise((resolve) => setTimeout(resolve, 300));
		await expect(
			canvas.queryByText(/Guten Tag, ich weiß gar nicht genau/)
		).not.toBeInTheDocument();
		timelineElement.scrollTop = 0;
		timelineElement.dispatchEvent(new Event('scroll', { bubbles: true }));
		await expect(
			await canvas.findByText(/Guten Tag, ich weiß gar nicht genau/)
		).toBeInTheDocument();
	}
};
