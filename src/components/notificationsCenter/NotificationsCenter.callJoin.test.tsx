// @vitest-environment jsdom
import React from 'react';
import {
	act,
	cleanup,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Context as ResponsiveContext } from 'react-responsive';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import en from '../../resources/i18n/en/common.json';
import { NotificationsCenter } from './NotificationsCenter';
import {
	NotificationsContext,
	SessionsDataContext,
	UserDataContext
} from '../../globalState';
import { callManager } from '../../services/CallManager';
import { setMatrixClientServiceRef } from '../../services/matrixClientRegistry';
import { apiCallState } from '../../api/apiCallState';
import { apiGetCaseHandoverRequestStatus } from '../../api/apiCaseHandover';
import { apiFetchUserDrafts } from '../../api/apiUserDrafts';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import { PREVIEW_SETTLE_FALLBACK_MS } from './useSettledPreviewAccess';

// Third-party decorative animation requires a canvas absent from jsdom.
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../api/apiCallState', () => ({ apiCallState: vi.fn() }));
vi.mock('../../api/apiCaseHandover', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiCaseHandover')>()),
	apiGetCaseHandoverRequestStatus: vi.fn()
}));
vi.mock('../../api/apiUserDrafts', () => ({ apiFetchUserDrafts: vi.fn() }));
// #2226: call cards now show their conversation; this file tests joining,
// so the preview is a stub that records which room it was asked to show.
vi.mock('./ConversationPreview', () => ({
	ConversationPreview: ({
		roomId,
		conversationPath,
		onOpenConversation
	}: {
		roomId: string | null;
		conversationPath?: string | null;
		onOpenConversation?: () => void;
	}) => (
		<section
			aria-label="Conversation preview"
			data-room={roomId ?? ''}
			data-path={conversationPath ?? ''}
		>
			<button type="button" onClick={onOpenConversation}>
				Open the conversation to reply
			</button>
		</section>
	)
}));

// These tests are about joining and opening calls, not about whose case the
// room is: the session lookup stays pending, as it did here before a finished
// lookup without a session settled the preview as hidden (#2275 review).
vi.mock('../../hooks/useSession', () => ({
	useSession: () => ({ session: null, ready: false })
}));

// #2226 review: lets a test answer as the preview model would once its
// lookups are done; null keeps the real hook.
let settledPreview: Record<string, unknown> | null = null;
vi.mock('./useConversationPreview', async (importOriginal) => {
	const actual =
		await importOriginal<typeof import('./useConversationPreview')>();
	return {
		...actual,
		useConversationPreview: (
			...args: Parameters<typeof actual.useConversationPreview>
		) => {
			const real = actual.useConversationPreview(...args);
			return settledPreview && args[0] ? settledPreview : real;
		}
	};
});

const call = {
	callId: 'existing-call',
	roomRef: '!source:example',
	callRoomId: '!media:example',
	callType: 'video' as const,
	state: 'running' as const,
	participants: []
};
const callItem: NotificationFeedItem = {
	id: 'call-1',
	type: 'info',
	eventType: 'call.started',
	category: 'system',
	title: '',
	text: '',
	createdAt: '2026-10-08T00:00:00Z',
	readAt: null,
	params: {
		roomRef: call.roomRef,
		callId: call.callId,
		callRoomId: call.callRoomId,
		callType: call.callType,
		seriesId: 42
	}
};
const joinRoom = vi.fn();
const sendEvent = vi.fn();
const createRoom = vi.fn();
const sendReadReceipt = vi.fn();
const markRead = vi.fn();
const addNotification = vi.fn();
// #2226 review: the counsellor's membership of the call card's own room.
let sourceMembership = 'join';
const sourceRoom = { getMyMembership: () => sourceMembership };
const mediaRoom = {
	getMyMembership: () => 'join',
	hasEncryptionStateEvent: () => true
};
let mediaJoined: boolean;
const client = {
	getRoom: (id: string) =>
		id === call.roomRef ? sourceRoom : mediaJoined ? mediaRoom : null,
	joinRoom,
	sendEvent,
	createRoom,
	sendReadReceipt,
	// #2226: the conversation preview of a call card listens for room changes.
	on: vi.fn(),
	off: vi.fn(),
	removeListener: vi.fn(),
	matrixRTC: {
		getRoomSession: () => ({ memberships: [{ sender: '@other:example' }] })
	}
};

