import { describe, expect, it } from 'vite-plus/test';
import { counsellorInitials } from './counsellorAvatar';

describe('counsellorInitials', () => {
	it('prefers the public display name', () => {
		expect(
			counsellorInitials({
				displayName: 'Lena B.',
				firstName: 'Marie',
				lastName: 'Muster'
			})
		).toBe('LB');
	});

	it('falls back to first and last name, then the username', () => {
		expect(
			counsellorInitials({ firstName: 'Marie', lastName: 'Muster' })
		).toBe('MM');
		expect(counsellorInitials({ username: 'beraterin' })).toBe('B');
	});

	it('takes at most two letters and returns empty when nothing is known', () => {
		expect(counsellorInitials({ displayName: 'Anna Maria Lena' })).toBe(
			'AM'
		);
		expect(counsellorInitials({ displayName: '   ' })).toBe('');
	});

	it('keeps the letters to two when upper-casing grows them', () => {
		// `ﬃ` upper-cases to `FFI`, so picking two letters could leave four
		// characters in a field that promises one or two.
		expect(
			counsellorInitials({ firstName: '\uFB03na', lastName: '\u00DFenz' })
		).toBe('FF');
	});

	it('reads initials from letters only, ignoring a bracketed suffix', () => {
		// Practice names carry "(Übung)": the bracket is no initial.
		expect(counsellorInitials({ displayName: 'Alex (Übung)' })).toBe('A');
		expect(counsellorInitials({ displayName: 'Sam Muster (Übung)' })).toBe(
			'SM'
		);
		expect(counsellorInitials({ displayName: '„Kim“ – Team' })).toBe('KT');
		expect(counsellorInitials({ displayName: '(Übung)' })).toBe('Ü');
	});
});
