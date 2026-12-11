// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	isArchivedOnServer,
	reopenIfArchivedOnServer,
	resetArchiveChecks,
	scheduleArchiveCheck,
	shouldCheckArchiveAfterSend
} from './staleArchiveCheck';

vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomBySessionId: vi.fn()
}));
vi.mock('../../api/apiPutDearchive', () => ({
	apiPutDearchive: vi.fn()
}));

const base = {
	allowDearchive: true,
	isLiveChat: false,
	isGroup: false,
	status: 2
};
const answer = (status?: number) =>
	vi.fn().mockResolvedValue({ sessions: [{ session: { status } }] });

describe('shouldCheckArchiveAfterSend (#2345)', () => {
	it('never re-opens a live chat: archived live chats stay ended and read-only', () => {
		expect(shouldCheckArchiveAfterSend({ ...base, isLiveChat: true })).toBe(
			false
		);
	});

	it('checks an active 1:1 case that may be re-opened', () => {
		expect(shouldCheckArchiveAfterSend(base)).toBe(true);
	});

	it('skips a case known as archived, a group, an enquiry and a composer that may not re-open', () => {
		expect(shouldCheckArchiveAfterSend({ ...base, isGroup: true })).toBe(
			false
		);
		expect(shouldCheckArchiveAfterSend({ ...base, status: 1 })).toBe(false);
		expect(shouldCheckArchiveAfterSend({ ...base, status: 4 })).toBe(false);
		expect(
			shouldCheckArchiveAfterSend({ ...base, allowDearchive: false })
		).toBe(false);
		expect(shouldCheckArchiveAfterSend({ ...base, toSideRoom: true })).toBe(
			false
		);
	});
});

describe('isArchivedOnServer (#2345)', () => {
	it('is true only when the server reports the case archived', async () => {
		await expect(isArchivedOnServer(1, answer(4))).resolves.toBe(true);
		await expect(isArchivedOnServer(1, answer(2))).resolves.toBe(false);
	});

	it('is false for a live chat on the server, whatever the local copy says', async () => {
		const liveChat = (item: object) =>
			vi.fn().mockResolvedValue({
				sessions: [{ session: { status: 4, ...item } }]
			});
		await expect(
			isArchivedOnServer(1, liveChat({ conversationType: 'LIVE_CHAT' }))
		).resolves.toBe(false);
		await expect(
			isArchivedOnServer(1, liveChat({ registrationType: 'ANONYMOUS' }))
		).resolves.toBe(false);
		await expect(
			isArchivedOnServer(
				1,
				liveChat({ conversationType: 'AGENCY_COUNSELLING' })
			)
		).resolves.toBe(true);
	});

	it('lets an explicit counselling type win over an anonymous registration (ADR-006)', async () => {
		const fetchSession = vi.fn().mockResolvedValue({
			sessions: [
				{
					session: {
						status: 4,
						conversationType: 'AGENCY_COUNSELLING',
						registrationType: 'ANONYMOUS'
					}
				}
			]
		});
		await expect(isArchivedOnServer(1, fetchSession)).resolves.toBe(true);
	});

	it('is false when the session is missing or the read fails', async () => {
		await expect(
			isArchivedOnServer(1, vi.fn().mockResolvedValue({ sessions: [] }))
		).resolves.toBe(false);
		await expect(
			isArchivedOnServer(1, vi.fn().mockResolvedValue(undefined))
		).resolves.toBe(false);
		await expect(
			isArchivedOnServer(1, vi.fn().mockRejectedValue(new Error('down')))
		).resolves.toBe(false);
	});
});

describe('reopenIfArchivedOnServer (#2345)', () => {
	it('re-opens an archived case without the error-page redirect', async () => {
		const dearchive = vi.fn().mockResolvedValue(undefined);
		await expect(
			reopenIfArchivedOnServer(7, { fetchSession: answer(4), dearchive })
		).resolves.toBe(true);
		expect(dearchive).toHaveBeenCalledWith(7, [
			'CATCH_ALL_EXCEPT_UNAUTHORIZED'
		]);
	});

	it('leaves an active case alone', async () => {
		const dearchive = vi.fn();
		await expect(
			reopenIfArchivedOnServer(7, { fetchSession: answer(2), dearchive })
		).resolves.toBe(false);
		expect(dearchive).not.toHaveBeenCalled();
	});

	it('reports a failed re-open instead of throwing', async () => {
		const error = new Error('403');
		const onError = vi.fn();
		await expect(
			reopenIfArchivedOnServer(7, {
				fetchSession: answer(4),
				dearchive: vi.fn().mockRejectedValue(error),
				onError
			})
		).resolves.toBe(false);
		expect(onError).toHaveBeenCalledWith({ message: '403' });
	});
});

