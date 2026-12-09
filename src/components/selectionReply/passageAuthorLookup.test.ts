import { describe, expect, it } from 'vite-plus/test';

import { passageAuthorLookup } from './passageAuthorLookup';

describe('passageAuthorLookup', () => {
	it('names the author of the marked message, empty when unknown', () => {
		const authorFor = passageAuthorLookup([
			{ _id: '$a', displayName: 'Lena' },
			{ _id: '$b', displayName: null }
		]);
		expect(authorFor('$a')).toBe('Lena');
		expect(authorFor('$b')).toBe('');
		expect(authorFor('$x')).toBe('');
		expect(passageAuthorLookup(null)('$a')).toBe('');
	});
});
