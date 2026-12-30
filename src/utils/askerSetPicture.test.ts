import { describe, expect, it, vi } from 'vitest';
import { generatePseudonym } from './anonName/engine';
import { avatarFilesOfSet, setActiveAvatarSets } from './avatarSets';
import {
	askerIdentityInSet,
	askerPictureCanChange,
	askerPictureToStore,
	keepAskerPicture,
	newAskerIdentity,
	nextAskerIdentity,
	nextAskerPicture,
	withTypedAskerName
} from './askerSetPicture';
import { toRegistrationUsername } from '../components/registration/accountData/registrationUsername';
import { geometryOfAskerName, personsOfAskerName } from './anonName/setNames';

const geometry = avatarFilesOfSet('geometry');
const persons = avatarFilesOfSet('persons');

describe('asker picture from the admin-chosen set (ORISO-Admin#1527, slice 5)', () => {
	it('animals: the picture is the animal the User-ID names, as before', () => {
		const identity = newAskerIdentity('de', 'animals');
		expect(avatarFilesOfSet('animals')).toContain(identity.avatar.file);
		expect(askerPictureToStore(identity.avatar)).toBeNull();
	});

	it('persons: the name is colour + given name + number, the picture a person on that colour', () => {
		for (let i = 0; i < 20; i++) {
			const identity = newAskerIdentity('de', 'persons');
			const username = toRegistrationUsername(identity);
			expect(persons).toContain(identity.avatar.file);
			expect(username).toMatch(/^[a-z]+_[a-z]+(?:_[a-z]+)*_[1-9]\d{3}$/);
			expect(personsOfAskerName(username)?.colour.hex).toBe(
				identity.avatar.bg
			);
		}
	});

	it('"Avatar" under persons shows another person, never an animal', () => {
		const first = newAskerIdentity('de', 'persons');
		for (let i = 0; i < 20; i++) {
			const next = nextAskerPicture(first.avatar, 'persons');
			expect(persons).toContain(next.file);
			expect(next.bg).toBe(first.avatar.bg);
			expect(next.file).not.toBe(first.avatar.file);
		}
	});

	it('"Avatar" under animals keeps the animal and changes only the colours', () => {
		const first = newAskerIdentity('de', 'animals');
		expect(nextAskerPicture(first.avatar, 'animals').file).toBe(
			first.avatar.file
		);
	});

	it('a typed User-ID that names an animal draws it under animals only', () => {
		const animals = newAskerIdentity('de', 'animals');
		expect(
			withTypedAskerName(animals, 'owl_mika_1234', 'animals').avatar.file
		).toBe('owl.svg');
		const figures = newAskerIdentity('de', 'geometry');
		expect(withTypedAskerName(figures, 'owl_mika_1234', 'geometry')).toBe(
			figures
		);
		const people = newAskerIdentity('de', 'persons');
		expect(withTypedAskerName(people, 'owl_mika_1234', 'persons')).toBe(
			people
		);
	});

	it('nothing is stored for an animal: the User-ID names it', () => {
		expect(
			askerPictureToStore({
				file: 'owl.svg',
				bg: '#fff',
				iconColor: '#000'
			})
		).toBeNull();
	});

	it('a picture of the geometry or persons set is stored as its id', () => {
		expect(
			askerPictureToStore(
				{
					file: 'geometry-circle-2.svg',
					bg: '#fff',
					iconColor: '#000'
				},
				'geometry'
			)
		).toBe('geometry-circle-2');
	});
});

