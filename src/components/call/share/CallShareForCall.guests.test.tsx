// @vitest-environment oriso-jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import {
	apiCreateCallShareLink,
	apiRemoveCallShareGuest
} from '../../../api/apiCallShareLink';
import { chatTransportService } from '../../../services/chatTransportService';
import { CallShareForCall } from './CallShareForCall';

/*
 * #1052: the share surface of a running call lists the call's guests from
 * the counsellor's own Matrix client and removes one through the call's
 * link (UserService#1487).
 */

vi.mock('../../../api/apiCallShareLink', () => ({
	apiCreateCallShareLink: vi.fn(),
	apiUpdateCallShareLink: vi.fn(),
	apiRemoveCallShareGuest: vi.fn()
}));
vi.mock('../../../services/chatTransportService', () => ({
	chatTransportService: {
		loadMatrixRoomMembers: vi.fn(),
		getMatrixRoom: vi.fn(),
		onMatrixRoomMembers: vi.fn(),
		getMyMatrixUserId: vi.fn(() => '@counsellor:x')
	}
}));

const link = {
	id: 7,
	url: 'https://app.example/invite/abc',
	settings: { knock: true, guestAccountMode: 'GUEST_CHOOSES' as const },
	temporaryAccountAllowed: true,
	allowedGuestAccountModes: ['GUEST_CHOOSES' as const],
	serviceMatrixUserIds: ['@admin:x']
};

const member = (userId: string, rawDisplayName: string) => ({
	userId,
	membership: 'join',
	rawDisplayName
});
const conversation = [
	member('@counsellor:x', 'Berater'),
	member('@asker:x', 'Ratsuchende')
];
let callRoom = [...conversation, member('@guest:x', 'Blauer Otter')];
/** Rooms whose full membership the client has: the others are partial. */
let complete = new Set(['!call:x', '!chat:x']);
const watchers = new Map<string, () => void>();

const openPanel = async () => {
	await userEvent.click(
		await screen.findByRole('button', { name: 'calls.share.open' })
	);
};

beforeEach(() => {
	vi.clearAllMocks();
	watchers.clear();
	callRoom = [...conversation, member('@guest:x', 'Blauer Otter')];
	complete = new Set(['!call:x', '!chat:x']);
	vi.mocked(apiCreateCallShareLink).mockResolvedValue(link);
	vi.mocked(apiRemoveCallShareGuest).mockResolvedValue(undefined);
	vi.mocked(chatTransportService.loadMatrixRoomMembers).mockResolvedValue([]);
	vi.mocked(chatTransportService.getMatrixRoom).mockImplementation(
		(room) =>
			({
				membersLoaded: () => complete.has(room),
				getMembers: () => (room === '!call:x' ? callRoom : conversation)
			}) as unknown as ReturnType<
				typeof chatTransportService.getMatrixRoom
			>
	);
	vi.mocked(chatTransportService.onMatrixRoomMembers).mockImplementation(
		(room, listener) => {
			watchers.set(room, listener);
			return () => watchers.delete(room);
		}
	);
});
afterEach(cleanup);

it('lists the guest of the call and removes them through the link', async () => {
	render(
		<CallShareForCall
			sourceRoomId="!chat:x"
			callId="c1"
			layout="desktop"
			mediaRoomId="!call:x"
		/>
	);
	await openPanel();

	expect(await screen.findByText('Blauer Otter')).toBeTruthy();
	// Members of the conversation are in the call room too; they are no guests.
	expect(screen.queryByText('Ratsuchende')).toBeNull();

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.remove' })
	);

	expect(apiRemoveCallShareGuest).toHaveBeenCalledWith(7, '@guest:x');
});

/*
 * #3072: the server's own account observes every call room. In a circle call
 * it is not in the conversation, so it was listed as a guest named
 * "matrixadm" before anybody had joined.
 */