let user: ReturnType<typeof userEvent.setup>;
beforeEach(async () => {
	user = userEvent.setup();
	callManager.endCall(false);
	vi.clearAllMocks();
	mediaJoined = false;
	sourceMembership = 'join';
	settledPreview = null;
	joinRoom.mockImplementation(async () => {
		mediaJoined = true;
		return mediaRoom;
	});
	vi.mocked(apiCallState).mockResolvedValue(call);
	vi.mocked(apiFetchUserDrafts).mockResolvedValue({
		items: [],
		page: 0,
		perPage: 200
	});
	setMatrixClientServiceRef({ getClient: () => client } as never);
});
afterEach(() => {
	cleanup();
	callManager.endCall(false);
	setMatrixClientServiceRef(null);
});

const Location = () => {
	const { pathname, search } = useLocation();
	return (
		<>
			<output aria-label="Current route">{pathname}</output>
			<output aria-label="Current query">{search}</output>
		</>
	);
};
const renderCenter = async (
	width = 1400,
	item = callItem,
	sessions: unknown[] = [],
	ready = true,
	role: 'asker' | 'consultant' = 'consultant'
) => {
	const i18n = i18next.createInstance();
	await i18n.init({
		lng: 'en',
		fallbackLng: 'en',
		resources: { en: { translation: en } },
		interpolation: { escapeValue: false }
	});
	// #2924: every render gets fresh row objects, as a feed poll does.
	const tree = () => (
		<I18nextProvider i18n={i18n}>
			<ResponsiveContext.Provider value={{ width }}>
				<MemoryRouter initialEntries={['/notifications']}>
					<UserDataContext.Provider
						value={
							{
								userData: {
									userId: role,
									grantedAuthorities: [
										role === 'asker'
											? 'AUTHORIZATION_USER_DEFAULT'
											: 'AUTHORIZATION_CONSULTANT_DEFAULT'
									]
								}
							} as never
						}
					>
						<SessionsDataContext.Provider
							value={{ sessions, ready } as never}
						>
							<NotificationsContext.Provider
								value={
									{
										notificationFeed: [{ ...item }],
										markNotificationAsRead: markRead,
										addNotification,
										refreshNotificationFeed: vi.fn(),
										markAllNotificationsAsRead: vi.fn(),
										loadOlderNotifications: vi.fn(),
										hasOlderNotifications: false
									} as never
								}
							>
								<NotificationsCenter />
								<Location />
							</NotificationsContext.Provider>
						</SessionsDataContext.Provider>
					</UserDataContext.Provider>
				</MemoryRouter>
			</ResponsiveContext.Provider>
		</I18nextProvider>
	);
	const result = render(tree());
	return { ...result, rerenderCenter: () => result.rerender(tree()) };
};

it('locks timeline display filter edits during initial Matrix sync without asking for an upgrade', async () => {
	await renderCenter();
	await user.click(
		screen.getByRole('button', {
			name: en.notifications.displayFilter.button
		})
	);
	const view = screen.getAllByRole('radio')[0] as HTMLButtonElement;
	expect(view.disabled).toBe(true);
	expect(
		screen.queryByText(en.notifications.displayFilter.readOnlyHint)
	).toBeNull();
});