describe('keepAskerPicture', () => {
	it('saves the picture once the account exists', async () => {
		const save = vi.fn().mockResolvedValue(undefined);
		await keepAskerPicture(save, 'person-1089458');
		expect(save).toHaveBeenCalledWith('person-1089458');
	});

	it('saves nothing when there is nothing to store', async () => {
		const save = vi.fn();
		await keepAskerPicture(save, null);
		expect(save).not.toHaveBeenCalled();
	});

	it('a failed save never fails the registration', async () => {
		const save = vi.fn().mockRejectedValue(new Error('500'));
		await expect(
			keepAskerPicture(save, 'person-1089458')
		).resolves.toBeUndefined();
	});

	it('a stalled save is not waited for beyond the bound', async () => {
		vi.useFakeTimers();
		try {
			const save = vi.fn(() => new Promise<void>(() => undefined));
			const done = keepAskerPicture(save, 'person-1089458', 100);
			await vi.advanceTimersByTimeAsync(100);
			await expect(done).resolves.toBeUndefined();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('every view shows the stored picture, not the animal of the User-ID', () => {
	it('chat, list, header and info panel (askerAvatarOf)', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const { chosenAvatarOf } = await import('./avatarChoice');
		expect(
			askerAvatarOf({
				seed: '@swallow_mika_4821:oriso',
				username: 'swallow_mika_4821',
				choice: chosenAvatarOf({ avatarId: 'geometry-circle-2' })
			}).file
		).toBe('geometry-circle-2.svg');
	});

	it('the call (ownCallIdentity)', async () => {
		const { ownCallIdentity } = await import(
			'../components/call/callIdentity'
		);
		const identity = ownCallIdentity({
			userId: '@swallow_mika_4821:oriso',
			userData: {
				userName: 'swallow_mika_4821',
				avatarId: 'person-1089458'
			},
			isConsultant: false
		});
		expect(identity).toMatchObject({
			kind: 'animal',
			file: 'person-1089458.svg'
		});
	});
});

describe('a draft from another set, restored under animals (CodeRabbit on #3052)', () => {
	const shapeDraft = () => ({
		...generatePseudonym('de'),
		avatar: { file: 'geometry-circle-2.svg', bg: '#fff', iconColor: '#000' }
	});

	it('gets back the animal its User-ID names', () => {
		const draft = shapeDraft();
		const restored = askerIdentityInSet(draft, 'animals');
		expect(avatarFilesOfSet('animals')).toContain(restored.avatar.file);
		expect(toRegistrationUsername(restored).split('_')[0]).toBe(
			toRegistrationUsername(draft).split('_')[0]
		);
	});

	it('is never stored under animals', () => {
		expect(askerPictureToStore(shapeDraft().avatar, 'animals')).toBeNull();
	});
});

describe('geometry: the name is colour + shape + number (Frank, 23 Dec: "wie Admin Vorschau")', () => {
	it('a new identity is named after its colour and shape, and drawn so', () => {
		for (let i = 0; i < 30; i++) {
			const identity = newAskerIdentity('de', 'geometry');
			const username = toRegistrationUsername(identity);
			const read = geometryOfAskerName(username);
			expect(read, username).toBeDefined();
			expect(identity.avatar.bg).toBe(read?.colour.hex);
			expect(geometry).toContain(identity.avatar.file);
			expect(identity.avatar.file).toContain(`-${read?.figure.stem}-`);
			expect(username).not.toMatch(/^(maus|katze|eule)_/);
		}
	});

	it('"New User-ID" brings a new colour + shape name, never an animal', () => {
		const next = nextAskerIdentity(
			newAskerIdentity('de', 'animals'),
			'de',
			'geometry'
		);
		expect(geometryOfAskerName(toRegistrationUsername(next))).toBeDefined();
	});

	it('"Avatar" keeps colour and shape, the name decides them; only the variant may change', () => {
		const first = newAskerIdentity('de', 'geometry');
		const stem = geometryOfAskerName(toRegistrationUsername(first))?.figure
			.stem;
		for (let i = 0; i < 10; i++) {
			const next = nextAskerPicture(first.avatar, 'geometry');
			expect(next.bg).toBe(first.avatar.bg);
			expect(next.file).toContain(`-${stem}-`);
		}
	});

	it('a typed colour + shape User-ID draws that shape in that colour', () => {
		const identity = newAskerIdentity('de', 'geometry');
		const typed = withTypedAskerName(identity, 'rot_herz_1234', 'geometry');
		expect(typed.avatar.file).toBe('geometry-heart-1.svg');
		expect(typed.avatar.bg).toBe('#C9171E');
	});

	it('a draft from the animal set, restored under geometry, gets a geometry name', () => {
		const restored = askerIdentityInSet(
			generatePseudonym('de'),
			'geometry',
			'de'
		);
		expect(
			geometryOfAskerName(toRegistrationUsername(restored))
		).toBeDefined();
	});

	it('a colour + shape name is never taken back to an animal when the set falls back', () => {
		const draft = newAskerIdentity('de', 'geometry');
		expect(askerIdentityInSet(draft, 'animals', 'de')).toBe(draft);
		expect(askerIdentityInSet(draft, 'geometry', 'de')).toBe(draft);
	});

	it('"Avatar" is offered only where it can change the picture', () => {
		const one = {
			file: 'geometry-heart-1.svg',
			bg: '#C9171E',
			iconColor: '#fff'
		};
		expect(askerPictureCanChange(one)).toBe(false);
		expect(
			askerPictureCanChange({ ...one, file: 'geometry-circle-1.svg' })
		).toBe(true);
		expect(askerPictureCanChange({ ...one, file: 'owl.svg' })).toBe(true);
	});

	it('never gives a new identity a triangle, and "Avatar" offers none', () => {
		for (let i = 0; i < 1000; i++)
			expect(
				newAskerIdentity('de', 'geometry').avatar.file
			).not.toContain('triangle');
		const triangle = {
			file: 'geometry-triangle-1.svg',
			bg: '#1E50A2',
			iconColor: '#fff'
		};
		expect(askerPictureCanChange(triangle)).toBe(false);
		expect(nextAskerPicture(triangle, 'geometry')).toBe(triangle);
	});

	it('a geometry draft restored under geometry stays as it was', () => {
		const draft = newAskerIdentity('de', 'geometry');
		expect(askerIdentityInSet(draft, 'geometry', 'de')).toBe(draft);
	});
});

describe('every view draws the colour and shape the User-ID names', () => {
	it('askerAvatarOf: colour from the name, stored variant wins over the first drawing', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const { chosenAvatarOf } = await import('./avatarChoice');
		const seed = '@blau_kreis_4821:oriso';
		expect(
			askerAvatarOf({ seed, username: 'blau_kreis_4821' })
		).toMatchObject({
			file: 'geometry-circle-1.svg',
			bg: '#1E50A2'
		});
		expect(
			askerAvatarOf({
				seed,
				username: 'blau_kreis_4821',
				choice: chosenAvatarOf({ avatarId: 'geometry-circle-3' })
			})
		).toMatchObject({ file: 'geometry-circle-3.svg', bg: '#1E50A2' });
	});

	it('an account that already has a triangle keeps its name, colour and drawing', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const { chosenAvatarOf } = await import('./avatarChoice');
		const username = 'blau_dreieck_4821';
		const seed = `@${username}:oriso`;
		expect(askerAvatarOf({ seed, username })).toMatchObject({
			file: 'geometry-triangle-1.svg',
			bg: '#1E50A2'
		});
		expect(
			askerAvatarOf({
				seed,
				username,
				choice: chosenAvatarOf({ avatarId: 'geometry-triangle-2' })
			})
		).toMatchObject({ file: 'geometry-triangle-2.svg', bg: '#1E50A2' });
	});

	it('a stored drawing of another shape never overrides the shape the name says', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const { chosenAvatarOf } = await import('./avatarChoice');
		const { ownCallIdentity } = await import(
			'../components/call/callIdentity'
		);
		expect(
			askerAvatarOf({
				seed: '@blau_kreis_4821:oriso',
				username: 'blau_kreis_4821',
				choice: chosenAvatarOf({ avatarId: 'geometry-square-1' })
			}).file
		).toBe('geometry-circle-1.svg');
		expect(
			ownCallIdentity({
				userId: '@blau_kreis_4821:oriso',
				userData: {
					userName: 'blau_kreis_4821',
					avatarId: 'geometry-square-1'
				},
				isConsultant: false
			})
		).toMatchObject({ file: 'geometry-circle-1.svg' });
	});

	it('ownCallIdentity: the call shows the same colour', async () => {
		const { ownCallIdentity } = await import(
			'../components/call/callIdentity'
		);
		expect(
			ownCallIdentity({
				userId: '@blau_kreis_4821:oriso',
				userData: {
					userName: 'blau_kreis_4821',
					avatarId: 'geometry-circle-2'
				},
				isConsultant: false
			})
		).toMatchObject({ file: 'geometry-circle-2.svg', bg: '#1E50A2' });
	});

	it('animal names keep their colours from the id, as before', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const { generateAvatarForUser } = await import('./pseudonymGenerator');
		expect(
			askerAvatarOf({
				seed: '@maus_pat_9080:oriso',
				username: 'maus_pat_9080'
			}).bg
		).toBe(generateAvatarForUser('@maus_pat_9080:oriso').bg);
	});
});

