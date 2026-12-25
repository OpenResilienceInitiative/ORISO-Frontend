// @vitest-environment oriso-jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { setTokens } from '../auth/auth';
import {
	acceptProtectedGrant,
	setValueInCookie
} from '../sessionCookie/accessSessionCookie';
import { generateCsrfToken } from '../../utils/generateCsrfToken';
import { apiPutSessionData } from '../../api/apiPutSessionData';
import {
	applyRedeemSessionCredentials,
	assignInviteSessionDisplayName,
	buildInviteSessionAppUrl
} from './inviteLinkHelpers';

vi.mock('../auth/auth', () => ({
	setTokens: vi.fn()
}));

vi.mock('../sessionCookie/accessSessionCookie', () => ({
	setValueInCookie: vi.fn(),
	acceptProtectedGrant: vi.fn(),
	getAccountRevision: () => 'first'
}));

vi.mock('../../utils/generateCsrfToken', () => ({
	generateCsrfToken: vi.fn()
}));

vi.mock('../../api/apiPutSessionData', () => ({
	apiPutSessionData: vi.fn()
}));

const sessionResponse = {
	sessionId: 42,
	userName: 'anonymous-user',
	accessToken: 'access-token',
	refreshToken: 'refresh-token',
	expiresIn: 300,
	refreshExpiresIn: 600
};

describe('invite-link Matrix session handoff', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('admits a redeemed guest without installing browser-readable tokens', async () => {
		vi.stubGlobal('__ORISO_RUNTIME_CONFIG__', {
			REACT_APP_SESSION_MODE: 'active'
		});
		try {
			vi.mocked(acceptProtectedGrant).mockResolvedValueOnce(true);
			await applyRedeemSessionCredentials(sessionResponse);
			expect(acceptProtectedGrant).toHaveBeenCalledWith(
				'access-token',
				'refresh-token',
				expect.any(Function)
			);
			expect(setTokens).not.toHaveBeenCalled();
			expect(generateCsrfToken).toHaveBeenCalledWith(true);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('stores only identity tokens and routes by session id', async () => {
		await applyRedeemSessionCredentials(sessionResponse);

		expect(setTokens).toHaveBeenCalledWith(
			'access-token',
			300,
			'refresh-token',
			600
		);
		expect(setValueInCookie).not.toHaveBeenCalled();
		expect(generateCsrfToken).toHaveBeenCalledWith(true);
		expect(buildInviteSessionAppUrl(42)).toBe(
			`${window.location.origin}/sessions/user/view/session/42`
		);
	});

	it('keeps the invite contract free of Rocket.Chat response fields', () => {
		const apiSource = readFileSync(
			join(process.cwd(), 'src/api/apiRedeemInviteLink.ts'),
			'utf8'
		);
		const helperSource = readFileSync(
			join(process.cwd(), 'src/components/invite/inviteLinkHelpers.ts'),
			'utf8'
		);

		expect(`${apiSource}\n${helperSource}`).not.toMatch(
			/rcUserId|rcToken|rcGroupId|rc_uid|rc_token/
		);
	});
});

/* #2988 (Frank, 11 Dec 2026): a live-chat guest has one identity. The login
   User-ID is their name; the session alias written after a redeem on arrival
   is that same string, never a three-word display spelling of it. */
describe('session alias for a server-created invite session (#2988)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('stores the redeemed login itself as the session alias', async () => {
		vi.mocked(apiPutSessionData).mockResolvedValue(undefined);

		const stored = await assignInviteSessionDisplayName(
			sessionResponse,
			'baer_jules_3873'
		);

		expect(stored).toBe('baer_jules_3873');
		expect(apiPutSessionData).toHaveBeenCalledTimes(1);
		expect(apiPutSessionData).toHaveBeenCalledWith(42, {
			displayName: 'baer_jules_3873'
		});
	});

	it('never stores a second, three-word name next to the login', async () => {
		vi.mocked(apiPutSessionData).mockResolvedValue(undefined);

		await assignInviteSessionDisplayName(
			sessionResponse,
			'baer_jules_3873'
		);

		const [, body] = vi.mocked(apiPutSessionData).mock.calls[0];
		expect(body.displayName).not.toMatch(/\s/);
		expect(body.displayName).toBe('baer_jules_3873');
	});

	// The name is a courtesy; the chat is not. A failed write must not cost
	// the guest their session.
	it('resolves to null when the write fails', async () => {
		vi.mocked(apiPutSessionData).mockRejectedValue(new Error('offline'));

		await expect(
			assignInviteSessionDisplayName(sessionResponse, 'baer_jules_3873')
		).resolves.toBeNull();
	});
});