it('joins the existing call from the desktop Activity action after fresh authorization', async () => {
	await renderCenter();
	await user.click(
		screen.getAllByRole('button', { name: 'Join', exact: true })[0]
	);
	await waitFor(() =>
		expect(joinRoom).toHaveBeenCalledWith('!media:example')
	);
	expect(callManager.getCurrentCall()).toMatchObject({
		callId: 'existing-call',
		roomId: '!media:example',
		signalRoomId: '!source:example',
		isVideo: true,
		state: 'connecting'
	});
	expect(screen.getByLabelText('Current route').textContent).toBe(
		'/notifications'
	);
	expect(markRead).toHaveBeenCalledWith('call-1');
	expect(sendEvent).not.toHaveBeenCalled();
	expect(createRoom).not.toHaveBeenCalled();
});

it('#2226: shows the conversation of a call card under a title, time and action bar, without joining or reading it', async () => {
	await renderCenter();
	const bar = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(
			'[data-cy="activity-event-bar"]'
		);
		expect(found).not.toBeNull();
		return found!;
	});
	expect(
		within(bar).getByRole('heading', {
			name: en.notifications.events.callStarted.title
		})
	).toBeTruthy();
	expect(
		within(bar).getByRole('button', { name: 'Join', exact: true })
	).toBeTruthy();
	expect(
		screen.getByRole('region', { name: 'Conversation preview' }).dataset
			.room
	).toBe('!source:example');
	// Drafts written in the preview belong to the conversation, not Activity.
	expect(
		screen.getByRole('region', { name: 'Conversation preview' }).dataset
			.path
	).toBe('/sessions/consultant/sessionView/session/42');
	// The old detail view with "Next notification" is behind "Show details".
	expect(
		screen.queryByRole('button', { name: en.notifications.center.next })
	).toBeNull();
	// Selecting only shows: no call, no Matrix read receipt.
	expect(joinRoom).not.toHaveBeenCalled();
	expect(callManager.getCurrentCall()).toBeFalsy();
	expect(sendReadReceipt).not.toHaveBeenCalled();
	await user.click(
		within(bar).getByRole('button', { name: 'Join', exact: true })
	);
	await waitFor(() =>
		expect(joinRoom).toHaveBeenCalledWith('!media:example')
	);
	expect(sendReadReceipt).not.toHaveBeenCalled();
});

it('#2226: the preview link to open the conversation never joins the call', async () => {
	await renderCenter();
	await user.click(
		await screen.findByRole('button', {
			name: 'Open the conversation to reply'
		})
	);
	expect(joinRoom).not.toHaveBeenCalled();
	expect(callManager.getCurrentCall()).toBeFalsy();
	await waitFor(() =>
		expect(screen.getByLabelText('Current route').textContent).toBe(
			'/sessions/consultant/sessionView/session/42'
		)
	);
});

it('#2226: a call card whose room this app has not joined keeps its detail view', async () => {
	sourceMembership = 'invite';
	await renderCenter();
	expect(document.querySelector('[data-cy="activity-event-bar"]')).toBeNull();
	expect(
		screen.getByRole('button', { name: en.notifications.center.next })
	).toBeTruthy();
	expect(joinRoom).not.toHaveBeenCalled();
});

it('#2226: a call card whose preview would hide the conversation (group not started) keeps its detail view', async () => {
	settledPreview = {
		roomId: call.roomRef,
		threadRootId: null,
		session: null,
		roomKind: 'main',
		capabilities: {
			composer: false,
			react: false,
			manageOwn: false,
			threadReply: false,
			readOnlyReason: 'notJoined',
			contentHidden: true
		},
		hidesContentSettled: true,
		composerTarget: {},
		caseHandoverStatus: null,
		senderDisplayName: null
	};
	await renderCenter();
	expect(
		await screen.findByRole('button', {
			name: en.notifications.center.next
		})
	).toBeTruthy();
	expect(document.querySelector('[data-cy="activity-event-bar"]')).toBeNull();
	expect(
		screen.queryByRole('region', { name: 'Conversation preview' })
	).toBeNull();
	expect(joinRoom).not.toHaveBeenCalled();
	expect(sendReadReceipt).not.toHaveBeenCalled();
	expect(
		screen.getByText(en.notifications.center.preview.hiddenNotJoined)
	).toBeTruthy();
});

