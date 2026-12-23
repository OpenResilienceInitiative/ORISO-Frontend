// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	forgetMediaAiConsents,
	getCachedMediaAiConsent,
	giveMediaAiConsent,
	loadMediaAiConsent,
	revokeMediaAiConsent
} from './mediaAiConsentStore';

const apiGetMediaAiConsent = vi.fn();
const apiGiveMediaAiConsent = vi.fn();
const apiRevokeMediaAiConsent = vi.fn();
vi.mock('../../api/apiMediaAiConsent', () => ({
	apiGetMediaAiConsent: (roomId: string) => apiGetMediaAiConsent(roomId),
	apiGiveMediaAiConsent: (roomId: string) => apiGiveMediaAiConsent(roomId),
	apiRevokeMediaAiConsent: (roomId: string) => apiRevokeMediaAiConsent(roomId)
}));

const consent = (roomId: string, consented: boolean) => ({
	roomId,
	consented,
	consentedAt: consented ? '2026-12-20T10:00:00Z' : null,
	revokedAt: null
});

describe('media AI consent cache (#2976)', () => {
	beforeEach(() => forgetMediaAiConsents());
	afterEach(() => vi.clearAllMocks());

	it('asks the server once per room and keeps the answer in memory', async () => {
		apiGetMediaAiConsent.mockImplementation(async (roomId: string) =>
			consent(roomId, false)
		);

		await Promise.all([loadMediaAiConsent('!a'), loadMediaAiConsent('!a')]);
		await loadMediaAiConsent('!a');
		await loadMediaAiConsent('!b');

		expect(apiGetMediaAiConsent).toHaveBeenCalledTimes(2);
		expect(getCachedMediaAiConsent('!a')?.consented).toBe(false);
	});

	it('does not remember a failed read, so the next try asks again', async () => {
		apiGetMediaAiConsent
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(consent('!a', true));

		await expect(loadMediaAiConsent('!a')).rejects.toThrow('offline');
		expect(getCachedMediaAiConsent('!a')).toBeUndefined();
		await expect(loadMediaAiConsent('!a')).resolves.toMatchObject({
			consented: true
		});
	});

	it('updates the room after giving and revoking', async () => {
		apiGiveMediaAiConsent.mockResolvedValue(consent('!a', true));
		apiRevokeMediaAiConsent.mockResolvedValue(consent('!a', false));

		await giveMediaAiConsent('!a');
		expect(getCachedMediaAiConsent('!a')?.consented).toBe(true);
		await revokeMediaAiConsent('!a');
		expect(getCachedMediaAiConsent('!a')?.consented).toBe(false);
		expect(apiGetMediaAiConsent).not.toHaveBeenCalled();
	});

	it('forgets everything on logout', async () => {
		apiGiveMediaAiConsent.mockResolvedValue(consent('!a', true));
		await giveMediaAiConsent('!a');

		forgetMediaAiConsents();

		expect(getCachedMediaAiConsent('!a')).toBeUndefined();
	});
});
