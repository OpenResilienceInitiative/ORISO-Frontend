/**
 * #2976 (product decision, 30 Dec 2026): a picture goes to the AI provider
 * only if its sender had consented when sending it and has not revoked since.
 * Whatever is not known counts as "no".
 */
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	forgetSenderAiConsents,
	isCoveredBySenderAiConsent
} from './mediaAiSenderConsent';

const apiGetMediaAiSenderConsents = vi.hoisted(() => vi.fn());
vi.mock('../api/apiMediaAiSenderConsents', () => ({
	apiGetMediaAiSenderConsents: (roomId: string) =>
		apiGetMediaAiSenderConsents(roomId)
}));

const room = '!room:example.org';
const ada = '@ada:example.org';
const consentedAt = '2026-12-30T10:00:00Z';
const at = (iso: string) => Date.parse(iso);

const picture = (overrides = {}) => ({
	roomId: room,
	senderId: ada,
	sentAt: at('2026-12-30T10:00:01Z'),
	...overrides
});

describe('isCoveredBySenderAiConsent', () => {
	beforeEach(() => {
		forgetSenderAiConsents();
		apiGetMediaAiSenderConsents.mockReset();
		apiGetMediaAiSenderConsents.mockResolvedValue([
			{ matrixUserId: ada, consentedAt }
		]);
	});

	it('covers a picture sent under an active consent', async () => {
		await expect(isCoveredBySenderAiConsent(picture())).resolves.toBe(true);
		expect(apiGetMediaAiSenderConsents).toHaveBeenCalledWith(room);
	});

	it('does not cover a picture sent before the sender consented', async () => {
		await expect(
			isCoveredBySenderAiConsent(
				picture({ sentAt: at('2026-12-30T09:59:59Z') })
			)
		).resolves.toBe(false);
	});

	it('does not cover a sender without an active consent', async () => {
		await expect(
			isCoveredBySenderAiConsent(
				picture({ senderId: '@bob:example.org' })
			)
		).resolves.toBe(false);
	});

	it.each([
		['the request fails', () => Promise.reject(new Error('503'))],
		['the answer is no list', () => Promise.resolve({ consents: [] })],
		['the answer is empty', () => Promise.resolve(null)],
		[
			'the consent has no time',
			() => Promise.resolve([{ matrixUserId: ada, consentedAt: null }])
		],
		[
			'the time can not be read',
			() => Promise.resolve([{ matrixUserId: ada, consentedAt: 'soon' }])
		]
	])('does not cover anything when %s', async (_, answer) => {
		apiGetMediaAiSenderConsents.mockImplementation(answer);
		await expect(isCoveredBySenderAiConsent(picture())).resolves.toBe(
			false
		);
	});

	it.each([
		['room', { roomId: '' }],
		['sender', { senderId: undefined }],
		['time', { sentAt: Number.NaN }]
	])('does not ask, nor cover, without a %s', async (_, missing) => {
		await expect(
			isCoveredBySenderAiConsent(picture(missing))
		).resolves.toBe(false);
		expect(apiGetMediaAiSenderConsents).not.toHaveBeenCalled();
	});

	it('asks once for all pictures of a room that open together', async () => {
		const answers = await Promise.all(
			[1, 2, 3, 4, 5].map(() => isCoveredBySenderAiConsent(picture()))
		);
		expect(answers).toEqual([true, true, true, true, true]);
		expect(apiGetMediaAiSenderConsents).toHaveBeenCalledTimes(1);
	});

	it('asks at most twice when none of them is covered', async () => {
		apiGetMediaAiSenderConsents.mockResolvedValue([]);
		await Promise.all(
			[1, 2, 3, 4, 5].map(() => isCoveredBySenderAiConsent(picture()))
		);
		expect(
			apiGetMediaAiSenderConsents.mock.calls.length
		).toBeLessThanOrEqual(2);
	});

	it('does not trust an earlier "no" for a picture sent right after consenting', async () => {
		apiGetMediaAiSenderConsents.mockResolvedValueOnce([]);
		await expect(isCoveredBySenderAiConsent(picture())).resolves.toBe(
			false
		);
		await expect(isCoveredBySenderAiConsent(picture())).resolves.toBe(true);
	});

	it('does not trust an earlier "yes" for long: the sender may revoke', async () => {
		vi.useFakeTimers();
		try {
			await isCoveredBySenderAiConsent(picture());
			apiGetMediaAiSenderConsents.mockResolvedValue([]);
			vi.advanceTimersByTime(5_001);
			await expect(isCoveredBySenderAiConsent(picture())).resolves.toBe(
				false
			);
		} finally {
			vi.useRealTimers();
		}
	});

	it('asks again at once after this device changed a consent', async () => {
		await isCoveredBySenderAiConsent(picture());
		apiGetMediaAiSenderConsents.mockResolvedValue([]);
		forgetSenderAiConsents(room);
		await expect(isCoveredBySenderAiConsent(picture())).resolves.toBe(
			false
		);
	});
});
