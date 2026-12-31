import { describe, expect, it } from 'vite-plus/test';
import {
	canUndoDeletion,
	isGuestAccessExpired,
	pendingDeletionOf
} from './pendingDeletion';
import { restoreRefusalOf } from './restoreRefusal';

describe('pendingDeletionOf', () => {
	it('is the chat deletion when the server sends a deletion date', () => {
		expect(
			pendingDeletionOf({
				item: {
					deletionDueAt: '2026-12-25T09:00:00Z',
					deletionRequestedBy: 'ADVICE_SEEKER'
				},
				user: { deleted: false }
			})
		).toEqual({ kind: 'chat', dueAt: '2026-12-25T09:00:00Z' });
	});

	it('is the account deletion when the advice seeker is deleted', () => {
		expect(
			pendingDeletionOf({ item: {}, user: { deleted: true } })
		).toEqual({ kind: 'account', dueAt: null });
	});

	// The account deletion takes every chat after its own window, a
	// chat already waiting for its own deletion included.
	it('never promises the later date of a chat deletion once the account is deleted', () => {
		expect(
			pendingDeletionOf({
				item: { deletionDueAt: '2026-12-25T09:00:00Z' },
				user: { deleted: true }
			})
		).toEqual({ kind: 'account', dueAt: null });
		expect(
			pendingDeletionOf({
				item: {
					deletionDueAt: '2026-12-25T09:00:00Z',
					liveChatDeletionDate: '2026-12-13T09:00:00Z'
				},
				user: { deleted: true, temporaryAccount: null }
			})
		).toEqual({ kind: 'account', dueAt: '2026-12-13T09:00:00Z' });
	});

	it('is nothing for an expired direct-link guest, whose chat stays (ADR-029 §5)', () => {
		expect(
			pendingDeletionOf({
				item: { deletionDueAt: null },
				user: { deleted: true, temporaryAccount: { deleted: true } }
			})
		).toBeNull();
	});

	it('is still the chat deletion when an expired guest had deleted the chat', () => {
		expect(
			pendingDeletionOf({
				item: { deletionDueAt: '2026-12-25T09:00:00Z' },
				user: { deleted: true, temporaryAccount: { deleted: true } }
			})
		).toEqual({ kind: 'chat', dueAt: '2026-12-25T09:00:00Z' });
	});

	it('is the account deletion of a guest whose temporary account still ran', () => {
		expect(
			pendingDeletionOf({
				item: {},
				user: { deleted: true, temporaryAccount: { deleted: false } }
			})
		).toEqual({ kind: 'account', dueAt: null });
	});

	it('uses the live-chat clean-up date for a deleted live-chat guest', () => {
		expect(
			pendingDeletionOf({
				item: { liveChatDeletionDate: '2026-12-13T09:00:00Z' },
				user: { deleted: true }
			})
		).toEqual({ kind: 'account', dueAt: '2026-12-13T09:00:00Z' });
	});

	it('is nothing for an ordinary chat or no session', () => {
		expect(
			pendingDeletionOf({
				item: { deletionDueAt: null },
				user: { deleted: false }
			})
		).toBeNull();
		expect(pendingDeletionOf(undefined)).toBeNull();
	});

	it('lets only a chat deletion be undone', () => {
		expect(canUndoDeletion({ kind: 'chat', dueAt: null })).toBe(true);
		expect(canUndoDeletion({ kind: 'account', dueAt: null })).toBe(false);
		expect(canUndoDeletion(null)).toBe(false);
	});

	it('ends with the window', () => {
		const pending = {
			kind: 'chat',
			dueAt: '2026-12-25T09:00:00Z'
		} as const;
		expect(
			canUndoDeletion(pending, Date.parse('2026-12-25T08:59:00Z'))
		).toBe(true);
		expect(
			canUndoDeletion(pending, Date.parse('2026-12-25T09:00:00Z'))
		).toBe(false);
	});
});

describe('isGuestAccessExpired', () => {
	it('is true once the account of a direct-link guest is gone', () => {
		expect(
			isGuestAccessExpired({
				user: { deleted: true, temporaryAccount: { deleted: true } }
			})
		).toBe(true);
	});

	it.each([
		['a guest who still has access', { temporaryAccount: {} }],
		[
			'a guest whose account still runs',
			{ deleted: true, temporaryAccount: { deleted: false } }
		],
		['a deleted registered account', { deleted: true }],
		['no temporary account', { temporaryAccount: null }]
	])('is false for %s', (_who, user) => {
		expect(isGuestAccessExpired({ user })).toBe(false);
	});

	it('is false for a group chat or no session', () => {
		expect(
			isGuestAccessExpired({
				isGroup: true,
				user: { temporaryAccount: { deleted: true } }
			})
		).toBe(false);
		expect(isGuestAccessExpired(null)).toBe(false);
	});
});

describe('restoreRefusalOf', () => {
	const response = (status: number, reason: string | null) =>
		new Response(null, {
			status,
			headers: reason ? { 'X-Reason': reason } : undefined
		});

	it('reads the two refusals of ADR-049 D3', () => {
		expect(
			restoreRefusalOf(response(409, 'SESSION_DELETION_PENDING'))
		).toBe('SESSION_DELETION_PENDING');
		expect(restoreRefusalOf(response(409, 'ACCOUNT_DELETED'))).toBe(
			'ACCOUNT_DELETED'
		);
	});

	it('ignores other conflicts and errors', () => {
		expect(restoreRefusalOf(response(409, 'OTHER'))).toBeNull();
		expect(restoreRefusalOf(response(500, 'ACCOUNT_DELETED'))).toBeNull();
		expect(restoreRefusalOf(new Error('CATCH_ALL'))).toBeNull();
		expect(restoreRefusalOf(null)).toBeNull();
	});
});

describe('pendingDeletionOf a Gesprächskreis (#2730)', () => {
	it('is pending once its owner deleted it, and nobody undoes that', () => {
		const pending = pendingDeletionOf({
			isGroup: true,
			item: { deletionDueAt: '2099-12-25T09:00:00Z' }
		});
		expect(pending).toEqual({
			kind: 'circle',
			dueAt: '2099-12-25T09:00:00Z'
		});
		expect(canUndoDeletion(pending)).toBe(false);
	});

	it('is not pending for any other group chat', () => {
		expect(
			pendingDeletionOf({ isGroup: true, item: { deletionDueAt: null } })
		).toBeNull();
	});
});