// #2924: a refresh re-runs the preview's lookups. A call card that settled
// on its detail view used to drop into the conversation pane for that
// re-run and come back: detail view -> quiet pane -> detail view per poll.
const hiddenCallPreview = () => ({
	roomId: call.roomRef,
	threadRootId: null,
	session: null,
	roomKind: 'main',
	capabilities: {
		composer: false,
		react: false,
		manageOwn: false,
		threadReply: false,
		readOnlyReason: 'notJoined',
		contentHidden: true
	},
	hidesContentSettled: true,
	settled: true,
	composerTarget: {},
	caseHandoverStatus: null,
	senderDisplayName: null
});
const rerunningPreview = () => ({
	...hiddenCallPreview(),
	// Fail-closed while loading: hidden, no reason yet, not settled.
	capabilities: {
		...hiddenCallPreview().capabilities,
		readOnlyReason: null
	},
	hidesContentSettled: false,
	settled: false
});

it('#2924: a call card keeps its detail view while a refresh re-runs the lookups', async () => {
	settledPreview = hiddenCallPreview();
	const { rerenderCenter } = await renderCenter();
	await screen.findByText(en.notifications.center.preview.hiddenNotJoined);

	settledPreview = rerunningPreview();
	rerenderCenter();
	expect(
		screen.queryByRole('region', { name: 'Conversation preview' })
	).toBeNull();
	expect(
		screen.getByText(en.notifications.center.preview.hiddenNotJoined)
	).toBeTruthy();

	settledPreview = hiddenCallPreview();
	rerenderCenter();
	expect(
		screen.queryByRole('region', { name: 'Conversation preview' })
	).toBeNull();
	expect(
		screen.getByText(en.notifications.center.preview.hiddenNotJoined)
	).toBeTruthy();
});

it('#2924 review: a slow re-run (over the bound) still keeps the hidden call card on its detail view', async () => {
	settledPreview = hiddenCallPreview();
	const { rerenderCenter } = await renderCenter();
	await screen.findByText(en.notifications.center.preview.hiddenNotJoined);

	settledPreview = rerunningPreview();
	rerenderCenter();
	await act(
		() =>
			new Promise((resolve) =>
				setTimeout(resolve, PREVIEW_SETTLE_FALLBACK_MS + 200)
			)
	);
	// Hidden is already fail-closed: no swap to the notice and back.
	expect(
		screen.queryByRole('region', { name: 'Conversation preview' })
	).toBeNull();
	expect(
		screen.getByText(en.notifications.center.preview.hiddenNotJoined)
	).toBeTruthy();
});

// Regression (Frank, 2026-11-16): an "internal group call" invitation from a
// colleague's case room showed a bare card whose "Open chat" led to a
// not-found view. It now says why the conversation is not shown and offers
// no dead Open.
it('an invitation from a case that is not yours says why and offers no Open', async () => {
	settledPreview = {
		roomId: call.roomRef,
		threadRootId: null,
		session: null,
		roomKind: null,
		capabilities: {
			composer: false,
			react: false,
			manageOwn: false,
			threadReply: false,
			readOnlyReason: 'sessionUnknown',
			contentHidden: true
		},
		hidesContentSettled: true,
		composerTarget: {},
		caseHandoverStatus: null,
		senderDisplayName: null
	};
	await renderCenter(1400, {
		...callItem,
		id: 'call-invited-foreign',
		eventType: 'call.invited',
		params: { ...callItem.params, sessionId: 69, seriesId: undefined }
	});
	expect(
		await screen.findByText(en.notifications.center.preview.hiddenNotYours)
	).toBeTruthy();
	expect(
		document.querySelector('[data-cy="activity-conversation-hidden"]')
	).toBeTruthy();
	expect(
		screen.queryByRole('button', { name: en.notifications.center.open })
	).toBeNull();
	expect(
		screen.getByRole('button', { name: en.notifications.center.next })
	).toBeTruthy();
	expect(joinRoom).not.toHaveBeenCalled();
});

