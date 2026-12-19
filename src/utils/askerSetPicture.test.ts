import { describe, expect, it, vi } from 'vitest';
import { generatePseudonym } from './anonName/engine';
import { avatarFilesOfSet } from './avatarSets';
import {
	askerIdentityInSet,
	askerPictureToStore,
	keepAskerPicture,
	newAskerIdentity,
	nextAskerIdentity,
	nextAskerPicture,
	withTypedAskerName
} from './askerSetPicture';
import { toRegistrationUsername } from '../components/registration/accountData/registrationUsername';

const geometry = avatarFilesOfSet('geometry');
const persons = avatarFilesOfSet('persons');

describe('asker picture from the admin-chosen set (ORISO-Admin#1527, slice 5)', () => {
	it('animals: the picture is the animal the User-ID names, as before', () => {
		const identity = newAskerIdentity('de', 'animals');
		expect(avatarFilesOfSet('animals')).toContain(identity.avatar.file);
		expect(askerPictureToStore(identity.avatar)).toBeNull();
	});

	it.each([
		['geometry', geometry],
		['persons', persons]
	] as const)(
		'%s: a new identity draws from that set and keeps the animal User-ID',
		(set, files) => {
			for (let i = 0; i < 20; i++) {
				const identity = newAskerIdentity('de', set);
				expect(files).toContain(identity.avatar.file);
				expect(toRegistrationUsername(identity)).toMatch(
					/^[a-z]+(?:_[a-z0-9]+)*_\d{4}$/
				);
			}
		}
	);

	it('a new User-ID under geometry brings a picture of that set', () => {
		const next = nextAskerIdentity(
			generatePseudonym('de'),
			'de',
			'geometry'
		);
		expect(geometry).toContain(next.avatar.file);
	});

	it('"Avatar" under persons shows another person, never an animal', () => {
		const first = newAskerIdentity('de', 'persons');
		for (let i = 0; i < 20; i++) {
			const next = nextAskerPicture(first.avatar, 'persons');
			expect(persons).toContain(next.file);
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
		const shapes = newAskerIdentity('de', 'geometry');
		expect(withTypedAskerName(shapes, 'owl_mika_1234', 'geometry')).toBe(
			shapes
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
