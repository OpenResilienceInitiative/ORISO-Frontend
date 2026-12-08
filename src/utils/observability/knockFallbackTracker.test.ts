// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	recordKnockFallbackChosen,
	recordKnockFallbackOffered,
	recordKnockRing,
	resetKnockFallbackTrackerForTests
} from './knockFallbackTracker';

const mocks = vi.hoisted(() => {
	const add = vi.fn();
	const createCounter = vi.fn(() => ({ add }));
	const getMeter = vi.fn(() => ({ createCounter }));
	return { add, createCounter, getMeter };
});

vi.mock('@opentelemetry/api', () => ({
	metrics: { getMeter: mocks.getMeter }
}));

describe('knockFallbackTracker (B14)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetKnockFallbackTrackerForTests();
	});

	it('does not touch the meter at import time', async () => {
		vi.resetModules();
		await import('./knockFallbackTracker');
		expect(mocks.getMeter).not.toHaveBeenCalled();
	});

	it('counts an offer and a choice of "Nachricht hinterlassen" by reason only', () => {
		recordKnockFallbackOffered('unanswered');
		recordKnockFallbackChosen('unanswered');

		expect(mocks.getMeter).toHaveBeenCalledWith('call-fallback');
		expect(mocks.createCounter).toHaveBeenCalledWith(
			'call_fallback_offered',
			expect.objectContaining({ description: expect.any(String) })
		);
		expect(mocks.createCounter).toHaveBeenCalledWith(
			'call_fallback_chosen',
			expect.objectContaining({ description: expect.any(String) })
		);
		expect(mocks.add).toHaveBeenNthCalledWith(1, 1, {
			reason: 'unanswered'
		});
		expect(mocks.add).toHaveBeenNthCalledWith(2, 1, {
			reason: 'unanswered'
		});
	});

	it('counts each new knock on the counsellor side: after a decline or not, audible or not', () => {
		recordKnockRing({ afterDecline: true, audible: false });

		expect(mocks.createCounter).toHaveBeenCalledWith(
			'call_knock_ring',
			expect.objectContaining({ description: expect.any(String) })
		);
		expect(mocks.add).toHaveBeenCalledWith(1, {
			after_decline: 'true',
			audible: 'false'
		});
	});

	it('never breaks the call flow when telemetry fails', () => {
		mocks.getMeter.mockImplementationOnce(() => {
			throw new Error('no provider');
		});
		expect(() => recordKnockFallbackOffered('declined')).not.toThrow();
	});
});
