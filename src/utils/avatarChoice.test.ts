import { afterEach, describe, expect, it } from 'vite-plus/test';
import { ALL_ANIMAL_FILES } from './pseudonymGenerator';
import {
	avatarFileOfId,
	avatarIdOfFile,
	chosenAvatarOf,
	counsellorChoiceOf,
	counsellorMotifFilesOf,
	COUNSELLOR_MOTIF_FILES,
	ownAskerAvatar,
	personAvatarChoiceOf
} from './avatarChoice';
import { generateAvatarForUser } from './pseudonymGenerator';
import { setActiveAvatarSets } from './avatarSets';

describe('avatarChoice (#1240)', () => {
	it('maps the stored id to the app file and back', () => {
		expect(avatarFileOfId('magpie')).toBe('magpie.svg');
		// The app ships this one capitalised; Admin and the backend store `nightingale`.
		expect(avatarFileOfId('nightingale')).toBe('Nightingale.svg');
		expect(avatarIdOfFile('Nightingale.svg')).toBe('nightingale');
		expect(avatarFileOfId('unicorn')).toBeNull();
		expect(avatarFileOfId(null)).toBeNull();
	});

	it('offers counsellors exactly the Admin motif set', () => {
		expect(COUNSELLOR_MOTIF_FILES).not.toContain('crane.svg');
		expect(COUNSELLOR_MOTIF_FILES).toHaveLength(
			ALL_ANIMAL_FILES.length - 1
		);
	});

	it('reads an advice seeker animal and a counsellor motif', () => {
		expect(chosenAvatarOf({ avatarId: 'fox' })).toEqual({
			file: 'fox.svg',
			kind: 'animal'
		});
		expect(chosenAvatarOf({ avatarKind: 'ICON', avatarId: 'fox' })).toEqual(
			{
				file: 'fox.svg',
				kind: 'motif'
			}
		);
	});

	it('falls back to the default without a usable choice', () => {
		expect(chosenAvatarOf({})).toBeNull();
		expect(chosenAvatarOf(null)).toBeNull();
		expect(
			chosenAvatarOf({ avatarKind: 'INITIALS', avatarId: null })
		).toEqual({ kind: 'initials' });
		expect(
			chosenAvatarOf({ avatarKind: 'ICON', avatarId: 'unicorn' })
		).toEqual({ kind: 'initials' });
		expect(
			chosenAvatarOf({ avatarKind: 'PICTURE', avatarId: 'picture-1' })
		).toBeNull();
	});
});

describe('counsellorChoiceOf', () => {
	it('keeps a chosen motif and explicit initials', () => {
		expect(counsellorChoiceOf({ kind: 'motif', file: 'fox.svg' })).toEqual({
			kind: 'motif',
			file: 'fox.svg'
		});
		expect(counsellorChoiceOf({ kind: 'initials' })).toEqual({
			kind: 'initials'
		});
	});

	it('shows a counsellor without any choice on the primary pair as initials', () => {
		expect(counsellorChoiceOf(null)).toEqual({ kind: 'initials' });
		expect(counsellorChoiceOf(undefined)).toEqual({ kind: 'initials' });
	});

	it('moves a legacy animal pick onto the primary pair, keeping the icon', () => {
		expect(counsellorChoiceOf({ kind: 'animal', file: 'fox.svg' })).toEqual(
			{
				kind: 'motif',
				file: 'fox.svg'
			}
		);
	});

	it('never offers the crane, which is outside the counsellor motif set', () => {
		expect(
			counsellorChoiceOf({ kind: 'animal', file: 'crane.svg' })
		).toEqual({ kind: 'initials' });
	});
});

