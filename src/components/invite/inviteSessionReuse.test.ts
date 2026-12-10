// @vitest-environment oriso-jsdom

import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiGetAnonymousEnquiryDetails } from '../../api/apiGetAnonymousEnquiryDetails';
import {
	forgetInviteSession,
	InviteSessionResumeError,
	readRememberedInviteSession,
	rememberInviteSession,
	resolveReusableInviteSession
} from './inviteSessionReuse';

vi.mock('../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn()
}));

const details = vi.mocked(apiGetAnonymousEnquiryDetails);
const cleanup = vi.hoisted(() => ({ registered: [] as unknown[] }));
vi.mock('../../utils/anonymousChatSessionCleanup', () => ({
	registerAnonymousChatSessionForCleanup: (sessionId: unknown) => {
		cleanup.registered.push(sessionId);
	},
	ensureAnonymousChatPreLogoutCleanup: () => {}
}));
/** A Keycloak-shaped token for this user (unsigned: only the payload is read). */
const tokenFor = (sub: string) =>
	`h.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.s`;
const GUEST_1 = tokenFor('guest-1');
const signIn = vi.hoisted(() => ({ token: 'guest-token' }));
vi.mock('../sessionCookie/accessSessionCookie', () => ({
	getValueFromCookie: (name: string) =>
		name === 'keycloak' || name === 'refreshToken' ? signIn.token : ''
}));

/** `ends: false` plays a sign-out that returned early (one already running). */
const endedSignIns = vi.hoisted(() => ({ count: 0, ends: true }));
vi.mock('../logout/logout', () => ({
	logout: () => {
		endedSignIns.count += 1;
		if (endedSignIns.ends) signIn.token = '';
		return Promise.resolve();
	}
}));

