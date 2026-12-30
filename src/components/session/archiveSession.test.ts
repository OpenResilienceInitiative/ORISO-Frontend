// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiPutArchive } from '../../api';
import { FETCH_ERRORS } from '../../api/fetchData';
import type { ExtendedSessionInterface } from '../../globalState';
import {
	STATUS_ACTIVE,
	STATUS_ARCHIVED,
	STATUS_FINISHED
} from '../../globalState/interfaces/SessionsDataInterface';
import { archiveSession, endsChatForGuest } from './archiveSession';
import {
	enterRunningLiveChat,
	leaveRunningLiveChat,
	onRunningLiveChatLeft,
	resetLiveChatLeaveForTests
} from './liveChatLeave';

vi.mock('../../api', () => ({ apiPutArchive: vi.fn() }));

const session = (
	registrationType: 'ANONYMOUS' | 'REGISTERED',
	status = STATUS_ACTIVE
): ExtendedSessionInterface => ({
	isGroup: false,
	item: { id: 7, registrationType, status }
});
const liveChat = session('ANONYMOUS');
const mail = session('REGISTERED');

afterEach(() => {
	vi.mocked(apiPutArchive).mockReset();
	resetLiveChatLeaveForTests();
});

describe('endsChatForGuest', () => {
	it('is true only for a live chat that still runs', () => {
		expect(endsChatForGuest(liveChat)).toBe(true);
		expect(endsChatForGuest(session('ANONYMOUS', STATUS_FINISHED))).toBe(
			false
		);
		expect(endsChatForGuest(session('ANONYMOUS', STATUS_ARCHIVED))).toBe(
			false
		);
		expect(endsChatForGuest(mail)).toBe(false);
	});
});

describe('archiveSession', () => {
	const refuse = (reason: string) =>
		vi.mocked(apiPutArchive).mockRejectedValue(new Error(reason));

	it('counts a live chat the guest ended meanwhile as archived', async () => {
		refuse(FETCH_ERRORS.CONFLICT);
		await expect(archiveSession(liveChat)).resolves.toBeUndefined();
	});

	it('keeps every other refusal visible', async () => {
		refuse(FETCH_ERRORS.CONFLICT);
		await expect(archiveSession(mail)).rejects.toThrow();
		refuse(FETCH_ERRORS.CATCH_ALL);
		await expect(archiveSession(liveChat)).rejects.toThrow();
	});

	it('does not ask about the archived live chat when leaving', async () => {
		vi.useFakeTimers();
		const asked = vi.fn();
		const off = onRunningLiveChatLeft(asked);
		vi.mocked(apiPutArchive).mockResolvedValue({});
		enterRunningLiveChat({ sessionId: 7, name: 'Guest' });

		await archiveSession(liveChat);
		leaveRunningLiveChat(7);
		vi.runAllTimers();

		expect(asked).not.toHaveBeenCalled();
		off();
		vi.useRealTimers();
	});
});
