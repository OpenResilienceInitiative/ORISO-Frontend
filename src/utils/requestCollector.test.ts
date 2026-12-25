// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { requestCollector, RequestLog } from './requestCollector';

const logged = (url: string) => new RequestLog(url, 'PUT').url;

describe('room updates in diagnostic reports', () => {
	it.each(['roomIds%5B%5D', 'roomIds[]', 'RoomIDs', 'roomId'])(
		'keeps %s private without rewriting unrelated parameters',
		(key) => {
			const base = '/service/users/sessions/room?page=1&' + key;
			expect(
				logged(base + '=%21one%3Atest%2C%21two%3Atest&tab=all')
			).toBe(base + '=[redacted]&tab=all');
		}
	);

	it('keeps the latest request first even when several consumers read the log', () => {
		logged('/first');
		logged('/second');
		const latest = () =>
			requestCollector
				.get()
				.slice(0, 2)
				.map((entry) => entry.url);
		expect(latest()).toEqual(['/second', '/first']);
		expect(latest()).toEqual(['/second', '/first']);
	});
});

/** The request log is shown in the DevToolbar; invite tokens stay out of it. */
describe('RequestLog keeps invite tokens out of the logged URL', () => {
	it('redacts the token however its key is cased', () => {
		expect(logged('/service/users/chat/15/assign?InviteToken=s3cret')).toBe(
			'/service/users/chat/15/assign?InviteToken=[redacted]'
		);
	});

	it('redacts the token when its key is percent-encoded', () => {
		expect(logged('/chat/15/assign?invite%54oken=s3cret')).not.toContain(
			's3cret'
		);
	});

	it('keeps the other parameters and the fragment', () => {
		expect(
			logged('/chat/15/assign?a=1&inviteToken=s3cret&b=two#part')
		).toBe('/chat/15/assign?a=1&inviteToken=[redacted]&b=two#part');
	});

	it('leaves a URL without a token unchanged', () => {
		const url = 'https://api.test.local/service/users/chat/15?a=1&b=%20x#f';
		expect(logged(url)).toBe(url);
	});

	/* #1684: an old invite link carries the token inside `gcid`, a new one in
	   the fragment; a logged page URL must not show either. */
	it('masks the token inside gcid and keeps the group number', () => {
		expect(logged('/login?gcid=19.s3cret&aid=7')).toBe(
			'/login?gcid=19.[redacted]&aid=7'
		);
	});

	it('leaves a number-only gcid as it is', () => {
		expect(logged('/login?gcid=19&aid=7')).toBe('/login?gcid=19&aid=7');
	});

	it('masks the token in the #gc= fragment of a new link', () => {
		expect(logged('/login?aid=7#gc=19.s3cret')).toBe(
			'/login?aid=7#gc=19.[redacted]'
		);
	});

	it('masks a percent-encoded gcid value', () => {
		expect(logged('/login?gcid=19%2Es3cret')).not.toContain('s3cret');
	});
});