// #2275 review: an appointment whose conversation is not the viewer's keeps
// its way to the calendar although Open is withheld.
it('an appointment from a case that is not yours still offers the calendar', async () => {
	settledPreview = {
		roomId: call.roomRef,
		threadRootId: null,
		session: null,
		roomKind: null,
		capabilities: {
			composer: false,
			react: false,
			manageOwn: false,
			threadReply: false,
			readOnlyReason: 'sessionUnknown',
			contentHidden: true
		},
		hidesContentSettled: true,
		composerTarget: {},
		caseHandoverStatus: null,
		senderDisplayName: null
	};
	await renderCenter(1400, {
		...callItem,
		id: 'appointment-foreign',
		eventType: 'appointment.scheduled',
		params: { ...callItem.params, sessionId: 69, seriesId: undefined }
	});
	expect(
		await screen.findByText(en.notifications.center.preview.hiddenNotYours)
	).toBeTruthy();
	expect(
		screen.queryByRole('button', { name: en.notifications.center.open })
	).toBeNull();
	expect(
		screen.getByRole('button', {
			name: en.notifications.center.openCalendar
		})
	).toBeTruthy();
});

it('#2226: a call card without a room keeps its detail view', async () => {
	await renderCenter(1400, {
		...callItem,
		id: 'call-no-room',
		params: { ...callItem.params, roomRef: undefined }
	});
	expect(document.querySelector('[data-cy="activity-event-bar"]')).toBeNull();
	expect(
		screen.getByRole('button', { name: en.notifications.center.next })
	).toBeTruthy();
});

it('#2226: a tap on a mobile call card opens the conversation and never joins', async () => {
	await renderCenter(390);
	await user.click(
		screen.getByRole('button', { name: /Call ongoing A call is ongoing/ })
	);
	await waitFor(() =>
		expect(screen.getByLabelText('Current route').textContent).toBe(
			'/sessions/consultant/sessionView/session/42'
		)
	);
	expect(joinRoom).not.toHaveBeenCalled();
	expect(callManager.getCurrentCall()).toBeFalsy();
	expect(markRead).toHaveBeenCalledWith('call-1');
	expect(sendEvent).not.toHaveBeenCalled();
	expect(createRoom).not.toHaveBeenCalled();
});

it('opens a persisted circle cancellation in the group namespace without joining a call', async () => {
	await renderCenter(1400, {
		...callItem,
		id: 'cancelled-circle',
		eventType: 'group_chat.cancelled',
		sourceSessionId: 42,
		actionPath: null,
		params: { seriesId: 42, roomRef: call.roomRef }
	});
	await user.click(
		screen.getAllByRole('button', { name: 'Open chat', exact: true })[0]
	);
	expect(screen.getByLabelText('Current route').textContent).toBe(
		'/sessions/consultant/sessionView/chat/42'
	);
	expect(markRead).toHaveBeenCalledWith('cancelled-circle');
	expect(apiCallState).not.toHaveBeenCalled();
	expect(joinRoom).not.toHaveBeenCalled();
});

it.each(['callId', 'roomRef', 'callRoomId', 'callType'])(
	'opens the conversation of a call card with missing %s instead of guessing a call or navigating to the root',
	async (field) => {
		await renderCenter(1400, {
			...callItem,
			params: { ...callItem.params, [field]: undefined }
		});
		await user.click(
			screen.getAllByRole('button', { name: 'Open chat', exact: true })[0]
		);
		await waitFor(() => expect(markRead).toHaveBeenCalledWith('call-1'));
		expect(apiCallState).not.toHaveBeenCalled();
		expect(joinRoom).not.toHaveBeenCalled();
		expect(createRoom).not.toHaveBeenCalled();
		expect(screen.getByLabelText('Current route').textContent).toBe(
			'/sessions/consultant/sessionView/session/42'
		);
	}
);

