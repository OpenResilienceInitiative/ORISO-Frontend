// @vitest-environment oriso-jsdom
/**
 * The conversation notice of an appointment change: the kinds the chat's
 * appointment card draws travel as its payload; a request and its answer
 * (FE#2287) have no card yet and stay a plain sentence.
 */
import * as React from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { NotificationsContext, UserDataContext } from '../../../globalState';
import { appSnackbarStack } from '../../m3Snackbar/snackbarStack';
import {
	markSandboxedMatrixClient,
	setMatrixClientServiceRef,
	setMatrixStartFailed
} from '../../../services/matrixClientRegistry';
import { SYSTEM_NOTIFICATION_PREFIX } from '../../message/messageConstants';
import { useAppointmentNotice } from './useAppointmentNotice';

const { send, roomOf, account } = vi.hoisted(() => ({
	send: vi.fn(),
	roomOf: vi.fn(),
	account: { identity: 'counsellor-1' as string | null, revision: '1' }
}));
vi.mock('../../../api/apiSendMessage', () => ({ apiSendMessage: send }));
vi.mock('../../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomBySessionId: roomOf
}));
vi.mock('../../../utils/authenticatedTenant', () => ({
	getAuthenticatedAccountIdentity: () => account.identity
}));
vi.mock('../../sessionCookie/accessSessionCookie', async (original) => ({
	...(await original<
		typeof import('../../sessionCookie/accessSessionCookie')
	>()),
	getAccountRevision: () => account.revision
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

const addNotification = vi.fn();
/** A signed-in Matrix client, as far as the registry is concerned. */
const readyClient = { getClient: () => ({}) } as never;

beforeEach(() => setMatrixClientServiceRef(readyClient));
afterEach(() => {
	cleanup();
	send.mockReset();
	addNotification.mockReset();
	appSnackbarStack.clear();
	setMatrixClientServiceRef(null);
	setMatrixStartFailed(false);
	account.identity = 'counsellor-1';
	account.revision = '1';
	roomOf.mockReset();
	vi.useRealTimers();
});

const notice = (
	kind: 'created' | 'moved' | 'declined' | 'expired',
	extra: {
		feedbackMailIntent?: boolean;
		groupAppointment?: boolean;
		newModality?: 'chat';
		quiet?: boolean;
		/** The calendar may not know the room: `undefined` has it looked up. */
		matrixRoomId?: string;
	} = {}
) => {
	if (!send.getMockImplementation()) send.mockResolvedValue(undefined);
	const { result } = renderHook(() => useAppointmentNotice(), {
		wrapper: ({ children }: { children: React.ReactNode }) => (
			<NotificationsContext.Provider value={{ addNotification } as never}>
				<UserDataContext.Provider
					value={{ userData: { userName: 'c1' } } as never}
				>
					{children}
				</UserDataContext.Provider>
			</NotificationsContext.Provider>
		)
	});
	return result.current({
		kind,
		start: new Date('2026-11-18T10:00:00Z'),
		end: new Date('2026-11-18T11:00:00Z'),
		sessionId: 4401,
		matrixRoomId: '!r:x',
		...extra
	});
};

// apiSendMessage(message, room, sendMail, encrypted, sessionId, matrixRoomId,
// threadRoot, supervisorMessage, sender, client, replyTo, mentions,
// teamDiscussion, feedbackMailIntent, requireEncryptedRoom)
const FEEDBACK_MAIL_ARG = 13;
const TEAM_DISCUSSION_ARG = 12;
const REQUIRE_ENCRYPTED_ROOM_ARG = 14;

describe('useAppointmentNotice', () => {
	it('sends a created appointment as the card payload', async () => {
		await notice('created');
		expect(
			String(send.mock.calls[0][0]).startsWith(SYSTEM_NOTIFICATION_PREFIX)
		).toBe(true);
	});

	it.each(['declined', 'expired'] as const)(
		'sends %s as the plain sentence',
		async (kind) => {
			await notice(kind);
			expect(send.mock.calls[0][0]).toBe(
				`sessionList.timeline.appointment.notice.${kind}`
			);
		}
	);

	it.each(['created', 'declined'] as const)(
		'requires an encrypted room for a %s notice (#2337)',
		async (kind) => {
			await notice(kind);
			expect(send.mock.calls[0][REQUIRE_ENCRYPTED_ROOM_ARG]).toBe(true);
		}
	);

	it('keeps an ordinary conversation on the generic notification', async () => {
		await notice('created');
		expect(send.mock.calls[0][FEEDBACK_MAIL_ARG]).toBe(false);
	});

	it('sends a Supervision-room notice on the protected mail path', async () => {
		await notice('created', { feedbackMailIntent: true });
		expect(send.mock.calls[0][FEEDBACK_MAIL_ARG]).toBe(true);
		// The protected path is skipped for team discussions.
		expect(send.mock.calls[0][TEAM_DISCUSSION_ARG]).toBe(false);
	});
});

it('sends the group modality with a readable chat preview', async () => {
	await notice('moved', { groupAppointment: true, newModality: 'chat' });
	const payload = JSON.parse(
		String(send.mock.calls[0][0]).slice(SYSTEM_NOTIFICATION_PREFIX.length)
	);
	expect(payload.description).toContain(
		'message.appointmentNotice.groupUpdated'
	);
	expect(payload.appointment).toMatchObject({
		kind: 'moved',
		groupAppointment: true,
		newModality: 'chat'
	});
	expect(payload.appointment).not.toHaveProperty('previousStart');
});

describe('a notice that cannot be sent (FE#2376)', () => {
	it('says the appointment is saved in an error pop-up that stays', async () => {
		send.mockRejectedValue(new Error('offline'));
		await expect(notice('moved')).resolves.toBeUndefined();
		const [entry] = appSnackbarStack.getSnapshot();
		expect(entry.announcement).toBe(
			'sessionList.timeline.appointment.noticeFailed.title. sessionList.timeline.appointment.noticeFailed.text'
		);
		// Sending can take 20 s to fail: the pop-up must not leave on its own.
		expect(entry.autoHideDuration).toBeNull();
		// Not the legacy toast, which closed itself after 3 s.
		expect(addNotification).not.toHaveBeenCalled();
	});

	it('leaves the report to a quiet caller', async () => {
		send.mockRejectedValue(new Error('offline'));
		await expect(notice('moved', { quiet: true })).rejects.toThrow(
			'offline'
		);
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
	});
});

describe('a notice before the Matrix client is there (FE#2376)', () => {
	it('sends at once when the client is signed in', () => {
		void notice('moved');
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('waits for a client that is still starting and then sends once', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		const sent = notice('moved');
		await vi.advanceTimersByTimeAsync(3_000);
		// The app is usable before chat started: nothing is given up yet.
		expect(send).not.toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
		setMatrixClientServiceRef(readyClient);
		await vi.advanceTimersByTimeAsync(1_000);
		await sent;
		expect(send).toHaveBeenCalledTimes(1);
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
	});

	it('keeps the notice queued through a slow start (FE#3131)', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		void notice('moved');
		await vi.advanceTimersByTimeAsync(90_000);
		expect(send).not.toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
		setMatrixClientServiceRef(readyClient);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('waits for the first sync of a published client', async () => {
		vi.useFakeTimers();
		let synced = false;
		setMatrixClientServiceRef({
			getClient: () => ({}),
			hasSynced: () => synced
		} as never);
		void notice('moved');
		await vi.advanceTimersByTimeAsync(40_000);
		expect(send).not.toHaveBeenCalled();
		synced = true;
		await vi.advanceTimersByTimeAsync(1_000);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('does not hold the caller up while chat starts', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		await expect(notice('moved')).resolves.toBeUndefined();
		expect(send).not.toHaveBeenCalled();
		setMatrixClientServiceRef(readyClient);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('does not send a queued notice to a practice tour', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		void notice('moved');
		const tour = { getClient: () => ({}) };
		markSandboxedMatrixClient(tour);
		setMatrixClientServiceRef(tour as never);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(send).not.toHaveBeenCalled();
		setMatrixClientServiceRef(readyClient);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('gives up soon on a client that is lost', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef({ getClient: () => null } as never);
		send.mockRejectedValue(new Error('Matrix client not initialized'));
		void notice('moved');
		await vi.advanceTimersByTimeAsync(21_000);
		expect(send).toHaveBeenCalledTimes(1);
		expect(appSnackbarStack.getSnapshot()).toHaveLength(1);
	});

	it.each([
		['chat gave up starting', () => setMatrixStartFailed(true), 1_000],
		['the wait is over', () => {}, 5 * 60_000 + 1_000]
	])('says so when %s', async (_, fail, after) => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		send.mockRejectedValue(new Error('Matrix client not initialized'));
		void notice('moved');
		fail();
		await vi.advanceTimersByTimeAsync(after);
		expect(send).toHaveBeenCalledTimes(1);
		expect(appSnackbarStack.getSnapshot()).toHaveLength(1);
	});
});

describe('leaving the page before the notice is out (FE#3131)', () => {
	const leave = () => {
		const event = new Event('beforeunload', { cancelable: true });
		window.dispatchEvent(event);
		return event.defaultPrevented;
	};

	it('asks first while it is queued, and not once it is sent', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		void notice('moved');
		expect(leave()).toBe(true);
		setMatrixClientServiceRef(readyClient);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(leave()).toBe(false);
	});

	it('does not ask someone who signed out', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		void notice('moved');
		account.identity = null;
		expect(leave()).toBe(false);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(send).not.toHaveBeenCalled();
	});
});

describe('several notices of one conversation', () => {
	it('sends a later notice behind the one still waiting for chat', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		const first = notice('declined');
		// Chat signs in: the second notice could send at once, the first
		// one only notices at its next look.
		setMatrixClientServiceRef(readyClient);
		const second = notice('expired');
		await vi.advanceTimersByTimeAsync(1_000);
		await Promise.all([first, second]);
		expect(send.mock.calls.map(([message]) => message)).toEqual([
			'sessionList.timeline.appointment.notice.declined',
			'sessionList.timeline.appointment.notice.expired'
		]);
	});

	it('still sends the next notice when the one before failed', async () => {
		send.mockRejectedValueOnce(new Error('offline'));
		const first = notice('declined');
		const second = notice('expired');
		await Promise.all([first, second]);
		expect(send).toHaveBeenCalledTimes(2);
		expect(send.mock.calls[1][0]).toBe(
			'sessionList.timeline.appointment.notice.expired'
		);
	});

	it('lets a later notice wait for chat on its own after the one before gave up', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		send.mockRejectedValueOnce(new Error('Matrix client not initialized'));
		void notice('declined');
		await vi.advanceTimersByTimeAsync(5 * 60_000 - 1_000);
		void notice('expired');
		// The first gives up after 5 min; chat arrives a second later.
		await vi.advanceTimersByTimeAsync(2_000);
		setMatrixClientServiceRef(readyClient);
		send.mockResolvedValue(undefined);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(send.mock.calls.map(([message]) => message)).toEqual([
			'sessionList.timeline.appointment.notice.declined',
			'sessionList.timeline.appointment.notice.expired'
		]);
	});
});

describe('a notice whose sender signed out meanwhile', () => {
	it('is not sent once another sign-in publishes a client', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		const sent = notice('moved');
		account.identity = 'counsellor-2';
		setMatrixClientServiceRef(readyClient);
		await vi.advanceTimersByTimeAsync(1_000);
		await sent;
		expect(send).not.toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
	});

	it('leaves no error pop-up in the signed-out app', async () => {
		// The send is under way (it can take 20 s to fail) when they sign out.
		let fail: (error: Error) => void = () => {};
		send.mockImplementation(
			() => new Promise((_, reject) => (fail = reject))
		);
		const sent = notice('moved');
		account.identity = null;
		fail(new Error('offline'));
		await sent;
		expect(send).toHaveBeenCalledTimes(1);
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
	});

	it('is not sent when the same account signed out and in again', async () => {
		vi.useFakeTimers();
		setMatrixClientServiceRef(null);
		const sent = notice('moved');
		account.revision = '2';
		setMatrixClientServiceRef(readyClient);
		await vi.advanceTimersByTimeAsync(1_000);
		await sent;
		expect(send).not.toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
	});

	it('is not sent when they sign out while the room is looked up', async () => {
		let found: (rooms: unknown) => void = () => {};
		roomOf.mockImplementation(
			() => new Promise((resolve) => (found = resolve))
		);
		const sent = notice('moved', { matrixRoomId: undefined });
		// Another account signs in before the lookup answers.
		account.identity = 'counsellor-2';
		found({ sessions: [{ session: { matrixRoomId: '!r:x' } }] });
		await sent;
		expect(roomOf).toHaveBeenCalledWith(4401);
		expect(send).not.toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
	});
});

describe('a notice for a conversation whose room the caller does not know', () => {
	it('looks the room up and sends into it', async () => {
		roomOf.mockResolvedValue({
			sessions: [{ session: { matrixRoomId: '!found:x' } }]
		});
		await notice('moved', { matrixRoomId: undefined });
		expect(send).toHaveBeenCalledTimes(1);
		expect(send.mock.calls[0][1]).toBe('!found:x');
	});

	it('reports a conversation without a room as a failed notice', async () => {
		roomOf.mockResolvedValue({ sessions: [] });
		await notice('moved', { matrixRoomId: undefined });
		expect(send).not.toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()).toHaveLength(1);
	});
});