describe('a typed colour + shape User-ID looks the same before and after registration (review on the geometry names)', () => {
	it('under animals the preview draws what every view will draw', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const typed = withTypedAskerName(
			newAskerIdentity('de', 'animals'),
			'rot_kreuz_1234',
			'animals'
		);
		const shown = askerAvatarOf({
			seed: '@rot_kreuz_1234:oriso',
			username: 'rot_kreuz_1234',
			choice: undefined
		});
		expect(typed.avatar).toMatchObject({ file: shown.file, bg: shown.bg });
	});

	it('under persons a typed colour + shape draws that shape, as every view will', () => {
		const people = newAskerIdentity('de', 'persons');
		const typed = withTypedAskerName(people, 'rot_kreuz_1234', 'persons');
		expect(typed.avatar.file).toBe('geometry-cross-1.svg');
		expect(typed.avatar.bg).toBe('#C9171E');
	});
});

describe('persons names in every view and through set changes', () => {
	it('askerAvatarOf and the call draw the stored person on the named colour', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const { chosenAvatarOf } = await import('./avatarChoice');
		const { ownCallIdentity } = await import(
			'../components/call/callIdentity'
		);
		expect(
			askerAvatarOf({
				seed: '@blau_mika_4821:oriso',
				username: 'blau_mika_4821',
				choice: chosenAvatarOf({ avatarId: 'person-1089458' })
			})
		).toMatchObject({ file: 'person-1089458.svg', bg: '#1E50A2' });
		expect(
			ownCallIdentity({
				userId: '@blau_mika_4821:oriso',
				userData: {
					userName: 'blau_mika_4821',
					avatarId: 'person-1089458'
				},
				isConsultant: false
			})
		).toMatchObject({ file: 'person-1089458.svg', bg: '#1E50A2' });
	});

	it('a typed colour + given name colours the person', () => {
		const people = newAskerIdentity('de', 'persons');
		const typed = withTypedAskerName(people, 'rot_mika_1234', 'persons');
		expect(typed.avatar.file).toBe(people.avatar.file);
		expect(typed.avatar.bg).toBe('#C9171E');
	});

	it('a persons name is renamed under geometry and the other way round, but kept under animals', () => {
		const people = newAskerIdentity('de', 'persons');
		expect(askerIdentityInSet(people, 'animals', 'de')).toBe(people);
		const shapes = askerIdentityInSet(people, 'geometry', 'de');
		expect(
			geometryOfAskerName(toRegistrationUsername(shapes))
		).toBeDefined();
		const back = askerIdentityInSet(shapes, 'persons', 'de');
		expect(personsOfAskerName(toRegistrationUsername(back))).toBeDefined();
	});
});