describe('ownAskerAvatar (FE#2209: one animal everywhere)', () => {
	it('shows the animal the person picked, on the palette of their id', () => {
		const derived = generateAvatarForUser('guest-1');
		expect(ownAskerAvatar('guest-1', { avatarId: 'lamb' })).toEqual({
			...derived,
			file: 'lamb.svg'
		});
	});

	it('falls back to the animal derived from the id without a pick', () => {
		expect(ownAskerAvatar('guest-1', null)).toEqual(
			generateAvatarForUser('guest-1')
		);
		expect(ownAskerAvatar('guest-1', { avatarId: 'unicorn' })).toEqual(
			generateAvatarForUser('guest-1')
		);
	});

	describe('personAvatarChoiceOf (Frank, 2026-12-01)', () => {
		it('gives a counsellor who never chose their initials', () => {
			expect(personAvatarChoiceOf(null, true)).toEqual({
				kind: 'initials'
			});
			expect(
				personAvatarChoiceOf({ avatarKind: null, avatarId: null }, true)
			).toEqual({ kind: 'initials' });
		});

		it('keeps an advice seeker without a choice on the derived animal', () => {
			expect(personAvatarChoiceOf(null, false)).toBeNull();
			expect(personAvatarChoiceOf({ avatarId: 'fox' }, false)).toEqual({
				kind: 'animal',
				file: 'fox.svg'
			});
		});

		it('keeps a counsellor chosen motif unchanged', () => {
			expect(
				personAvatarChoiceOf(
					{ avatarKind: 'ICON', avatarId: 'owl' },
					true
				)
			).toEqual({ kind: 'motif', file: 'owl.svg' });
		});
	});
});

describe('counsellorChoiceOf under an admin-chosen set (ORISO-Admin#1527)', () => {
	afterEach(() => setActiveAvatarSets(undefined));

	it('falls back to initials for a motif outside the chosen set', () => {
		expect(
			counsellorChoiceOf({ kind: 'motif', file: 'fox.svg' }, 'persons')
		).toEqual({ kind: 'initials' });
		expect(
			counsellorChoiceOf({ kind: 'animal', file: 'fox.svg' }, 'geometry')
		).toEqual({ kind: 'initials' });
	});

	it('keeps a motif from the chosen set', () => {
		expect(
			counsellorChoiceOf(
				{ kind: 'motif', file: 'geometry-circle-1.svg' },
				'geometry'
			)
		).toEqual({ kind: 'motif', file: 'geometry-circle-1.svg' });
	});

	it('keeps a stored triangle under geometry, though it is offered no more', () => {
		const triangle = {
			kind: 'motif' as const,
			file: 'geometry-triangle-1.svg'
		};
		expect(counsellorMotifFilesOf('geometry')).not.toContain(triangle.file);
		expect(counsellorChoiceOf(triangle, 'geometry')).toEqual(triangle);
		expect(counsellorChoiceOf(triangle, 'persons')).toEqual({
			kind: 'initials'
		});
	});

	it('shows everyone initials when the admin chose initials', () => {
		expect(
			counsellorChoiceOf({ kind: 'motif', file: 'fox.svg' }, 'initials')
		).toEqual({ kind: 'initials' });
	});

	it('reads the resolved tenant when no set is passed', () => {
		setActiveAvatarSets({ avatarSetCounsellors: 'persons' });
		expect(counsellorChoiceOf({ kind: 'motif', file: 'fox.svg' })).toEqual({
			kind: 'initials'
		});
	});
});

describe('personAvatarChoiceOf under an admin-chosen set (profile header, participant stacks; ORISO-Admin#1527)', () => {
	afterEach(() => setActiveAvatarSets(undefined));
	const fox = { avatarKind: 'ICON', avatarId: avatarIdOfFile('fox.svg') };

	it('applies the chosen counsellor set to a counsellor', () => {
		setActiveAvatarSets({ avatarSetCounsellors: 'geometry' });
		expect(personAvatarChoiceOf(fox, true)).toEqual({ kind: 'initials' });
	});

	it('keeps an advice seeker on their own pick', () => {
		setActiveAvatarSets({ avatarSetCounsellors: 'geometry' });
		expect(personAvatarChoiceOf(fox, false)).toEqual(chosenAvatarOf(fox));
	});

	it('gives a counsellor without a pick their initials under any set', () => {
		setActiveAvatarSets({ avatarSetCounsellors: 'geometry' });
		expect(personAvatarChoiceOf({}, true)).toEqual({ kind: 'initials' });
	});
});