it("has no guest list while only the server's own account is in the call room", async () => {
	callRoom = [...conversation, member('@admin:x', 'matrixadm')];
	render(
		<CallShareForCall
			sourceRoomId="!chat:x"
			callId="c1"
			layout="desktop"
			mediaRoomId="!call:x"
		/>
	);
	await openPanel();

	await screen.findByRole('switch', { name: 'calls.share.knock.label' });
	expect(screen.queryByText('matrixadm')).toBeNull();
	expect(screen.queryByTestId('call-share-guests')).toBeNull();
});

it("lists the real guest next to the server's own account", async () => {
	callRoom = [
		...conversation,
		member('@admin:x', 'matrixadm'),
		member('@guest:x', 'Blauer Otter')
	];
	render(
		<CallShareForCall
			sourceRoomId="!chat:x"
			callId="c1"
			layout="desktop"
			mediaRoomId="!call:x"
		/>
	);
	await openPanel();

	expect(await screen.findByText('Blauer Otter')).toBeTruthy();
	expect(screen.queryByText('matrixadm')).toBeNull();
});

it('drops the row when the call room reports the guest gone', async () => {
	render(
		<CallShareForCall
			sourceRoomId="!chat:x"
			callId="c1"
			layout="desktop"
			mediaRoomId="!call:x"
		/>
	);
	await openPanel();
	await screen.findByText('Blauer Otter');

	callRoom = [
		...conversation,
		{ ...member('@guest:x', 'Blauer Otter'), membership: 'leave' }
	];
	act(() => watchers.get('!call:x')?.());

	await waitFor(() => expect(screen.queryByText('Blauer Otter')).toBeNull());
});

it('has no guest list for a call that runs in the conversation room', async () => {
	render(
		<CallShareForCall sourceRoomId="!chat:x" callId="c1" layout="desktop" />
	);
	await openPanel();

	await screen.findByRole('switch', { name: 'calls.share.knock.label' });
	expect(screen.queryByTestId('call-share-guests')).toBeNull();
	expect(chatTransportService.loadMatrixRoomMembers).not.toHaveBeenCalled();
});

/*
 * Review of #3057: a partly known room lies in both directions. Here the
 * conversation's members are not loaded, so its advice seeker would look
 * like a guest; nothing is listed until both rooms are known in full.
 */
it('lists nobody while a room is only partly known, then lists the guests', async () => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	try {
		complete = new Set(['!call:x']);
		render(
			<CallShareForCall
				sourceRoomId="!chat:x"
				callId="c1"
				layout="desktop"
				mediaRoomId="!call:x"
			/>
		);
		await openPanel();
		await screen.findByRole('switch', { name: 'calls.share.knock.label' });
		expect(screen.queryByTestId('call-share-guests')).toBeNull();

		// The load is tried again with backoff; this time it completes.
		complete = new Set(['!call:x', '!chat:x']);
		await act(() => vi.advanceTimersByTimeAsync(600));

		expect(await screen.findByText('Blauer Otter')).toBeTruthy();
		expect(screen.queryByText('Ratsuchende')).toBeNull();
		expect(
			vi
				.mocked(chatTransportService.loadMatrixRoomMembers)
				.mock.calls.filter(([room]) => room === '!chat:x').length
		).toBeGreaterThan(1);
	} finally {
		vi.useRealTimers();
	}
});

/* Review of #3057: a change between the render and the subscription. */
it('reads the members again once the membership listeners are attached', async () => {
	vi.mocked(chatTransportService.onMatrixRoomMembers).mockImplementation(
		(room, listener) => {
			// The guest joins just before the listener exists: no event follows.
			if (room === '!call:x')
				callRoom = [
					...conversation,
					member('@guest:x', 'Blauer Otter'),
					member('@late:x', 'Später Gast')
				];
			watchers.set(room, listener);
			return () => watchers.delete(room);
		}
	);
	render(
		<CallShareForCall
			sourceRoomId="!chat:x"
			callId="c1"
			layout="desktop"
			mediaRoomId="!call:x"
		/>
	);
	await openPanel();

	expect(await screen.findByText('Später Gast')).toBeTruthy();
});
