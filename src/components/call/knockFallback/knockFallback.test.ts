// @vitest-environment oriso-jsdom

import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	canDeclineWithMessage,
	forgetKnockBlocks,
	knockBlockedUntil,
	liftKnockBlock,
	messageOffer,
	quietUntil,
	readDeclinePreference,
	rememberDeclinePreference,
	rememberKnockBlock,
	stepQuietChoice
} from './knockFallback';

const NOW = new Date(2026, 11, 8, 14, 0).getTime();

describe('messageOffer: when the knock dialog offers "Nachricht hinterlassen" (Frank, 8 Dec 2026)', () => {
	it('offers it from the first second of waiting', () => {
		expect(
			messageOffer({ phase: 'waiting', blockedUntilMs: null, nowMs: NOW })
		).toBe('waiting');
	});

	it('offers it after a plain refusal', () => {
		expect(
			messageOffer({
				phase: 'declined',
				blockedUntilMs: null,
				nowMs: NOW
			})
		).toBe('declined');
	});

	it('says the counsellor is not reachable while a chosen block runs, and stops saying so after it', () => {
		const until = NOW + 30 * 60_000;
		expect(
			messageOffer({
				phase: 'declined',
				blockedUntilMs: until,
				nowMs: NOW
			})
		).toBe('blocked');
		expect(
			messageOffer({
				phase: 'declined',
				blockedUntilMs: until,
				nowMs: until + 1
			})
		).toBe('declined');
	});

	it('offers nothing before the knock or once the person is let in', () => {
		expect(
			messageOffer({ phase: 'ready', blockedUntilMs: null, nowMs: NOW })
		).toBeNull();
		expect(
			messageOffer({
				phase: 'admitted',
				blockedUntilMs: null,
				nowMs: NOW
			})
		).toBeNull();
	});
});

describe('"Störungen verhindern": the choice of minutes', () => {
	it('blocks nothing for "Aus" and until the chosen minute otherwise', () => {
		expect(quietUntil(0, NOW)).toBeNull();
		expect(quietUntil(30, NOW)).toBe(NOW + 30 * 60_000);
	});

	it('never lasts beyond midnight, however many minutes are typed (Frank, 8 Dec 2026)', () => {
		expect(quietUntil(24 * 60, NOW)).toBe(
			new Date(2026, 11, 9, 0, 0).getTime()
		);
	});

	it('"heute nicht mehr" lasts until midnight', () => {
		expect(quietUntil('today', NOW)).toBe(
			new Date(2026, 11, 9, 0, 0).getTime()
		);
	});

	it('steps through the list with − and +, from "Aus" to "heute nicht mehr"', () => {
		expect(stepQuietChoice(0, 'up')).toBe(10);
		expect(stepQuietChoice(10, 'down')).toBe(0);
		expect(stepQuietChoice(0, 'down')).toBe(0);
		expect(stepQuietChoice(120, 'up')).toBe('today');
		expect(stepQuietChoice('today', 'up')).toBe('today');
		expect(stepQuietChoice('today', 'down')).toBe(120);
		// A typed value steps to its neighbours in the list.
		expect(stepQuietChoice(20, 'up')).toBe(30);
		expect(stepQuietChoice(20, 'down')).toBe(15);
	});
});

describe('the block, kept on this device per account and conversation', () => {
	beforeEach(() => forgetKnockBlocks());

	it('holds until the chosen minute, for this account and conversation only', () => {
		const until = NOW + 30 * 60_000;
		rememberKnockBlock('@berater:oriso', 42, until, NOW);

		expect(knockBlockedUntil('@berater:oriso', 42, NOW + 60_000)).toBe(
			until
		);
		expect(knockBlockedUntil('@berater:oriso', 42, until + 1)).toBeNull();
		expect(knockBlockedUntil('@berater:oriso', 43, NOW)).toBeNull();
		expect(knockBlockedUntil('@kollegin:oriso', 42, NOW)).toBeNull();
	});

	it('can be lifted early by the counsellor', () => {
		rememberKnockBlock('@berater:oriso', 42, NOW + 30 * 60_000, NOW);
		liftKnockBlock('@berater:oriso', 42);
		expect(knockBlockedUntil('@berater:oriso', 42, NOW + 1_000)).toBeNull();
	});

	it('survives a reload of the page in the same tab', async () => {
		const until = NOW + 10 * 60_000;
		rememberKnockBlock('@berater:oriso', 42, until, NOW);
		vi.resetModules();
		const reloaded = await import('./knockFallback');

		expect(
			reloaded.knockBlockedUntil('@berater:oriso', 42, NOW + 1_000)
		).toBe(until);
	});
});

describe("the counsellor's last decline is offered again next time", () => {
	beforeEach(() => localStorage.clear());

	it('starts empty, "Aus" and without the emergency note, then keeps the last choice per account', () => {
		expect(readDeclinePreference('@berater:oriso')).toEqual({
			message: '',
			choice: 0,
			emergency: false
		});
		rememberDeclinePreference('@berater:oriso', {
			message: 'Bin in 10 Minuten da',
			choice: 30,
			emergency: true
		});

		expect(readDeclinePreference('@berater:oriso')).toEqual({
			message: 'Bin in 10 Minuten da',
			choice: 30,
			emergency: true
		});
		expect(readDeclinePreference('@kollegin:oriso')).toEqual({
			message: '',
			choice: 0,
			emergency: false
		});
	});
});

describe('canDeclineWithMessage (review, 9 Dec 2026)', () => {
	it('only for exactly one person knocking in a conversation the server confirms is not shared', () => {
		// Fail closed (Frank, 9 Dec 2026): only once UserService#1891 says
		// "not shared".
		expect(
			canDeclineWithMessage([{ appointmentConversation: false }])
		).toBe(true);
		expect(canDeclineWithMessage([{}])).toBe(false);
		expect(canDeclineWithMessage([{ appointmentConversation: null }])).toBe(
			false
		);
		expect(canDeclineWithMessage([])).toBe(false);
		expect(
			canDeclineWithMessage([
				{ appointmentConversation: false },
				{ appointmentConversation: false }
			])
		).toBe(false);
		expect(canDeclineWithMessage([{ appointmentConversation: true }])).toBe(
			false
		);
	});
});
