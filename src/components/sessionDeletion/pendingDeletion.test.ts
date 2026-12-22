import { describe, expect, it } from 'vite-plus/test';
import { canUndoDeletion, pendingDeletionOf } from './pendingDeletion';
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
		expect(
			pendingDeletionOf({
				item: { deletionDueAt: '2026-12-25T09:00:00Z' },
				user: { deleted: true }
			})
		).toEqual({ kind: 'account', dueAt: '2026-12-25T09:00:00Z' });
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
