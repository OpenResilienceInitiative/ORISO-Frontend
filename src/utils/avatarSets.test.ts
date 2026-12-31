/**
 * Avatar sets (ORISO-Admin#1527): which drawings a tenant's chosen set offers,
 * and that every one of them is shipped where the chat and the call look.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vite-plus/test';

import {
	activeCounsellorAvatarSet,
	askerAvatarSetOf,
	setActiveAvatarSets,
	avatarFilesOfSet,
	avatarSetOfFile,
	RETIRED_GEOMETRY_FILES,
	counsellorAvatarSetOf
} from './avatarSets';
import { ALL_ANIMAL_FILES } from './pseudonymGenerator';
import { avatarFileOfId, chosenAvatarOf } from './avatarChoice';

const ARTWORK_DIR = path.join(
	process.cwd(),
	'public',
	'static',
	'anon-animals'
);
// ORISO-ElementCall `ARTWORK_FILE_NAME` (FE#1825): flat names only.
const FORK_ACCEPTS = /^[a-z0-9][a-z0-9_-]*\.svg$/i;

describe('avatar sets', () => {
	it('ships every geometry and person drawing flat in the folder the call reads', () => {
		for (const set of ['geometry', 'persons'] as const) {
			const files = avatarFilesOfSet(set);
			expect(files.length).toBeGreaterThan(40);
			expect(files.filter((f) => !FORK_ACCEPTS.test(f))).toEqual([]);
			expect(
				files.filter((f) => !fs.existsSync(path.join(ARTWORK_DIR, f)))
			).toEqual([]);
		}
	});

	it('lists exactly the shipped geometry and person files', () => {
		const shipped = fs.readdirSync(ARTWORK_DIR);
		expect(
			[...avatarFilesOfSet('geometry'), ...RETIRED_GEOMETRY_FILES].sort()
		).toEqual(shipped.filter((f) => f.startsWith('geometry-')).sort());
		expect(avatarFilesOfSet('persons')).toEqual(
			shipped.filter((f) => f.startsWith('person-')).sort()
		);
	});

	it('never offers a triangle, but still draws a stored one (product owner, 30 Dec 2026)', () => {
		expect(
			avatarFilesOfSet('geometry').filter((f) => f.includes('triangle'))
		).toEqual([]);
		for (const n of [1, 2]) {
			const file = `geometry-triangle-${n}.svg`;
			expect(avatarFileOfId(`geometry-triangle-${n}`)).toBe(file);
			expect(avatarSetOfFile(file)).toBe('geometry');
			expect(fs.existsSync(path.join(ARTWORK_DIR, file))).toBe(true);
		}
	});

	it('keeps the animals as they are and offers no drawing for initials', () => {
		expect(avatarFilesOfSet('animals')).toEqual(ALL_ANIMAL_FILES);
		expect(avatarFilesOfSet('initials')).toEqual([]);
	});

	it('reads the tenant choice, defaulting to the animals', () => {
		expect(askerAvatarSetOf(undefined)).toBe('animals');
		expect(askerAvatarSetOf({ avatarSetAskers: 'geometry' })).toBe(
			'geometry'
		);
		// initials are offered to counsellors only
		expect(askerAvatarSetOf({ avatarSetAskers: 'initials' as never })).toBe(
			'animals'
		);
		expect(
			counsellorAvatarSetOf({ avatarSetCounsellors: 'initials' })
		).toBe('initials');
		expect(counsellorAvatarSetOf({ avatarSetCounsellors: null })).toBe(
			'animals'
		);
	});

	it('resolves a stored geometry or person pick to its drawing', () => {
		expect(avatarFileOfId('geometry-circle-1')).toBe(
			'geometry-circle-1.svg'
		);
		const person = avatarFilesOfSet('persons')[0];
		expect(
			chosenAvatarOf({ avatarId: person.replace('.svg', '') })
		).toEqual({
			kind: 'animal',
			file: person
		});
	});

	it('mirrors the resolved tenant choice for code outside React, and resets on a new tenant', () => {
		setActiveAvatarSets({
			avatarSetAskers: 'persons',
			avatarSetCounsellors: 'initials'
		});
		expect(activeCounsellorAvatarSet()).toBe('initials');

		setActiveAvatarSets(undefined);
		expect(activeCounsellorAvatarSet()).toBe('animals');
	});
});