describe('a persons name whose picture was never saved', () => {
	it('under persons still draws a person on the named colour', async () => {
		const { askerAvatarOf } = await import('./askerName');
		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		try {
			const avatar = askerAvatarOf({
				seed: '@blau_mika_4821:oriso',
				username: 'blau_mika_4821'
			});
			expect(avatar.file).toMatch(/^person-/);
			expect(avatar.bg).toBe('#1E50A2');
		} finally {
			setActiveAvatarSets(undefined);
		}
	});

	it('under animals a typed ID like rosa_maria_1985 keeps its animal', async () => {
		const { askerAvatarOf } = await import('./askerName');
		const avatar = askerAvatarOf({
			seed: '@rosa_maria_1985:oriso',
			username: 'rosa_maria_1985'
		});
		expect(avatar.file).not.toMatch(/^person-/);
	});
});

describe('"Avatar" keeps what the name says', () => {
	const circle = {
		file: 'geometry-circle-1.svg',
		bg: '#1E50A2',
		iconColor: '#FFFFFF'
	};
	const person = {
		file: 'person-1089458.svg',
		bg: '#1E50A2',
		iconColor: '#FFFFFF'
	};

	it('under animals a shape keeps its colour and shape', () => {
		for (let i = 0; i < 20; i++) {
			const next = nextAskerPicture(circle, 'animals');
			expect(next.bg).toBe(circle.bg);
			expect(next.file).toMatch(/^geometry-circle-/);
		}
	});

	it('under animals a person keeps its colour', () => {
		for (let i = 0; i < 20; i++) {
			const next = nextAskerPicture(person, 'animals');
			expect(next.bg).toBe(person.bg);
			expect(next.file).toMatch(/^person-/);
		}
	});

	it('under geometry an animal picture becomes a shape, so the button does something', () => {
		const animal = newAskerIdentity('de', 'animals').avatar;
		expect(askerPictureCanChange(animal)).toBe(true);
		expect(nextAskerPicture(animal, 'geometry').file).toMatch(/^geometry-/);
	});

	it('a one-drawing shape offers no "Avatar" under any set', () => {
		const heart = { ...circle, file: 'geometry-heart-1.svg' };
		expect(askerPictureCanChange(heart)).toBe(false);
	});
});

describe('the call for a persons name whose picture was never saved', () => {
	it('draws a person on the named colour, as the profile does', async () => {
		const { ownCallIdentity } = await import(
			'../components/call/callIdentity'
		);
		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		try {
			expect(
				ownCallIdentity({
					userId: '@blau_mika_4821:oriso',
					userData: { userName: 'blau_mika_4821' },
					isConsultant: false
				})
			).toMatchObject({
				file: expect.stringMatching(/^person-/),
				bg: '#1E50A2'
			});
		} finally {
			setActiveAvatarSets(undefined);
		}
	});
});

describe('a typed colour + given name on an animal picture', () => {
	it('under persons becomes a person on that colour, so a fallback cannot recolour it', () => {
		const animal = newAskerIdentity('de', 'animals');
		const typed = withTypedAskerName(animal, 'rot_mika_1234', 'persons');
		expect(typed.avatar.file).toMatch(/^person-/);
		expect(typed.avatar.bg).toBe('#C9171E');
		expect(nextAskerPicture(typed.avatar, 'animals').bg).toBe('#C9171E');
	});
});
