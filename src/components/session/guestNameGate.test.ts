/**
 * #2988 — a live-chat guest keeps one name. Dirk's Staging test (11 Dec 2026):
 * a reopened tab lost the per-tab flag, the old name card came back with a
 * freshly rolled name, and confirming it overwrote the session alias. The gate
 * now trusts what the server already knows about the guest.
 */
import { describe, expect, it } from 'vite-plus/test';
import {
	guestNameIsSettled,
	guestOwnHeaderName,
	settledGuestName
} from './guestNameGate';

describe('guestNameIsSettled', () => {
	it('is settled when the server already holds a session alias', () => {
		expect(
			guestNameIsSettled({
				storedConfirmation: false,
				serverAlias: 'baer_jules_3873'
			})
		).toBe(true);
	});

	it('is settled when the guest has a login, even without an alias', () => {
		expect(
			guestNameIsSettled({
				storedConfirmation: false,
				serverAlias: undefined,
				login: 'baer_jules_3873'
			})
		).toBe(true);
	});

	it('is settled when the entry room stored the chosen name', () => {
		expect(
			guestNameIsSettled({
				storedConfirmation: false,
				entryName: 'Jules'
			})
		).toBe(true);
	});

	it('keeps the per-tab confirmation as one valid source', () => {
		expect(guestNameIsSettled({ storedConfirmation: true })).toBe(true);
	});

	it('is open only when nothing at all names the guest', () => {
		expect(
			guestNameIsSettled({
				storedConfirmation: false,
				serverAlias: '  ',
				entryName: null,
				login: ''
			})
		).toBe(false);
	});
});

describe('settledGuestName', () => {
	it('prefers the server alias', () => {
		expect(
			settledGuestName({
				serverAlias: 'Jules',
				entryName: 'other',
				login: 'baer_jules_3873'
			})
		).toBe('Jules');
	});

	it('falls back to the stored entry name, then the login', () => {
		expect(
			settledGuestName({ entryName: 'Jules', login: 'baer_jules_3873' })
		).toBe('Jules');
		expect(settledGuestName({ login: 'baer_jules_3873' })).toBe(
			'baer_jules_3873'
		);
	});

	it('never invents a name', () => {
		expect(settledGuestName({})).toBeNull();
	});
});

describe('guestOwnHeaderName', () => {
	it('names the guest from the alias, the cached alias or the login', () => {
		expect(
			guestOwnHeaderName({
				serverAlias: 'Jules',
				login: 'baer_jules_3873'
			})
		).toBe('Jules');
		expect(
			guestOwnHeaderName({
				cachedAlias: 'Jules',
				login: 'baer_jules_3873'
			})
		).toBe('Jules');
		expect(guestOwnHeaderName({ login: 'baer_jules_3873' })).toBe(
			'baer_jules_3873'
		);
	});

	it('stays empty rather than showing anybody else', () => {
		expect(guestOwnHeaderName({})).toBeNull();
	});
});
