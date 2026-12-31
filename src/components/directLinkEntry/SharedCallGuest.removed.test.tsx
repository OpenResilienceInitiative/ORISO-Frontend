// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { apiJoinSharedCall } from '../../api/apiJoinSharedCall';
import { callManager } from '../../services/CallManager';
import { chatTransportService } from '../../services/chatTransportService';
import { SharedCallGuest } from './SharedCallGuest';

/*
 * #1052: a guest the counsellor removed from the call is told so. The call
 * room drops a guest in two cases that look the same on Matrix (removed, or
 * the call ended for everybody); the server's answer for the link tells
 * them apart.
 */

vi.mock('../../api/apiJoinSharedCall', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiJoinSharedCall')>()),
	apiJoinSharedCall: vi.fn()
}));
vi.mock('../../api/apiDirectLinks', () => ({
	apiCancelOwnCallKnock: vi.fn(),
	apiGetOwnCallKnock: vi.fn()
}));
vi.mock('../../services/CallManager', () => ({
	callManager: {
		joinSharedCall: vi.fn(),
		getCurrentCall: vi.fn(),
		subscribe: vi.fn(),
		hasActiveCall: vi.fn(() => false),
		leaveCall: vi.fn()
	}
}));
vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		getMyMatrixRoomMembership: vi.fn(),
		onMatrixRoomLifecycle: vi.fn(),
		onMatrixInitialSync: vi.fn()
	}
}));
let onClientChange: (() => void) | undefined;
vi.mock('../../services/matrixClientRegistry', () => ({
	getMatrixClientService: () => ({
		onClientChange: (listener: () => void) => {
			onClientChange = listener;
			return () => undefined;
		}
	})
}));
vi.mock('../knockWaitDialog/KnockWaitDialog', () => ({
	KnockWaitDialog: () => null
}));
vi.mock('../waitingRoom/callEntry/useLiveCallDevices', () => ({
	useLiveCallDevices: () => ({
		devices: { camera: [], microphone: [], speaker: [] },
		micLevel: 0
	})
}));
vi.mock('../app/Loading', () => ({ Loading: () => <div>loading</div> }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const seat = {
	medium: 'VIDEO' as const,
	sourceRoomId: '!counselling:example',
	callId: 'call-1',
	callRoomId: '!call:example',
	guestMatrixUserId: '@guest:example'
};
const inCall = {
	callId: 'call-1',
	state: 'connecting',
	sharedCallGuest: '@guest:example'
} as unknown as ReturnType<typeof callManager.getCurrentCall>;

type CallListener = Parameters<typeof callManager.subscribe>[0];
type RoomListener = Parameters<
	typeof chatTransportService.onMatrixRoomLifecycle
>[1];
let onCall: CallListener;
let onRoom: RoomListener;

/** Opens the link and waits until the guest sits in the call. */
const join = async () => {
	render(<SharedCallGuest token="link" modality="video" />);
	await waitFor(() =>
		expect(chatTransportService.onMatrixRoomLifecycle).toHaveBeenCalledWith(
			'!call:example',
			expect.any(Function)
		)
	);
};

beforeEach(() => {
	vi.clearAllMocks();
	onClientChange = undefined;
	vi.mocked(chatTransportService.onMatrixInitialSync).mockReturnValue(
		() => undefined
	);
	vi.mocked(callManager.joinSharedCall).mockResolvedValue('joined');
	vi.mocked(callManager.getCurrentCall).mockReturnValue(inCall);
	vi.mocked(callManager.subscribe).mockImplementation((listener) => {
		onCall = listener;
		return () => undefined;
	});
	vi.mocked(chatTransportService.onMatrixRoomLifecycle).mockImplementation(
		(_room, listener) => {
			onRoom = listener;
			return () => undefined;
		}
	);
	vi.mocked(chatTransportService.getMyMatrixRoomMembership).mockReturnValue(
		'join'
	);
	vi.mocked(apiJoinSharedCall).mockResolvedValueOnce({
		callAdmitted: true,
		seat
	});
});
afterEach(cleanup);

it('tells a guest the counsellor removed that they were removed', async () => {
	await join();
	vi.mocked(apiJoinSharedCall).mockRejectedValueOnce(
		new Response(null, { status: 403 })
	);

	act(() => onRoom({ type: 'myMembership', membership: 'leave' }));

	await screen.findByText('calls.share.removedFromCall');
	expect(callManager.leaveCall).toHaveBeenCalledTimes(1);
	// Asked once: the entry's own request, then the one question.
	expect(apiJoinSharedCall).toHaveBeenCalledTimes(2);
	// The way out stays, as on every closed call.
	expect(screen.getByText('calls.share.openConversations')).toBeTruthy();
	expect(
		screen.queryByText('notifications.events.callEnded.title')
	).toBeNull();
});

it('says nothing about removal when the call ended for everybody', async () => {
	await join();
	vi.mocked(apiJoinSharedCall).mockRejectedValueOnce(
		new Response(null, { status: 410 })
	);

	act(() => onRoom({ type: 'myMembership', membership: 'leave' }));

	await screen.findByText('notifications.events.callEnded.title');
	expect(screen.queryByText('calls.share.removedFromCall')).toBeNull();
});

it('asks too when the call closed first and the room had already dropped the guest', async () => {
	await join();
	vi.mocked(chatTransportService.getMyMatrixRoomMembership).mockReturnValue(
		'leave'
	);
	vi.mocked(callManager.getCurrentCall).mockReturnValue(null);
	vi.mocked(apiJoinSharedCall).mockRejectedValueOnce(
		new Response(null, { status: 403 })
	);

	act(() => onCall(null));

	await screen.findByText('calls.share.removedFromCall');
});

it("does not ask the server after the guest's own hang-up", async () => {
	await join();
	// Hanging up closes the call here first; the room is left afterwards.
	vi.mocked(callManager.getCurrentCall).mockReturnValue(null);

	act(() => onCall(null));
	act(() => onRoom({ type: 'myMembership', membership: 'leave' }));

	await screen.findByText('notifications.events.callEnded.title');
	expect(apiJoinSharedCall).toHaveBeenCalledTimes(1);
	expect(screen.queryByText('calls.share.removedFromCall')).toBeNull();
});

/*
 * Review of #3057: the room watch reports changes only. A removal that
 * landed between joining and attaching the watch is read once on attach.
 */
it('notices a removal that landed before the room watch attached', async () => {
	vi.mocked(chatTransportService.getMyMatrixRoomMembership).mockReturnValue(
		'leave'
	);
	vi.mocked(apiJoinSharedCall).mockRejectedValueOnce(
		new Response(null, { status: 403 })
	);

	render(<SharedCallGuest token="link" modality="video" />);

	await screen.findByText('calls.share.removedFromCall');
	expect(callManager.leaveCall).toHaveBeenCalledTimes(1);
});

/* Review of #3057: a token refresh replaces the client and its listeners. */
it('attaches the room watch again when the Matrix client is replaced', async () => {
	await join();
	expect(chatTransportService.onMatrixRoomLifecycle).toHaveBeenCalledTimes(1);

	act(() => onClientChange?.());

	await waitFor(() =>
		expect(
			chatTransportService.onMatrixRoomLifecycle
		).toHaveBeenCalledTimes(2)
	);
	// The new watch works: a removal reaching it is still told apart.
	vi.mocked(apiJoinSharedCall).mockRejectedValueOnce(
		new Response(null, { status: 403 })
	);
	act(() => onRoom({ type: 'myMembership', membership: 'leave' }));
	await screen.findByText('calls.share.removedFromCall');
});

it('waits for the first sync of a refreshed client before judging membership', async () => {
	await join();
	// A fresh client does not know the room yet: unknown, not "left".
	vi.mocked(chatTransportService.getMyMatrixRoomMembership).mockReturnValue(
		null
	);

	act(() => onClientChange?.());

	await waitFor(() =>
		expect(chatTransportService.onMatrixInitialSync).toHaveBeenCalledTimes(
			1
		)
	);
	expect(apiJoinSharedCall).toHaveBeenCalledTimes(1);
	expect(screen.queryByText('calls.share.removedFromCall')).toBeNull();
});
