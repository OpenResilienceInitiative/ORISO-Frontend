// @vitest-environment oriso-jsdom

import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	forgetKnockDeclines,
	isQuietAfterDecline,
	messageOffer,
	rememberKnockDecline
} from './knockFallback';

describe('messageOffer: when the knock dialog offers "Nachricht hinterlassen"', () => {
	it('offers the message as soon as the counsellor declined', () => {
		expect(
			messageOffer({ phase: 'declined', waitedMs: 5_000, quiet: false })
		).toBe('declined');
	});

	it('offers nothing in the first minute of waiting, then the message', () => {
		expect(
			messageOffer({ phase: 'waiting', waitedMs: 59_999, quiet: false })
		).toBeNull();
		expect(
			messageOffer({ phase: 'waiting', waitedMs: 60_000, quiet: false })
		).toBe('unanswered');
	});

	it('says at once that the counsellor cannot talk when the person knocks again right after a decline', () => {
		expect(
			messageOffer({ phase: 'waiting', waitedMs: 2_000, quiet: true })
		).toBe('quiet');
	});

	it('offers nothing once the person is let in, quiet or not', () => {
		expect(
			messageOffer({ phase: 'admitted', waitedMs: 90_000, quiet: true })
		).toBeNull();
	});
});

describe('the decline memory of this device', () => {
	const t0 = Date.parse('2026-12-08T10:00:00Z');
	beforeEach(() => forgetKnockDeclines());

	it('keeps a declined conversation quiet for ten minutes, for this account only', () => {
		rememberKnockDecline('@berater:oriso', 42, t0);

		expect(isQuietAfterDecline('@berater:oriso', 42, t0 + 9 * 60_000)).toBe(
			true
		);
		expect(
			isQuietAfterDecline('@berater:oriso', 42, t0 + 10 * 60_000 + 1)
		).toBe(false);
		expect(isQuietAfterDecline('@berater:oriso', 43, t0 + 1_000)).toBe(
			false
		);
		expect(isQuietAfterDecline('@kollegin:oriso', 42, t0 + 1_000)).toBe(
			false
		);
	});

	it('survives a reload of the page in the same tab', async () => {
		rememberKnockDecline('@berater:oriso', 42, t0);
		vi.resetModules();
		const reloaded = await import('./knockFallback');

		expect(
			reloaded.isQuietAfterDecline('@berater:oriso', 42, t0 + 1_000)
		).toBe(true);
	});
});
