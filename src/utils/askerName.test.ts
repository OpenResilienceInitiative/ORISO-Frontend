import { describe, expect, it } from 'vite-plus/test';
import {
	animalFileOfAskerName,
	askerAvatarOf,
	askerNameOf,
	slugifyNameFragment
} from './askerName';
import { generateAvatarForUser, generatePseudonym } from './pseudonymGenerator';
import { encodeUsername } from './encryptionHelpers';
import { toRegistrationUsername } from '../components/registration/accountData/registrationUsername';

/*
 * ADR-0xx (Frank, 1 Dec 2026): an advice seeker has ONE name, the generated
 * username, and the animal is read from that name. These tests pin the
 * reading direction: name → animal, never animal → a second name.
 */
describe('askerName', () => {
	describe('animalFileOfAskerName', () => {
		it('reads the animal from the first part of the username', () => {
			expect(animalFileOfAskerName('wolf_sandy_6095')).toBe('wolf.svg');
			expect(animalFileOfAskerName('katze_mika_1234')).toBe('cat.svg');
		});

		it('reads German umlaut spellings the generator writes', () => {
			expect(animalFileOfAskerName('loewe_mika_1234')).toBe('lion.svg');
		});

		it('reads multi-word animals and prefers the longest match', () => {
			expect(animalFileOfAskerName('guinea_pig_tom_1234')).toBe(
				'guinea-pig.svg'
			);
		});

		it('reads an encoded Matrix-style username', () => {
			expect(
				animalFileOfAskerName(encodeUsername('wolf_sandy_6095'))
			).toBe('wolf.svg');
		});

		it('answers undefined for a name that does not start with an animal', () => {
			expect(animalFileOfAskerName('ralph.wiggum')).toBeUndefined();
			expect(animalFileOfAskerName('wolfgang_1234')).toBeUndefined();
			expect(animalFileOfAskerName('')).toBeUndefined();
			expect(animalFileOfAskerName(undefined)).toBeUndefined();
		});

		it('finds the animal of every username the generator suggests', () => {
			for (const lang of ['de', 'en', 'fr', 'es']) {
				for (let i = 0; i < 200; i++) {
					const identity = generatePseudonym(lang);
					expect(
						animalFileOfAskerName(toRegistrationUsername(identity))
					).toBe(identity.avatar.file);
				}
			}
		});
	});

	describe('askerNameOf', () => {
		it('is the username as written, digits included', () => {
			expect(askerNameOf('wolf_sandy_6095')).toBe('wolf_sandy_6095');
		});

		it('decodes an encoded username', () => {
			expect(askerNameOf(encodeUsername('wolf_sandy_6095'))).toBe(
				'wolf_sandy_6095'
			);
		});

		it('never passes on a login handle', () => {
			expect(askerNameOf('someone@example.invalid')).toBe('');
			expect(askerNameOf('@wolf_sandy_6095:oriso.org')).toBe('');
			expect(askerNameOf('   ')).toBe('');
			expect(askerNameOf(undefined)).toBe('');
		});

		/* Review of FE#2346 checkpoint: an enc. value that does not decode
		   is an account handle, not a name. */
		it.each([
			'enc.!!!!',
			'enc.1234',
			encodeUsername(encodeUsername('kim'))
		])('never passes on the undecodable value %s', (raw) => {
			expect(askerNameOf(raw)).toBe('');
		});
	});

	describe('askerAvatarOf', () => {
		it('draws the animal the username names, on the colours of the seed', () => {
			const derived = generateAvatarForUser('@seed:oriso.org');
			expect(
				askerAvatarOf({
					seed: '@seed:oriso.org',
					username: 'wolf_sandy_6095'
				})
			).toEqual({ ...derived, file: 'wolf.svg' });
		});

		it('keeps an animal the person picked in their profile', () => {
			expect(
				askerAvatarOf({
					seed: 's',
					username: 'wolf_sandy_6095',
					choice: { kind: 'animal', file: 'fox.svg' }
				}).file
			).toBe('fox.svg');
		});

		it('falls back to the seed-derived animal for a name without one', () => {
			expect(
				askerAvatarOf({ seed: 's', username: 'ralph.wiggum' })
			).toEqual(generateAvatarForUser('s'));
		});
	});

	it('slugifies like the username generator', () => {
		expect(slugifyNameFragment('Löwe Mika')).toBe('loewe_mika');
		expect(slugifyNameFragment('Caballito de mar')).toBe(
			'caballito_de_mar'
		);
	});
});

describe('an existing typed ID that looks like colour + shape (review on #3104)', () => {
	it('keeps the animal the person picked', () => {
		const avatar = askerAvatarOf({
			seed: 'u-1',
			username: 'blue_star_1234',
			choice: { kind: 'animal', file: 'fox.svg' }
		});
		expect(avatar.file).toBe('fox.svg');
	});
});
