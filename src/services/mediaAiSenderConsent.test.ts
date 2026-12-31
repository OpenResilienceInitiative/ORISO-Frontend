/**
 * #2976 (product decision, 30 Dec 2026): a picture goes to the AI provider
 * only if its sender had consented when sending it and has not revoked since.
 * Whatever is not known counts as "no". A forwarded picture also needs the
 * consent of its first sender (31 Dec 2026).
 */
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	consentChanges,
	forgetSenderAiConsents,
	isCoveredBySenderAiConsent,
	subscribeToConsentChanges
} from './mediaAiSenderConsent';

const apiGetMediaAiSenderConsents = vi.hoisted(() => vi.fn());
vi.mock('../api/apiMediaAiSenderConsents', () => ({
	apiGetMediaAiSenderConsents: (roomId: string) =>
		apiGetMediaAiSenderConsents(roomId)
}));

const apiGetMediaAiPictureConsent = vi.hoisted(() => vi.fn());
vi.mock('../api/apiMediaAiPictureConsent', () => ({
	apiGetMediaAiPictureConsent
}));

const room = '!room:example.org';
const ada = '@ada:example.org';
const consentedAt = '2026-12-30T10:00:00Z';
const at = (iso: string) => Date.parse(iso);

const picture = (overrides = {}) => ({
	roomId: room,
	senderId: ada,
	sentAt: at('2026-12-30T10:00:01Z'),
	eventId: '$photo',
	contentUri: 'mxc://example.org/photo',
	...overrides
});

describe('isCoveredBySenderAiConsent', () => {
	beforeEach(() => {
		forgetSenderAiConsents();
		apiGetMediaAiSenderConsents.mockReset();
		apiGetMediaAiSenderConsents.mockResolvedValue([
			{ matrixUserId: ada, consentedAt }
		]);
		apiGetMediaAiPictureConsent.mockReset();
		apiGetMediaAiPictureConsent.mockResolvedValue({ covered: true });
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
		['time', { sentAt: Number.NaN }],
		['message id', { eventId: undefined }],
		['file', { contentUri: undefined }]
	])('does not ask, nor cover, without a %s', async (_, missing) => {
		await expect(
			isCoveredBySenderAiConsent(picture(missing))
		).resolves.toBe(false);
		expect(apiGetMediaAiSenderConsents).not.toHaveBeenCalled();
	});

	describe('the service has the last word on each picture', () => {
		it('hands over what it needs to look the picture up', async () => {
			await isCoveredBySenderAiConsent(picture());
			expect(apiGetMediaAiPictureConsent).toHaveBeenCalledWith({
				roomId: room,
				eventId: '$photo',
				contentUri: 'mxc://example.org/photo',
				originEventId: undefined
			});
		});

		it.each([
			['says no', () => Promise.resolve({ covered: false })],
			['fails', () => Promise.reject(new Error('503'))],
			['answers nothing', () => Promise.resolve(undefined)],
			[
				'answers something else',
				() => Promise.resolve({ covered: 'yes' })
			]
		])('does not cover a picture when it %s', async (_, answer) => {
			apiGetMediaAiPictureConsent.mockImplementation(answer);
			await expect(isCoveredBySenderAiConsent(picture())).resolves.toBe(
				false
			);
		});

		it('is not asked when the sender did not consent', async () => {
			apiGetMediaAiSenderConsents.mockResolvedValue([]);
			await isCoveredBySenderAiConsent(picture());
			expect(apiGetMediaAiPictureConsent).not.toHaveBeenCalled();
		});
	});

	describe('a forwarded picture', () => {
		it('names the message it was made from, so its sender is asked too', async () => {
			await expect(
				isCoveredBySenderAiConsent(
					picture({ forwardOriginEventId: '$original' })
				)
			).resolves.toBe(true);
			expect(apiGetMediaAiPictureConsent).toHaveBeenCalledWith(
				expect.objectContaining({ originEventId: '$original' })
			);
		});

		it('is not covered when it does not say what it was made from', async () => {
			await expect(
				isCoveredBySenderAiConsent(
					picture({ forwardOriginEventId: null })
				)
			).resolves.toBe(false);
			expect(apiGetMediaAiPictureConsent).not.toHaveBeenCalled();
		});
	});

	it('does not share an earlier "yes" when it is to look again', async () => {
		await isCoveredBySenderAiConsent(picture());
		apiGetMediaAiSenderConsents.mockResolvedValue([]);
		await expect(
			isCoveredBySenderAiConsent(picture(), { fresh: true })
		).resolves.toBe(false);
	});

	it('tells pictures on screen about a change made on this device', () => {
		const listener = vi.fn();
		const stop = subscribeToConsentChanges(listener);
		const before = consentChanges();
		forgetSenderAiConsents(room);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(consentChanges()).not.toBe(before);
		stop();
		forgetSenderAiConsents(room);
		expect(listener).toHaveBeenCalledTimes(1);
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