it.each(['ended', 'missed', 'denied', 'unavailable', 'identity-mismatch'])(
	'does not join when fresh authenticated state is %s',
	async (state) => {
		if (state === 'ended' || state === 'missed')
			vi.mocked(apiCallState).mockResolvedValue({ ...call, state });
		else if (state === 'denied')
			vi.mocked(apiCallState).mockResolvedValue(null);
		else if (state === 'unavailable')
			vi.mocked(apiCallState).mockRejectedValue(
				new Error('synthetic unavailable')
			);
		else
			vi.mocked(apiCallState).mockResolvedValue({
				...call,
				callId: 'other-call'
			});
		await renderCenter();
		await user.click(
			screen.getAllByRole('button', { name: 'Join', exact: true })[0]
		);
		await waitFor(() => expect(apiCallState).toHaveBeenCalled());
		await act(() =>
			Promise.allSettled(
				vi
					.mocked(apiCallState)
					.mock.results.map((result) => result.value)
			)
		);
		expect(joinRoom).not.toHaveBeenCalled();
		expect(callManager.getCurrentCall()).toBeNull();
		// A call that is over opens its conversation; anything else stays put.
		expect(screen.getByLabelText('Current route').textContent).toBe(
			state === 'ended' || state === 'missed'
				? '/sessions/consultant/sessionView/session/42'
				: '/notifications'
		);
	}
);

it('does not join through a replacement account after a deferred state confirmation', async () => {
	let confirm!: (value: typeof call) => void;
	vi.mocked(apiCallState).mockReturnValue(
		new Promise((resolve) => {
			confirm = resolve;
		})
	);
	await renderCenter();
	const action = screen.getAllByRole('button', {
		name: 'Join',
		exact: true
	})[0];
	await user.click(action);
	await user.click(action);
	await waitFor(() => expect(apiCallState).toHaveBeenCalledTimes(1));
	const replacementJoin = vi.fn();
	setMatrixClientServiceRef({
		getClient: () => ({ ...client, joinRoom: replacementJoin })
	} as never);
	await act(async () => {
		confirm(call);
	});
	expect(joinRoom).not.toHaveBeenCalled();
	expect(replacementJoin).not.toHaveBeenCalled();
	expect(callManager.getCurrentCall()).toBeNull();
	expect(screen.getByLabelText('Current route').textContent).toBe(
		'/notifications'
	);
});

it('preserves the audio call type and session call mode instead of creating a video/group call', async () => {
	vi.mocked(apiCallState).mockResolvedValue({ ...call, callType: 'audio' });
	await renderCenter(1400, {
		...callItem,
		sourceSessionId: '73',
		params: {
			...callItem.params,
			callType: 'audio',
			seriesId: undefined,
			sessionId: 73
		}
	});
	await user.click(
		screen.getAllByRole('button', { name: 'Join', exact: true })[0]
	);
	await waitFor(() =>
		expect(joinRoom).toHaveBeenCalledWith('!media:example')
	);
	expect(callManager.getCurrentCall()).toMatchObject({
		isVideo: false,
		isGroup: false
	});
	expect(createRoom).not.toHaveBeenCalled();
});

it.each(['request.new', 'inquiry.accepted', 'draft.created'])(
	'preserves the existing authorized path action for %s',
	async (eventType) => {
		const path = '/sessions/consultant/sessionView/session/73';
		await renderCenter(1400, {
			...callItem,
			eventType,
			params: {},
			actionPath: path
		});
		await user.click(
			screen.getAllByRole('button', { name: 'Open chat', exact: true })[0]
		);
		expect(screen.getByLabelText('Current route').textContent).toBe(path);
		expect(markRead).toHaveBeenCalledWith('call-1');
		expect(apiCallState).not.toHaveBeenCalled();
		expect(joinRoom).not.toHaveBeenCalled();
	}
);