describe('scheduleArchiveCheck (#2345)', () => {
	beforeEach(() => resetArchiveChecks());

	const deferred = () => {
		let resolve!: (value: unknown) => void;
		const promise = new Promise((done) => (resolve = done));
		return { promise, resolve };
	};

	it('re-opens an archived case and reports it', async () => {
		const onReopened = vi.fn();
		const dearchive = vi.fn().mockResolvedValue(undefined);
		await scheduleArchiveCheck(11, {
			fetchSession: answer(4),
			dearchive,
			onReopened
		});
		expect(dearchive).toHaveBeenCalledWith(11, [
			'CATCH_ALL_EXCEPT_UNAUTHORIZED'
		]);
		expect(onReopened).toHaveBeenCalledOnce();
	});

	it('checks once more when a send lands while a check runs', async () => {
		const first = deferred();
		const fetchSession = vi
			.fn()
			.mockReturnValueOnce(first.promise)
			.mockResolvedValueOnce({ sessions: [{ session: { status: 4 } }] });
		const dearchive = vi.fn().mockResolvedValue(undefined);
		const running = scheduleArchiveCheck(12, { fetchSession, dearchive });
		// Second send while the first read is on its way: no second read yet.
		await scheduleArchiveCheck(12, { fetchSession, dearchive });
		expect(fetchSession).toHaveBeenCalledTimes(1);
		// The first read saw the case active; it was archived afterwards.
		first.resolve({ sessions: [{ session: { status: 2 } }] });
		await running;
		expect(fetchSession).toHaveBeenCalledTimes(2);
		expect(dearchive).toHaveBeenCalledTimes(1);
	});

	it('re-opens a case only once for sends during one check', async () => {
		const first = deferred();
		const fetchSession = vi.fn().mockReturnValueOnce(first.promise);
		const dearchive = vi.fn().mockResolvedValue(undefined);
		const running = scheduleArchiveCheck(13, { fetchSession, dearchive });
		await scheduleArchiveCheck(13, { fetchSession, dearchive });
		await scheduleArchiveCheck(13, { fetchSession, dearchive });
		first.resolve({ sessions: [{ session: { status: 4 } }] });
		await running;
		expect(fetchSession).toHaveBeenCalledTimes(1);
		expect(dearchive).toHaveBeenCalledTimes(1);
	});

	it('starts a fresh check once the previous one is done', async () => {
		const fetchSession = answer(2);
		await scheduleArchiveCheck(14, { fetchSession });
		await scheduleArchiveCheck(14, { fetchSession });
		expect(fetchSession).toHaveBeenCalledTimes(2);
	});

	it('never rejects, even when a callback throws', async () => {
		await expect(
			scheduleArchiveCheck(15, {
				fetchSession: answer(4),
				dearchive: vi.fn().mockResolvedValue(undefined),
				onReopened: () => {
					throw new Error('boom');
				}
			})
		).resolves.toBeUndefined();
		// The slot was released: a later send checks again.
		const fetchSession = answer(2);
		await scheduleArchiveCheck(15, { fetchSession });
		expect(fetchSession).toHaveBeenCalledOnce();
	});

	it('gives up a check that hangs and lets the next send check again', async () => {
		vi.useFakeTimers();
		try {
			const hanging = vi.fn(() => new Promise(() => {}));
			const running = scheduleArchiveCheck(16, {
				fetchSession: hanging as never,
				timeoutMs: 1000
			});
			await vi.advanceTimersByTimeAsync(1000);
			await running;
			const fetchSession = answer(2);
			await scheduleArchiveCheck(16, { fetchSession });
			expect(fetchSession).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it('tells the latest sender when the case was re-opened', async () => {
		const first = deferred();
		const fetchSession = vi
			.fn()
			.mockReturnValueOnce(first.promise)
			.mockResolvedValueOnce({ sessions: [{ session: { status: 4 } }] });
		const dearchive = vi.fn().mockResolvedValue(undefined);
		const firstSender = vi.fn();
		const latestSender = vi.fn();
		const running = scheduleArchiveCheck(17, {
			fetchSession,
			dearchive,
			onReopened: firstSender
		});
		await scheduleArchiveCheck(17, {
			fetchSession,
			dearchive,
			onReopened: latestSender
		});
		first.resolve({ sessions: [{ session: { status: 2 } }] });
		await running;
		expect(latestSender).toHaveBeenCalledOnce();
		expect(firstSender).not.toHaveBeenCalled();
	});
});
