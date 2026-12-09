// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { FETCH_ERRORS } from '../../../api/fetchData';

const logout = vi.hoisted(() => vi.fn(() => Promise.resolve(null)));
vi.mock('../../logout/logout', () => ({ logout }));
const tones = vi.hoisted(() => ({ stopOrisoTones: vi.fn() }));
vi.mock('../../../utils/sound/orisoTones', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../../utils/sound/orisoTones')
	>()),
	...tones
}));

const {
	QUEUE_EXPIRED_NOTICE,
	expiredQueueStartPath,
	isQueueGone,
	leaveExpiredQueue
} = await import('./queueExpiry');

/*
 * Staging demo, Dec 2026: a guest inactive in the live-chat queue for 15
 * minutes is thrown out. The server deletes the access; the guest lands on
 * the first screen of their invite link with a notice to register again.
 */
afterEach(() => {
	localStorage.clear();
	logout.mockClear();
	tones.stopOrisoTones.mockClear();
});

describe('a guest whose place in the queue ran out', () => {
	it('is told so by the server, or finds their access gone', () => {
		expect(isQueueGone({ answer: { queueExpired: true } })).toBe(true);
		expect(isQueueGone({ answer: { queueExpired: false } })).toBe(false);
		expect(isQueueGone({ answer: {} })).toBe(false);
		for (const gone of [
			FETCH_ERRORS.UNAUTHORIZED,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.NO_MATCH
		])
			expect(isQueueGone({ error: new Error(gone) })).toBe(true);
		// A hiccup is not an expiry.
		expect(isQueueGone({ error: new Error('TIMEOUT') })).toBe(false);
		expect(isQueueGone({ error: 'x' })).toBe(false);
	});

	it('goes back to the first screen of the invite link that brought them', () => {
		localStorage.setItem('oriso.invite.session.abc', '42');
		expect(expiredQueueStartPath(42, '/sessions/user/view')).toBe(
			`/invite/abc?notice=${QUEUE_EXPIRED_NOTICE}`
		);
	});

	it('stays on the invite page it is on, or goes to the entry page', () => {
		expect(expiredQueueStartPath(7, '/invite/xyz/topic')).toBe(
			`/invite/xyz/topic?notice=${QUEUE_EXPIRED_NOTICE}`
		);
		expect(expiredQueueStartPath(7, '/sessions/user/view', '/')).toBe(
			`/?notice=${QUEUE_EXPIRED_NOTICE}`
		);
	});

	it('is signed out with the notice, and hears nothing more', async () => {
		await leaveExpiredQueue(7, '/invite/xyz');
		expect(tones.stopOrisoTones).toHaveBeenCalled();
		expect(logout).toHaveBeenCalledWith(
			true,
			`/invite/xyz?notice=${QUEUE_EXPIRED_NOTICE}`
		);
	});
});