describe('inviteSessionReuse', () => {
	beforeEach(() => {
		localStorage.clear();
		endedSignIns.count = 0;
		endedSignIns.ends = true;
		cleanup.registered = [];
		details.mockReset();
		signIn.token = 'guest-token';
	});

	/* Staging demo, Dec 2026: a guest who came back after the 15-minute
	   window had no sign-in left; the unauthenticated check ended on an error
	   page instead of letting them in as a new guest. */
	it('lets a guest whose sign-in has expired in as a new guest, without asking the server', async () => {
		rememberInviteSession('tok', 4711);
		signIn.token = '';

		await expect(resolveReusableInviteSession('tok')).resolves.toBeNull();
		expect(details).not.toHaveBeenCalled();
		expect(readRememberedInviteSession('tok')).toBeNull();
	});

	/* Frank, 9 Dec 2026: back on the link after 15 minutes without a sign
	   of life, the browser still held the sign-in (the tab had stayed open)
	   and walked straight back into the old session. The window decides. */
	it('does not walk back into a session whose 15-minute window has run out', async () => {
		signIn.token = GUEST_1;
		rememberInviteSession('tok', 4711);
		localStorage.setItem(
			'oriso.liveChat.resumeUntil',
			JSON.stringify({ until: Date.now() - 1_000, sub: 'guest-1' })
		);
		details.mockResolvedValue({ status: 'NEW' } as never);

		await expect(resolveReusableInviteSession('tok')).resolves.toBeNull();
		expect(details).not.toHaveBeenCalled();
		expect(readRememberedInviteSession('tok')).toBeNull();
		expect(endedSignIns.count).toBe(1);
		// The old enquiry leaves the queue with the sign-out (review, #2932).
		expect(cleanup.registered).toEqual([4711]);
	});

	/* Review on #2932: the window decides on every link, not only on the
	   one that remembers a session. */
	it('ends a run-out sign-in also on a link that remembers no session', async () => {
		signIn.token = GUEST_1;
		localStorage.setItem(
			'oriso.liveChat.resumeUntil',
			JSON.stringify({ until: Date.now() - 1_000, sub: 'guest-1' })
		);

		await expect(resolveReusableInviteSession('other')).resolves.toBeNull();
		expect(endedSignIns.count).toBe(1);
	});

	it('leaves someone else signed in whose window it is not', async () => {
		signIn.token = tokenFor('counsellor-1');
		localStorage.setItem(
			'oriso.liveChat.resumeUntil',
			JSON.stringify({ until: Date.now() - 1_000, sub: 'guest-1' })
		);

		await expect(resolveReusableInviteSession('other')).resolves.toBeNull();
		expect(endedSignIns.count).toBe(0);
	});

	/* Review on #2932 (10 Dec 2026): a new guest must not be redeemed next
	   to the old sign-in. If the sign-out ended nothing, offer a retry. */
	it('offers a retry when ending the run-out sign-in did nothing', async () => {
		signIn.token = GUEST_1;
		rememberInviteSession('tok', 4711);
		localStorage.setItem(
			'oriso.liveChat.resumeUntil',
			JSON.stringify({ until: Date.now() - 1_000, sub: 'guest-1' })
		);
		endedSignIns.ends = false;

		await expect(
			resolveReusableInviteSession('tok')
		).rejects.toBeInstanceOf(InviteSessionResumeError);
		expect(details).not.toHaveBeenCalled();
	});

	it('still walks back into a session inside its 15-minute window', async () => {
		rememberInviteSession('tok', 4711);
		localStorage.setItem(
			'oriso.liveChat.resumeUntil',
			JSON.stringify({ until: Date.now() + 60_000, sub: 'guest-1' })
		);
		details.mockResolvedValue({ status: 'NEW' } as never);

		await expect(resolveReusableInviteSession('tok')).resolves.toBe(4711);
		expect(endedSignIns.count).toBe(0);
	});

	it('remembers and reads back the session an invite link opened', () => {
		rememberInviteSession('tok', 4711);

		expect(readRememberedInviteSession('tok')).toBe(4711);
	});

	it('keeps invite links apart', () => {
		rememberInviteSession('tok-a', 1);

		expect(readRememberedInviteSession('tok-b')).toBeNull();
	});

	it('forgets a session on request', () => {
		rememberInviteSession('tok', 1);

		forgetInviteSession('tok');

		expect(readRememberedInviteSession('tok')).toBeNull();
	});

	it('ignores a stored value that is not a session id', () => {
		localStorage.setItem('oriso.invite.session.tok', 'not-a-number');

		expect(readRememberedInviteSession('tok')).toBeNull();
	});

	it('reuses a session that is still waiting, without redeeming again', async () => {
		rememberInviteSession('tok', 4711);
		details.mockResolvedValue({
			numAvailableConsultants: 1,
			status: 'NEW'
		});

		await expect(resolveReusableInviteSession('tok')).resolves.toBe(4711);
		expect(details).toHaveBeenCalledWith(4711);
	});

	it('reuses a session a counsellor has already accepted', async () => {
		rememberInviteSession('tok', 4711);
		details.mockResolvedValue({
			numAvailableConsultants: 1,
			status: 'IN_PROGRESS'
		});

		await expect(resolveReusableInviteSession('tok')).resolves.toBe(4711);
	});

	it('does not reuse a finished conversation', async () => {
		rememberInviteSession('tok', 4711);
		details.mockResolvedValue({
			numAvailableConsultants: 0,
			status: 'DONE'
		});

		await expect(resolveReusableInviteSession('tok')).resolves.toBeNull();
		expect(readRememberedInviteSession('tok')).toBeNull();
	});

	it('does not reuse an archived conversation', async () => {
		rememberInviteSession('tok', 4711);
		details.mockResolvedValue({
			numAvailableConsultants: 0,
			status: 'IN_ARCHIVE'
		});

		await expect(resolveReusableInviteSession('tok')).resolves.toBeNull();
	});

	it('falls back to redeeming when the stored session can no longer be read', async () => {
		rememberInviteSession('tok', 4711);
		details.mockRejectedValue(new Error('UNAUTHORIZED'));

		await expect(resolveReusableInviteSession('tok')).resolves.toBeNull();
		expect(readRememberedInviteSession('tok')).toBeNull();
	});

	it.each(['CATCH_ALL', 'TIMEOUT', 'ABORT', 'NetworkError'])(
		'preserves the session on transient %s and retries the read',
		async (message) => {
			rememberInviteSession('tok', 4711);
			details.mockRejectedValueOnce(new Error(message));
			await expect(resolveReusableInviteSession('tok')).rejects.toThrow();
			expect(readRememberedInviteSession('tok')).toBe(4711);
			details.mockResolvedValue({
				numAvailableConsultants: 1,
				status: 'NEW'
			});
			await expect(resolveReusableInviteSession('tok')).resolves.toBe(
				4711
			);
		}
	);

	it('asks the server nothing when no session is remembered', async () => {
		await expect(resolveReusableInviteSession('tok')).resolves.toBeNull();
		expect(details).not.toHaveBeenCalled();
	});
});
