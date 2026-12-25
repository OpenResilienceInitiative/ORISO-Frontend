import { describe, expect, it } from 'vite-plus/test';
import { keepUnchangedFeed } from './notificationFeedIdentity';

const row = (id: string, readAt: string | null = null) => ({
	id,
	createdAt: '2026-12-04T10:00:00Z',
	readAt
});

describe('keepUnchangedFeed', () => {
	it('returns the previous feed when a poll brings the same rows', () => {
		const existing = [row('2'), row('1')];
		expect(keepUnchangedFeed([row('2'), row('1')], existing)).toBe(
			existing
		);
	});

	it('returns a new feed with the unchanged rows kept when one row changed', () => {
		const existing = [row('2'), row('1')];
		const next = keepUnchangedFeed([row('2', 'now'), row('1')], existing);
		expect(next).not.toBe(existing);
		expect(next[0]).toEqual(row('2', 'now'));
		expect(next[1]).toBe(existing[1]);
	});

	it('returns a new feed when a row arrives or disappears', () => {
		const existing = [row('1')];
		expect(keepUnchangedFeed([row('2'), row('1')], existing)).toHaveLength(
			2
		);
		expect(keepUnchangedFeed([], existing)).toEqual([]);
	});

	it('returns a new feed when the order changes', () => {
		const existing = [row('1'), row('2')];
		const next = keepUnchangedFeed([existing[1], existing[0]], existing);
		expect(next).not.toBe(existing);
		expect(next.map((item) => item.id)).toEqual(['2', '1']);
	});
});