it('joins as a group call when the call belongs to a group conversation, not by series', async () => {
	const join = vi.spyOn(callManager, 'joinExistingCall');
	await renderCenter(
		1400,
		{ ...callItem, params: { ...callItem.params, seriesId: undefined } },
		[{ chat: { matrixRoomId: call.roomRef } }]
	);
	await user.click(
		screen.getAllByRole('button', { name: 'Join', exact: true })[0]
	);
	await waitFor(() => expect(join).toHaveBeenCalled());
	expect(join.mock.calls[0][1]).toBe(true);
	join.mockRestore();
});

it('joins a one-to-one call as non-group even when the card carries a series id', async () => {
	const join = vi.spyOn(callManager, 'joinExistingCall');
	// A one-to-one conversation has no group chat entry for this room; an
	// unrelated group conversation proves the room id is compared.
	await renderCenter(1400, callItem, [
		{ session: { id: 73, groupId: null, matrixRoomId: call.roomRef } },
		{ chat: { id: 9, matrixRoomId: '!other-group:example' } }
	]);
	await user.click(
		screen.getAllByRole('button', { name: 'Join', exact: true })[0]
	);
	await waitFor(() => expect(join).toHaveBeenCalled());
	expect(join.mock.calls[0][1]).toBe(false);
	join.mockRestore();
});

it.each(['busy', 'unavailable'] as const)(
	'tells the user when joining from Activity is %s',
	async (outcome) => {
		const join = vi
			.spyOn(callManager, 'joinExistingCall')
			.mockResolvedValue(outcome);
		await renderCenter();
		await user.click(
			screen.getAllByRole('button', { name: 'Join', exact: true })[0]
		);
		await waitFor(() =>
			expect(addNotification).toHaveBeenCalledWith(
				expect.objectContaining({
					text: en.videoCall.timeline.joinFailed
				})
			)
		);
		expect(screen.getByLabelText('Current route').textContent).toBe(
			'/notifications'
		);
		join.mockRestore();
	}
);

it('opens the conversation instead of an error when the call already ended', async () => {
	const join = vi
		.spyOn(callManager, 'joinExistingCall')
		.mockResolvedValue('ended');
	await renderCenter(1400, { ...callItem, sourceSessionId: '73' });
	await user.click(
		screen.getAllByRole('button', { name: 'Join', exact: true })[0]
	);
	await waitFor(() =>
		expect(screen.getByLabelText('Current route').textContent).toMatch(
			/\/sessionView\/.*73$/
		)
	);
	expect(addNotification).not.toHaveBeenCalled();
	join.mockRestore();
});

it('says the call is over when an ended call has no conversation to open', async () => {
	const join = vi
		.spyOn(callManager, 'joinExistingCall')
		.mockResolvedValue('ended');
	await renderCenter(1400, {
		...callItem,
		params: { ...callItem.params, seriesId: undefined }
	});
	await user.click(
		screen.getAllByRole('button', { name: 'Join', exact: true })[0]
	);
	await waitFor(() =>
		expect(addNotification).toHaveBeenCalledWith(
			expect.objectContaining({
				notificationType: 'info',
				text: en.videoCall.timeline.endedElsewhere
			})
		)
	);
	expect(screen.getByLabelText('Current route').textContent).toBe(
		'/notifications'
	);
	join.mockRestore();
});

it('opens the conversation instead of joining while the session list is still loading', async () => {
	const join = vi.spyOn(callManager, 'joinExistingCall');
	await renderCenter(1400, { ...callItem, sourceSessionId: '73' }, [], false);
	await user.click(
		screen.getAllByRole('button', { name: 'Open chat', exact: true })[0]
	);
	await waitFor(() =>
		expect(screen.getByLabelText('Current route').textContent).toMatch(
			/\/sessionView\/.*73$/
		)
	);
	expect(join).not.toHaveBeenCalled();
	join.mockRestore();
});

