/**
 * Avatar sets (ORISO-Admin#1527). An admin chooses the picture world of the
 * round avatars, separately for advice seekers & guests and for counsellors.
 *
 * Every drawing lives flat in `public/static/anon-animals`, because that one
 * folder and flat names are what ORISO-ElementCall reads (FE#1825): the call
 * shows the same picture as the chat without any change in the fork. The set
 * is in the file name: `geometry-*.svg`, `person-*.svg`, everything else an
 * animal. Geometry and persons: Noun Project, Noun Pro licence.
 *
 * The two lists are checked against the folder by `avatarSets.test.ts`.
 */
import { ALL_ANIMAL_FILES } from './pseudonymGenerator';

export type AvatarSetId = 'animals' | 'geometry' | 'persons' | 'initials';
export type AskerAvatarSetId = Exclude<AvatarSetId, 'initials'>;

export interface AvatarSetTheming {
	avatarSetAskers?: AskerAvatarSetId | null;
	avatarSetCounsellors?: AvatarSetId | null;
}

const GEOMETRY_FILES: readonly string[] = [
	'geometry-arch-1.svg',
	'geometry-circle-1.svg',
	'geometry-circle-2.svg',
	'geometry-circle-3.svg',
	'geometry-cone-1.svg',
	'geometry-cone-2.svg',
	'geometry-cross-1.svg',
	'geometry-cross-2.svg',
	'geometry-cube-1.svg',
	'geometry-cube-2.svg',
	'geometry-cube-3.svg',
	'geometry-drop-1.svg',
	'geometry-drop-2.svg',
	'geometry-geometric-1.svg',
	'geometry-geometric-2.svg',
	'geometry-geometric-3.svg',
	'geometry-half-circle-1.svg',
	'geometry-half-circle-2.svg',
	'geometry-heart-1.svg',
	'geometry-hexagon-1.svg',
	'geometry-hexagon-2.svg',
	'geometry-oval-1.svg',
	'geometry-oval-2.svg',
	'geometry-pentagon-1.svg',
	'geometry-pentagon-2.svg',
	'geometry-pie-1.svg',
	'geometry-pie-2.svg',
	'geometry-pipe-1.svg',
	'geometry-pipe-2.svg',
	'geometry-polygon-1.svg',
	'geometry-rectangle-1.svg',
	'geometry-rhombus-1.svg',
	'geometry-rhombus-2.svg',
	'geometry-square-1.svg',
	'geometry-square-2.svg',
	'geometry-square-3.svg',
	'geometry-square-4.svg',
	'geometry-star-1.svg',
	'geometry-star-2.svg',
	'geometry-trapezoid-1.svg',
	'geometry-trapezoid-2.svg',
	'geometry-trefoil-1.svg',
	'geometry-trefoil-2.svg'
];

/**
 * Drawings no longer offered or rolled, kept only for accounts that already
 * have one: coloured triangles were badges in the Nazi camps (product owner,
 * 30 Dec 2026). Do not delete the files, and do not add them back above.
 */
export const RETIRED_GEOMETRY_FILES: readonly string[] = [
	'geometry-triangle-1.svg',
	'geometry-triangle-2.svg'
];

const PERSON_FILES: readonly string[] = [
	'person-1089458.svg',
	'person-1089459.svg',
	'person-1089460.svg',
	'person-1089461.svg',
	'person-1089462.svg',
	'person-1089463.svg',
	'person-1089464.svg',
	'person-1089465.svg',
	'person-1089466.svg',
	'person-1089467.svg',
	'person-1089472.svg',
	'person-1089476.svg',
	'person-1089477.svg',
	'person-1089478.svg',
	'person-1089479.svg',
	'person-1089481.svg',
	'person-1089484.svg',
	'person-1089485.svg',
	'person-1089486.svg',
	'person-1089487.svg',
	'person-1089488.svg',
	'person-1089490.svg',
	'person-1089491.svg',
	'person-1089492.svg',
	'person-1089493.svg',
	'person-1089494.svg',
	'person-1089495.svg',
	'person-1089496.svg',
	'person-1089497.svg',
	'person-1089499.svg',
	'person-1089500.svg',
	'person-1089501.svg',
	'person-1089502.svg',
	'person-1089504.svg',
	'person-1089505.svg',
	'person-1089508.svg',
	'person-1089509.svg',
	'person-1089510.svg',
	'person-1089511.svg',
	'person-1089513.svg',
	'person-1089515.svg',
	'person-1089518.svg',
	'person-1089519.svg',
	'person-1089520.svg',
	'person-1089521.svg',
	'person-1089522.svg',
	'person-1089523.svg',
	'person-1089525.svg',
	'person-1089526.svg',
	'person-1089527.svg',
	'person-1089528.svg',
	'person-1089529.svg',
	'person-1089531.svg',
	'person-1089533.svg',
	'person-1089545.svg',
	'person-1089548.svg',
	'person-1091062.svg',
	'person-1091064.svg',
	'person-1091065.svg',
	'person-1091067.svg',
	'person-1091069.svg',
	'person-1091070.svg',
	'person-1091071.svg',
	'person-1091073.svg',
	'person-1091074.svg',
	'person-1091075.svg',
	'person-1091076.svg',
	'person-1091079.svg',
	'person-1091081.svg',
	'person-1091082.svg',
	'person-1091084.svg',
	'person-1091085.svg',
	'person-1091086.svg',
	'person-1091088.svg',
	'person-1091090.svg',
	'person-1091091.svg',
	'person-1091092.svg',
	'person-1091093.svg',
	'person-1091094.svg',
	'person-1091095.svg',
	'person-1091096.svg',
	'person-1091097.svg',
	'person-1091098.svg',
	'person-1091101.svg',
	'person-1091102.svg',
	'person-1091104.svg',
	'person-1091105.svg',
	'person-1091107.svg',
	'person-1091109.svg',
	'person-1091110.svg',
	'person-1091111.svg',
	'person-1091112.svg',
	'person-1091113.svg',
	'person-1091114.svg',
	'person-1091115.svg',
	'person-1091116.svg',
	'person-1091118.svg',
	'person-1091119.svg',
	'person-1091120.svg',
	'person-1091121.svg',
	'person-1091122.svg',
	'person-1091123.svg',
	'person-1091124.svg',
	'person-1091125.svg',
	'person-1091127.svg',
	'person-1091128.svg',
	'person-1091130.svg',
	'person-1091131.svg',
	'person-1091132.svg',
	'person-1091138.svg',
	'person-1091139.svg',
	'person-1091140.svg',
	'person-1091141.svg',
	'person-1091142.svg',
	'person-1091144.svg',
	'person-1091145.svg',
	'person-1091146.svg',
	'person-1091147.svg',
	'person-1091148.svg',
	'person-1091149.svg',
	'person-1091150.svg',
	'person-1091151.svg',
	'person-1091152.svg',
	'person-1091156.svg',
	'person-1091158.svg',
	'person-1091160.svg',
	'person-1091161.svg',
	'person-1091162.svg',
	'person-1091169.svg',
	'person-1091179.svg',
	'person-1091180.svg',
	'person-1091183.svg',
	'person-1091185.svg',
	'person-1091186.svg',
	'person-1091187.svg',
	'person-1091188.svg',
	'person-1091189.svg',
	'person-1091190.svg',
	'person-1091193.svg',
	'person-1091212.svg',
	'person-1091213.svg',
	'person-1091214.svg',
	'person-1091216.svg',
	'person-1091217.svg',
	'person-1091218.svg',
	'person-1091219.svg',
	'person-1091220.svg',
	'person-1091224.svg',
	'person-1091225.svg',
	'person-1091226.svg',
	'person-1091228.svg',
	'person-1091229.svg',
	'person-1091235.svg'
];

