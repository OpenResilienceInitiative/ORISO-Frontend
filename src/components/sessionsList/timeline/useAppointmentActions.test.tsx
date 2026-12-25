// @vitest-environment oriso-jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import {
	NotificationsContext,
	SessionTypeContext,
	UserDataContext
} from '../../../globalState';
import { useAppointmentActions } from './useAppointmentActions';
import { parseMessagePrefixes } from '../../message/messageConstants';
import { onAppointmentsChanged } from './conversationAppointments';
import type { FutureEntry } from './timelineModel';
import { appSnackbarStack } from '../../m3Snackbar/snackbarStack';
import { setMatrixClientServiceRef } from '../../../services/matrixClientRegistry';

const { cancel, confirm, decline, skip, send, navigate } = vi.hoisted(() => ({
	cancel: vi.fn(),
	confirm: vi.fn(),
	decline: vi.fn(),
	skip: vi.fn(),
	send: vi.fn(),
	navigate: vi.fn()
}));
vi.mock('../../../api/apiSessionAppointments', () => ({
	apiCancelSessionAppointment: cancel,
	apiConfirmSessionAppointment: confirm,
	apiDeclineSessionAppointment: decline
}));
vi.mock('../../../api/apiGetChatOccurrences', () => ({
	apiSkipChatOccurrence: skip
}));
vi.mock('../../../api/apiSendMessage', () => ({ apiSendMessage: send }));
vi.mock('react-router-dom', async (original) => ({
	...(await original<typeof import('react-router-dom')>()),
	useNavigate: () => navigate
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

// The notice sends at once only with a signed-in Matrix client (FE#2376).
beforeEach(() => setMatrixClientServiceRef({ getClient: () => ({}) } as never));
afterEach(() => {
	setMatrixClientServiceRef(null);
	appSnackbarStack.clear();
});

const entry: FutureEntry = {
	key: 'booking-a',
	kind: 'one-to-one',
	sessionId: 4,
	matrixRoomId: '!room:x',
	title: 'Yak',
	start: new Date('2026-11-03T10:00:00Z'),
	end: new Date('2026-11-03T11:00:00Z'),
	modality: 'chat',
	canDuplicate: false,
	booking: { id: 'a', appointmentId: 'a' }
};

const setup = (options: Parameters<typeof useAppointmentActions>[0]) => {
	const addNotification = vi.fn();
	const wrapper = ({ children }: { children: React.ReactNode }) => (
		<MemoryRouter>
			<NotificationsContext.Provider value={{ addNotification } as never}>
				<UserDataContext.Provider value={{ userData: {} } as never}>
					<SessionTypeContext.Provider
						value={{ path: '/sessions' } as never}
					>
						{children}
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</NotificationsContext.Provider>
		</MemoryRouter>
	);
	const { result } = renderHook(() => useAppointmentActions(options), {
		wrapper
	});
	return { run: result.current, addNotification };
};
const settle = () => act(() => new Promise((r) => setTimeout(r)));

describe('useAppointmentActions for a 1:1 appointment', () => {
	beforeEach(() => {
		cancel.mockReset().mockResolvedValue({});
		send.mockReset().mockResolvedValue({});
		navigate.mockReset();
	});
	afterEach(cleanup);

	it('cancels through the API, reports it and leaves a notice in the room', async () => {
		const onCancelled = vi.fn();
		const { run } = setup({ onCancelled });
		run('cancel', entry);
		await settle();
		expect(cancel).toHaveBeenCalledWith(4, 'a');
		expect(onCancelled).toHaveBeenCalledWith(entry);
		expect(send).toHaveBeenCalledTimes(1);
		// The sentence rides along for previews; the card reads the data.
		const notice = parseMessagePrefixes(send.mock.calls[0][0]);
		expect(notice.cleanedMessage).toBe(
			'sessionList.timeline.appointment.notice.cancelled'
		);
		expect(notice.systemNotificationAppointment).toEqual({
			kind: 'cancelled',
			slot: { start: entry.start, end: entry.end }
		});
		expect(send.mock.calls[0][5]).toBe('!room:x');
		expect(navigate).not.toHaveBeenCalled();
	});

	it('a failed notice keeps the cancellation and tells the person', async () => {
		send.mockRejectedValue(new Error('offline'));
		const onCancelled = vi.fn();
		const { run } = setup({ onCancelled });
		run('cancel', entry);
		await settle();
		expect(onCancelled).toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()[0].announcement).toContain(
			'sessionList.timeline.appointment.noticeFailed.title'
		);
	});

	it('a failed cancel sends no notice and tells the person', async () => {
		cancel.mockRejectedValue(new Error('CATCH_ALL'));
		const onCancelled = vi.fn();
		const { run, addNotification } = setup({ onCancelled });
		run('cancel', entry);
		await settle();
		expect(onCancelled).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
		expect(addNotification.mock.calls[0][0].title).toBe(
			'sessionList.timeline.appointment.cancelFailed.title'
		);
	});

	it('moving opens the date dialog, never the /booking page', () => {
		const onMove = vi.fn();
		const { run } = setup({ onMove });
		run('reschedule', entry);
		expect(onMove).toHaveBeenCalledWith(entry);
		expect(navigate).not.toHaveBeenCalled();
	});
});

describe('useAppointmentActions for a request (FE#2287)', () => {
	const request: FutureEntry = { ...entry, requested: true };
	let changed: ReturnType<typeof vi.fn>;
	let stop: () => void;
	beforeEach(() => {
		cancel.mockReset().mockResolvedValue({});
		confirm.mockReset().mockResolvedValue({});
		decline.mockReset().mockResolvedValue({});
		send.mockReset().mockResolvedValue({});
		changed = vi.fn();
		stop = onAppointmentsChanged(changed);
	});
	afterEach(() => {
		stop();
		cleanup();
	});

	it('confirms it, leaves the notice in the room and reloads', async () => {
		const { run } = setup({});
		run('confirm', request);
		await settle();
		expect(confirm).toHaveBeenCalledWith(4, 'a');
		expect(send.mock.calls[0][0]).toBe(
			'sessionList.timeline.appointment.notice.confirmed'
		);
		expect(changed).toHaveBeenCalled();
	});

	it('declines it and leaves the notice in the room', async () => {
		const { run } = setup({});
		run('decline', request);
		await settle();
		expect(decline).toHaveBeenCalledWith(4, 'a');
		expect(send.mock.calls[0][0]).toBe(
			'sessionList.timeline.appointment.notice.declined'
		);
	});

	it('a taken time is said through the app notification, without a notice', async () => {
		confirm.mockRejectedValue(
			new Response(null, {
				status: 409,
				headers: { 'X-Reason': 'REQUESTED_TIME_TAKEN' }
			})
		);
		const { run, addNotification } = setup({});
		run('confirm', request);
		await settle();
		expect(send).not.toHaveBeenCalled();
		expect(addNotification).toHaveBeenCalledWith(
			expect.objectContaining({
				notificationType: 'error',
				title: 'sessionList.timeline.appointment.request.failedTitle',
				text: 'sessionList.timeline.appointment.request.taken'
			})
		);
		expect(changed).toHaveBeenCalled();
	});

	it('another failure says to try again', async () => {
		decline.mockRejectedValue(new Error('CATCH_ALL'));
		const { run, addNotification } = setup({});
		run('decline', request);
		await settle();
		expect(addNotification.mock.calls[0][0].text).toBe(
			'sessionList.timeline.appointment.request.failed'
		);
	});

	it('the advice seeker withdraws it through cancel, with its own notice', async () => {
		const { run } = setup({});
		run('cancel', request);
		await settle();
		expect(cancel).toHaveBeenCalledWith(4, 'a');
		expect(send.mock.calls[0][0]).toBe(
			'sessionList.timeline.appointment.notice.withdrawn'
		);
	});
});

describe('useAppointmentActions for a group appointment', () => {
	const groupDate: FutureEntry = {
		...entry,
		key: 'occ-4-0',
		kind: 'group',
		booking: undefined,
		occurrence: {
			seriesId: 4,
			originalStart: '2026-11-03T10:00:00',
			duration: 60,
			modality: 'TEXT'
		},
		canModerate: true,
		canConfigure: false
	};

	beforeEach(() => {
		skip.mockReset().mockResolvedValue({});
		navigate.mockReset();
	});
	afterEach(cleanup);

	it('does not open the editor for a co-moderator but can skip the occurrence', async () => {
		const onCancelled = vi.fn();
		const { run } = setup({ onCancelled });
		run('configure', groupDate);
		expect(navigate).not.toHaveBeenCalled();

		run('cancel', groupDate);
		await settle();
		expect(skip).toHaveBeenCalledWith(4, '2026-11-03T10:00:00');
		expect(onCancelled).toHaveBeenCalledWith(groupDate);
	});

	it('opens the editor when the group entry has configuration permission', () => {
		const { run } = setup({});
		run('configure', { ...groupDate, canConfigure: true });
		expect(navigate).toHaveBeenCalledWith(
			'/sessions/!room:x/4/editGroupChat',
			{
				state: { isEditMode: true, prevIsInfoPage: false }
			}
		);
	});
});

it('refreshes appointment consumers when a single group occurrence is skipped', async () => {
	skip.mockResolvedValue(undefined);
	send.mockClear();
	const onCancelled = vi.fn();
	const changed = vi.fn();
	const unsubscribe = onAppointmentsChanged(changed);
	const group: FutureEntry = {
		...entry,
		kind: 'group',
		booking: undefined,
		occurrence: {
			seriesId: 12,
			originalStart: entry.start.toISOString(),
			duration: 60,
			modality: 'TEXT'
		}
	};
	try {
		const { run } = setup({ onCancelled });
		run('cancel', group);
		await settle();
		expect(skip).toHaveBeenCalledWith(12, entry.start.toISOString());
		expect(onCancelled).toHaveBeenCalledWith(group);
		expect(changed).toHaveBeenCalledOnce();
		expect(send).not.toHaveBeenCalled();
	} finally {
		unsubscribe();
		cleanup();
	}
});
