import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

import { callManager, type CallData } from './CallManager';
import { setMatrixClientServiceRef } from './matrixClientRegistry';

const SOURCE = '!conversation:oriso.example';
const ROOM = '!call:oriso.example';

/**
 * #2882: an outgoing call is published as soon as its room exists, marked
 * `invitationPending`, so the call box can show "Verbindet…" at once. The
 * box starts Element Call only once the invitation is out, so the other
 * side never rings later than when the box waited for it.
 */
describe('outgoing call: invitation pending', () => {
	const createRoom = vi.fn();
	const sendEvent = vi.fn();
	const sendMessage = vi.fn();
	const published: Array<CallData | null> = [];
	let unsubscribe: () => void = () => undefined;
	let resolveInvite: (response: { event_id: string }) => void = () =>
		undefined;
	let rejectInvite: (error: Error) => void = () => undefined;

	beforeEach(() => {
		callManager.endCall(false);
		vi.resetAllMocks();
		vi.stubEnv(
			'REACT_APP_MATRIXRTC_MEMBERSHIP_READER_USER_ID',
			'@reader:oriso.example'
		);
		createRoom.mockResolvedValue({ room_id: ROOM });
		sendMessage.mockResolvedValue({ event_id: '$call-root' });
		sendEvent.mockImplementation((_room: string, type: string) =>
			type === 'org.oriso.call.invite'
				? new Promise((resolve, reject) => {
						resolveInvite = resolve;
						rejectInvite = reject;
					})
				: Promise.resolve({ event_id: '$other' })
		);
		const client = {
			createRoom,
			sendEvent,
			sendMessage,
			getCapabilities: vi
				.fn()
				.mockResolvedValue({ 'm.room_versions': { default: '12' } }),
			getStateEvent: vi.fn().mockResolvedValue({ membership: 'invite' }),
			leave: vi.fn().mockResolvedValue(undefined),
			forget: vi.fn().mockResolvedValue(undefined),
			getUserId: () => '@caller:oriso.example',
			getDeviceId: () => 'CALLER',
			getRoom: () => null
		};
		setMatrixClientServiceRef({ getClient: () => client } as never);
		published.length = 0;
		unsubscribe = callManager.subscribe((call) => {
			published.push(call);
		});
	});

	afterEach(() => {
		unsubscribe();
		callManager.endCall(false);
		vi.unstubAllEnvs();
	});

	const invitationSent = () =>
		vi.waitFor(() =>
			expect(sendEvent).toHaveBeenCalledWith(
				SOURCE,
				'org.oriso.call.invite',
				expect.anything()
			)
		);

	it('publishes the call before the invitation is out, marked pending', async () => {
		callManager.startCall(SOURCE, true, true);
		await invitationSent();

		const early = published.find((call) => call?.roomId === ROOM);
		expect(early?.invitationPending).toBe(true);
		expect(callManager.getCurrentCall()?.invitationPending).toBe(true);
	});

	it('publishes it again, as a new object, once the invitation is out', async () => {
		const started = callManager.startCall(SOURCE, true, true);
		await invitationSent();
		const early = callManager.getCurrentCall();

		resolveInvite({ event_id: '$invite' });
		await expect(started).resolves.toBe(true);

		const last = published[published.length - 1];
		expect(last?.invitationPending).toBe(false);
		expect(last?.callId).toBe(early?.callId);
		expect(last).not.toBe(early);
	});

	it('ends the call when the invitation fails, so the box closes', async () => {
		const started = callManager.startCall(SOURCE, true, true, {
			notify: vi.fn()
		});
		await invitationSent();

		rejectInvite(new Error('offline'));
		await expect(started).resolves.toBe(false);

		expect(callManager.getCurrentCall()).toBeNull();
		expect(published[published.length - 1]).toBeNull();
	});

	it('does not bring a call closed during the invitation back', async () => {
		const started = callManager.startCall(SOURCE, true, false);
		await invitationSent();

		callManager.endCall(false);
		resolveInvite({ event_id: '$invite' });
		await expect(started).resolves.toBe(false);

		expect(callManager.getCurrentCall()).toBeNull();
		expect(
			published.some((call) => call?.invitationPending === false)
		).toBe(false);
	});

	/*
	 * The box has its own × while the card and the invitation are written.
	 * `GroupCallWidget` closes through `leaveCall`, whose group branch keeps
	 * a running call for the room; a call nobody was invited to yet is not
	 * one, so closing it cancels the start.
	 */
	it('cancels a group start closed before its invitation is sent', async () => {
		let resolveCard: (response: { event_id: string }) => void = () =>
			undefined;
		sendMessage.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveCard = resolve;
				})
		);
		const started = callManager.startCall(SOURCE, true, true);
		await vi.waitFor(() =>
			expect(callManager.getCurrentCall()?.invitationPending).toBe(true)
		);
		await vi.waitFor(() => expect(sendMessage).toHaveBeenCalled());

		callManager.leaveCall();
		resolveCard({ event_id: '$call-root' });
		await expect(started).resolves.toBe(false);

		expect(callManager.getCurrentCall()).toBeNull();
		expect(sendEvent).not.toHaveBeenCalledWith(
			SOURCE,
			'org.oriso.call.invite',
			expect.anything()
		);
	});

	it('cancels a group start closed while its invitation is in flight', async () => {
		const started = callManager.startCall(SOURCE, true, true);
		await invitationSent();

		callManager.leaveCall();
		resolveInvite({ event_id: '$invite' });
		await expect(started).resolves.toBe(false);

		expect(callManager.getCurrentCall()).toBeNull();
		expect(
			published.some((call) => call?.invitationPending === false)
		).toBe(false);
	});

	it('does not report a start the person closed as failed', async () => {
		const notify = vi.fn();
		for (const isGroup of [true, false]) {
			const started = callManager.startCall(SOURCE, true, isGroup, {
				notify
			});
			await invitationSent();
			callManager.leaveCall();
			resolveInvite({ event_id: '$invite' });
			await expect(started).resolves.toBe(false);
			sendEvent.mockClear();
		}

		expect(notify).not.toHaveBeenCalled();
	});

	it('never marks an incoming call', () => {
		callManager.receiveCall(
			ROOM,
			true,
			'incoming-call',
			'@other:oriso.example',
			false,
			SOURCE,
			true
		);

		expect(callManager.getCurrentCall()?.invitationPending).toBeUndefined();
	});
});
