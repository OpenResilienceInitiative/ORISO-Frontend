// @vitest-environment oriso-jsdom
/** #2976: a "yes" from before must never pass for the answer of now. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { forgetSenderAiConsents } from '../services/mediaAiSenderConsent';
import { useSenderAiConsent } from './useSenderAiConsent';

const apiGetMediaAiSenderConsents = vi.hoisted(() => vi.fn());
vi.mock('../api/apiMediaAiSenderConsents', () => ({
	apiGetMediaAiSenderConsents
}));
vi.mock('../api/apiMediaAiPictureConsent', () => ({
	apiGetMediaAiPictureConsent: async () => ({ covered: true })
}));

const picture = {
	roomId: '!room:example.org',
	senderId: '@ada:example.org',
	messageTime: String(Date.parse('2026-12-30T10:00:01Z')),
	eventId: '$photo',
	contentUri: 'mxc://example.org/photo'
};
const given = [
	{ matrixUserId: '@ada:example.org', consentedAt: '2026-12-30T10:00:00Z' }
];

const renderConsent = () =>
	renderHook(({ needed }) => useSenderAiConsent(needed, picture), {
		initialProps: { needed: true }
	});
const settle = () => act(async () => {});

describe('useSenderAiConsent', () => {
	beforeEach(() => {
		act(() => forgetSenderAiConsents());
		apiGetMediaAiSenderConsents.mockReset();
		apiGetMediaAiSenderConsents.mockResolvedValue(given);
	});

	it('forgets its answer while the check is off: the sender may revoke', async () => {
		const { result, rerender } = renderConsent();
		await settle();
		expect(result.current.state).toBe('given');

		rerender({ needed: false });
		apiGetMediaAiSenderConsents.mockResolvedValue([]);
		act(() => forgetSenderAiConsents());
		rerender({ needed: true });
		expect(result.current.state).toBe('loading');
		await settle();
		expect(result.current.state).toBe('missing');
	});

	it('is open again right after the switch came back, before any answer', async () => {
		const { result, rerender } = renderConsent();
		await settle();
		rerender({ needed: false });
		await settle();
		rerender({ needed: true });

		expect(result.current.state).toBe('loading');
	});

	it('asks anew on "check again", not the answer from a moment ago', async () => {
		const { result } = renderConsent();
		await settle();
		apiGetMediaAiSenderConsents.mockResolvedValue([]);

		act(() => result.current.recheck());
		expect(result.current.state).toBe('loading');
		await settle();
		expect(result.current.state).toBe('missing');
	});

	it('follows a consent withdrawn on this device while the picture is on screen', async () => {
		const { result } = renderConsent();
		await settle();
		apiGetMediaAiSenderConsents.mockResolvedValue([]);

		act(() => forgetSenderAiConsents(picture.roomId));
		expect(result.current.state).toBe('loading');
		await settle();
		expect(result.current.state).toBe('missing');
	});
});