const ASKER_SETS: readonly AskerAvatarSetId[] = [
	'animals',
	'geometry',
	'persons'
];
const COUNSELLOR_SETS: readonly AvatarSetId[] = [...ASKER_SETS, 'initials'];

/** The drawings a set offers. `initials` offers none. */
export const avatarFilesOfSet = (set: AvatarSetId): readonly string[] => {
	if (set === 'geometry') return GEOMETRY_FILES;
	if (set === 'persons') return PERSON_FILES;
	if (set === 'animals') return ALL_ANIMAL_FILES;
	return [];
};

/** Every geometry drawing the app can show, including the retired ones. */
export const drawableGeometryFiles = (): readonly string[] => [
	...GEOMETRY_FILES,
	...RETIRED_GEOMETRY_FILES
];

/**
 * Every drawing of every set, retired ones included: what a stored avatar id may point at. A
 * function, not a constant: TenantProvider imports this module, and reading
 * the animals at import time would break every test that mocks
 * `pseudonymGenerator` without them.
 */
export const allAvatarFiles = (): readonly string[] => [
	...ALL_ANIMAL_FILES,
	...drawableGeometryFiles(),
	...PERSON_FILES
];

/** The set a shipped drawing belongs to, or null for a file the app does not ship. */
export const avatarSetOfFile = (file: string): AskerAvatarSetId | null => {
	if (drawableGeometryFiles().includes(file)) return 'geometry';
	if (PERSON_FILES.includes(file)) return 'persons';
	if (ALL_ANIMAL_FILES.includes(file)) return 'animals';
	return null;
};

/** The set for new advice seekers and guests. Unset or unknown: the animals, as before. */
export const askerAvatarSetOf = (
	theming?: AvatarSetTheming | null
): AskerAvatarSetId => {
	// A narrowing find instead of a cast: only a listed set comes back.
	const chosen = theming?.avatarSetAskers;
	return ASKER_SETS.find((set) => set === chosen) ?? 'animals';
};

/** The set counsellors pick their motif from. Unset or unknown: the animals, as before. */
export const counsellorAvatarSetOf = (
	theming?: AvatarSetTheming | null
): AvatarSetId => {
	const chosen = theming?.avatarSetCounsellors;
	return chosen && COUNSELLOR_SETS.includes(chosen) ? chosen : 'animals';
};

/*
 * The resolved tenant's choice, mirrored for code outside React (call party,
 * supervision, calendar models) the way `tenantSettingsHelper` mirrors the
 * settings. `TenantProvider` is the single writer; a new tenant replaces it.
 */
let activeSets: AvatarSetTheming | undefined;

export const setActiveAvatarSets = (theming?: AvatarSetTheming | null) => {
	activeSets = theming
		? {
				avatarSetAskers: theming.avatarSetAskers,
				avatarSetCounsellors: theming.avatarSetCounsellors
			}
		: undefined;
};

/** The set new advice seekers and guests get under the resolved tenant. */
export const activeAskerAvatarSet = (): AskerAvatarSetId =>
	askerAvatarSetOf(activeSets);

/** The set counsellors pick from under the resolved tenant. */
export const activeCounsellorAvatarSet = (): AvatarSetId =>
	counsellorAvatarSetOf(activeSets);
