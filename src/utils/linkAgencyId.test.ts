import { describe, expect, it } from 'vite-plus/test';
import { getLinkAgencyId, normalizeLinkAgencyId } from './linkAgencyId';

/*
 * A link pasted into a sentence, or passed on by a messenger, often arrives
 * with characters behind the agency number (`aid=2de`, `aid=2.`, `aid=2)`).
 * The server answers such an id with 400, which showed the person the
 * server-error page instead of the circle (Dev, 4 Dec 2026).
 */
describe('normalizeLinkAgencyId', () => {
	it.each([
		['2', '2'],
		['2de', '2'],
		[' 2 ', '2'],
		[' 2. ', '2'],
		['2.', '2'],
		['2)', '2'],
		['19,', '19'],
		// The digits stay as the link gave them.
		['02', '02']
	])('reads the agency number from "%s"', (value, expected) => {
		expect(normalizeLinkAgencyId(value)).toBe(expected);
	});

	it.each([['abc'], ['de2'], ['-3'], [''], ['   '], [null], [undefined]])(
		'names no agency for %j',
		(value) => {
			expect(normalizeLinkAgencyId(value)).toBeNull();
		}
	);
});

describe('getLinkAgencyId', () => {
	it.each([
		['?gcid=7.Zx9_made-up&aid=2de', 2],
		['?gcid=7.Zx9_made-up&aid=2.', 2],
		['?aid=02', 2],
		['?aid=0', null],
		['?aid=abc', null],
		['?gcid=7.Zx9_made-up', null]
	])('reads the link agency from %s', (search, expected) => {
		expect(getLinkAgencyId(search)).toBe(expected);
	});
});
