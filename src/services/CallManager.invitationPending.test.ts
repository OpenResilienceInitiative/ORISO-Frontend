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
import { callLifecycleTracker } from './callLifecycleTracker';
import i18n from 'i18next';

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
	const leave = vi.fn();
	const forget = vi.fn();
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
		leave.mockResolvedValue(undefined);
		forget.mockResolvedValue(undefined);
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
			leave,
			forget,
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

	const hangupsFor = (callId: string | undefined) =>
		sendEvent.mock.calls.filter(
			([room, type, content]) =>
				room === SOURCE &&
				type === 'org.oriso.call.hangup' &&
				content?.call_id === callId
		);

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

		const callId = callManager.getCurrentCall()?.callId;
		callManager.leaveCall();
		resolveCard({ event_id: '$call-root' });
		await expect(started).resolves.toBe(false);

		expect(callManager.getCurrentCall()).toBeNull();
		expect(sendEvent).not.toHaveBeenCalledWith(
			SOURCE,
			'org.oriso.call.invite',
			expect.anything()
		);
		// Nobody was told: the card ends and the room goes.
		expect(callLifecycleTracker.hasEnded(callId ?? '')).toBe(true);
		await vi.waitFor(() => expect(leave).toHaveBeenCalledWith(ROOM));
		expect(hangupsFor(callId)).toHaveLength(0);
	});

	it('cancels a group start closed while its invitation is in flight, and stops the ring', async () => {
		const started = callManager.startCall(SOURCE, true, true);
		await invitationSent();
		const callId = callManager.getCurrentCall()?.callId;

		callManager.leaveCall();
		expect(hangupsFor(callId)).toHaveLength(0);
		resolveInvite({ event_id: '$invite' });
		await expect(started).resolves.toBe(false);

		expect(callManager.getCurrentCall()).toBeNull();
		expect(
			published.some((call) => call?.invitationPending === false)
		).toBe(false);
		// Nobody joined, so the invited members are told to stop ringing.
		expect(callLifecycleTracker.hasEnded(callId ?? '')).toBe(true);
		expect(hangupsFor(callId)).toHaveLength(1);
	});

	/**
	 * The start has finished and the members are ringing, but nobody has
	 * joined yet (Element Call is still loading in the box). Closing the box
	 * goes through `leaveCall`'s group branch, which ends the card; it must
	 * also stop the ring, or the members ring for the invitation's full
	 * lifetime while the chat already says "Missed".
	 */
	it('stops the ring when a group call nobody joined is closed after its invitation is out', async () => {
		const started = callManager.startCall(SOURCE, true, true);
		await invitationSent();
		resolveInvite({ event_id: '$invite' });
		await expect(started).resolves.toBe(true);
		const callId = callManager.getCurrentCall()?.callId;
		expect(hangupsFor(callId)).toHaveLength(0);

		callManager.leaveCall();

		expect(callLifecycleTracker.hasEnded(callId ?? '')).toBe(true);
		expect(hangupsFor(callId)).toHaveLength(1);
	});

	it('does not stop the ring of a group call somebody joined when the caller leaves', async () => {
		vi.spyOn(callLifecycleTracker, 'finishIfUnattended').mockReturnValue(
			false
		);
		const started = callManager.startCall(SOURCE, true, true);
		await invitationSent();
		resolveInvite({ event_id: '$invite' });
		await expect(started).resolves.toBe(true);
		const callId = callManager.getCurrentCall()?.callId;

		callManager.leaveCall();

		// The call belongs to the room now; others may still answer it.
		expect(hangupsFor(callId)).toHaveLength(0);
	});

	it('ends a cancelled 1:1 invitation once it lands', async () => {
		const started = callManager.startCall(SOURCE, true, false);
		await invitationSent();
		const callId = callManager.getCurrentCall()?.callId;

		callManager.leaveCall();
		expect(hangupsFor(callId)).toHaveLength(0);
		resolveInvite({ event_id: '$invite' });
		await expect(started).resolves.toBe(false);

		expect(hangupsFor(callId)).toHaveLength(1);
	});

	it('gives up on a start whose invitation never settles', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		try {
			const notify = vi.fn();
			callManager.startCall(SOURCE, true, true, { notify });
			await invitationSent();
			expect(callManager.getCurrentCall()?.invitationPending).toBe(true);

			await vi.advanceTimersByTimeAsync(29_000);
			expect(callManager.getCurrentCall()).not.toBeNull();

			await vi.advanceTimersByTimeAsync(1_500);
			expect(callManager.getCurrentCall()).toBeNull();
			expect(notify).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	/*
	 * Dev, 10 Dec 2026 (#2882): right after a page load the box opened with
	 * "Verbindet…" while the client was still warming up, and the card was
	 * written only at 37.5 s. The 30 s limit had already ended the start, so
	 * nobody rang. Waiting for the client has its own cap; the limit counts
	 * from a client that can write the card.
	 */
	const warmUpAfterTheBoxOpens = (ms: number) => {
		let warmUntil = 0;
		const warming = vi
			.spyOn(callLifecycleTracker, 'isWarmingUp')
			.mockImplementation(() => Date.now() < warmUntil);
		const stop = callManager.subscribe((call) => {
			if (call?.invitationPending && warmUntil === 0)
				warmUntil = Date.now() + ms;
		});
		return () => {
			stop();
			warming.mockRestore();
		};
	};

	it('still rings when the client warms up for longer than the start limit', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const stop = warmUpAfterTheBoxOpens(35_000);
		try {
			const notify = vi.fn();
			const started = callManager.startCall(SOURCE, true, true, {
				notify
			});
			await vi.waitFor(() =>
				expect(callManager.getCurrentCall()?.invitationPending).toBe(
					true
				)
			);

			await vi.advanceTimersByTimeAsync(34_000);
			// Still "Verbindet…": no card yet, and the start is not given up.
			expect(callManager.getCurrentCall()?.invitationPending).toBe(true);
			expect(sendMessage).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(1_500);
			await invitationSent();
			resolveInvite({ event_id: '$invite' });
			await expect(started).resolves.toBe(true);

			expect(callManager.getCurrentCall()?.invitationPending).toBe(false);
			expect(notify).not.toHaveBeenCalled();
		} finally {
			stop();
			vi.useRealTimers();
		}
	});

	it('gives up on a card that never settles once the client is ready', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const stop = warmUpAfterTheBoxOpens(10_000);
		let resolveCard: (response: { event_id: string }) => void = () =>
			undefined;
		sendMessage.mockReturnValue(
			new Promise((resolve) => {
				resolveCard = resolve;
			})
		);
		const notify = vi.fn();
		const started = callManager.startCall(SOURCE, true, true, { notify });
		let callId: string | undefined;
		try {
			await vi.waitFor(() =>
				expect(callManager.getCurrentCall()?.invitationPending).toBe(
					true
				)
			);
			callId = callManager.getCurrentCall()?.callId;

			await vi.advanceTimersByTimeAsync(10_500);
			await vi.waitFor(() => expect(sendMessage).toHaveBeenCalled());
			await vi.advanceTimersByTimeAsync(29_000);
			expect(callManager.getCurrentCall()).not.toBeNull();

			await vi.advanceTimersByTimeAsync(1_500);
			expect(callManager.getCurrentCall()).toBeNull();
			expect(notify).toHaveBeenCalledTimes(1);
		} finally {
			// Settle the card so the start ends and leaves nothing behind.
			resolveCard({ event_id: '$call-root' });
			await expect(started).resolves.toBe(false);
			callLifecycleTracker.finish(callId ?? '');
			stop();
			vi.useRealTimers();
		}
	});

	/*
	 * The wait has its own cap. A client that is still not ready after it
	 * ends the start with the translated "unknown error", not the
	 * error's English text (review of #2954).
	 */
	it('ends a start whose client never gets ready with a translated notice', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const stop = warmUpAfterTheBoxOpens(60_000);
		const t = vi.spyOn(i18n, 't');
		try {
			const notify = vi.fn();
			const started = callManager.startCall(SOURCE, true, true, {
				notify
			});
			await vi.waitFor(() =>
				expect(callManager.getCurrentCall()?.invitationPending).toBe(
					true
				)
			);

			await vi.advanceTimersByTimeAsync(46_000);
			await expect(started).resolves.toBe(false);

			expect(callManager.getCurrentCall()).toBeNull();
			expect(sendMessage).not.toHaveBeenCalled();
			expect(notify).toHaveBeenCalledTimes(1);
			// Not the error's English text (review of #2954).
			expect(t).toHaveBeenCalledWith('calls.error.unknown');
			expect(t).toHaveBeenCalledWith(
				'calls.error.startFailed',
				expect.anything()
			);
			expect(t).not.toHaveBeenCalledWith('calls.error.startFailed', {
				message: 'Matrix client unavailable for call timeline'
			});
		} finally {
			t.mockRestore();
			stop();
			vi.useRealTimers();
		}
	});

	/*
	 * Another account signs in while the box waits for the client: the
	 * start gives up its room, and the box must close too, or it shows
	 * "Verbindet…" for a call nobody will ever start (review of #2954).
	 */
	it('closes the box when the account changes during the warm-up', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const stop = warmUpAfterTheBoxOpens(35_000);
		try {
			const notify = vi.fn();
			const started = callManager.startCall(SOURCE, true, true, {
				notify
			});
			await vi.waitFor(() =>
				expect(callManager.getCurrentCall()?.invitationPending).toBe(
					true
				)
			);

			setMatrixClientServiceRef({
				getClient: () => ({
					getUserId: () => '@someone-else:oriso.example',
					getRoom: () => null
				})
			} as never);
			await vi.advanceTimersByTimeAsync(500);
			await expect(started).resolves.toBe(false);

			expect(callManager.getCurrentCall()).toBeNull();
			expect(published[published.length - 1]).toBeNull();
			expect(sendMessage).not.toHaveBeenCalled();
			// Not the new account's failure to hear about.
			expect(notify).not.toHaveBeenCalled();
		} finally {
			stop();
			vi.useRealTimers();
		}
	});

	it('does not end a second start that replaced a pending one with a hangup', async () => {
		callManager.startCall(SOURCE, true, false);
		await invitationSent();
		const firstCallId = callManager.getCurrentCall()?.callId;

		callManager.startCall('!other:oriso.example', true, false);

		expect(hangupsFor(firstCallId)).toHaveLength(0);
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