it('tells the user when an incomplete call card has no conversation to open', async () => {
	await renderCenter(1400, {
		...callItem,
		params: {
			...callItem.params,
			callRoomId: undefined,
			seriesId: undefined
		}
	});
	await user.click(
		screen.getAllByRole('button', { name: 'Open chat', exact: true })[0]
	);
	await waitFor(() =>
		expect(addNotification).toHaveBeenCalledWith(
			expect.objectContaining({ text: en.videoCall.timeline.joinFailed })
		)
	);
	expect(screen.getByLabelText('Current route').textContent).toBe(
		'/notifications'
	);
});

it('ignores a second click on a call that is still joining instead of reporting it busy', async () => {
	let finish: (outcome: 'joined') => void = () => undefined;
	const join = vi
		.spyOn(callManager, 'joinExistingCall')
		.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
	await renderCenter();
	const open = () =>
		user.click(
			screen.getAllByRole('button', { name: 'Join', exact: true })[0]
		);
	await open();
	await open();
	expect(join).toHaveBeenCalledTimes(1);
	await act(async () => finish('joined'));
	expect(addNotification).not.toHaveBeenCalled();
	join.mockRestore();
});

it.each([390, 1440])(
	'opens a pending handover consent request at %spx without marking it read',
	async (width) => {
		const consent: NotificationFeedItem = {
			...callItem,
			id: 'consent-1',
			eventType: 'case.handover.consent.requested',
			sourceSessionId: 103,
			actionPath:
				'/sessions/user/view/room-103/103?caseHandoverRequestId=42',
			params: { caseHandoverRequestId: 42 }
		};
		vi.mocked(apiGetCaseHandoverRequestStatus).mockResolvedValue({
			sessionId: 103,
			requestId: 42,
			status: 'PENDING_CLIENT_CONSENT',
			canViewContent: false,
			clientConsentRequired: true
		});
		await renderCenter(width, consent, [], true, 'asker');
		await user.click(
			screen.getByRole('button', { name: /Counsellor access request/ })
		);
		if (width === 1440) {
			await screen.findByRole('button', {
				name: en.caseHandover.consent.approve
			});
			await user.click(
				screen.getAllByRole('button', {
					name: 'Open chat',
					exact: true
				})[0]
			);
		}

		expect(screen.getByLabelText('Current route').textContent).toBe(
			'/sessions/user/view/room-103/103'
		);
		expect(screen.getByLabelText('Current query').textContent).toBe(
			'?caseHandoverRequestId=42'
		);
		expect(markRead).not.toHaveBeenCalled();
	}
);

it.each([390, 1440])(
	'opens a persisted rejection action in the exact asker case at %spx',
	async (width) => {
		const rejected: NotificationFeedItem = {
			...callItem,
			id: 'rejection-1',
			eventType: 'request.denied',
			sourceSessionId: 4711,
			actionPath: '/sessions/user/session/4711',
			params: {}
		};
		await renderCenter(width, rejected, [], true, 'asker');
		await user.click(
			screen.getByRole('button', { name: /Request declined/ })
		);
		if (width >= 1200) {
			await user.click(
				screen.getAllByRole('button', {
					name: 'Open chat',
					exact: true
				})[0]
			);
		}
		await waitFor(() =>
			expect(screen.getByLabelText('Current route').textContent).toBe(
				'/sessions/user/view/session/4711'
			)
		);
		expect(screen.getByLabelText('Current query').textContent).toBe(
			'?rejectedEnquiry=1'
		);
		expect(joinRoom).not.toHaveBeenCalled();
		expect(markRead).toHaveBeenCalledWith('rejection-1');
	}
);
