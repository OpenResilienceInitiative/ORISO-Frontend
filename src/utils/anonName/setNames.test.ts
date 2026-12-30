import { describe, expect, it } from 'vite-plus/test';
import {
	DENIED_GEOMETRY_PAIRS,
	GEOMETRY_COLOURS,
	GEOMETRY_FIGURES,
	generateGeometryPseudonym,
	geometryFilesOfFigure,
	geometryPseudonym,
	offeredFilesOfFigure,
	geometryOfAskerName,
	personsOfAskerName,
	personsPseudonym,
	generatePersonsPseudonym
} from './setNames';
import { AVATAR_COLORS, SUPPORTED } from './engine';
import { slugifyNameFragment } from '../askerName';

const GEOMETRY_FILE_STEMS = [
	'arch',
	'circle',
	'cone',
	'cross',
	'cube',
	'drop',
	'geometric',
	'half-circle',
	'heart',
	'hexagon',
	'oval',
	'pentagon',
	'pie',
	'pipe',
	'polygon',
	'rectangle',
	'rhombus',
	'square',
	'star',
	'trapezoid',
	'trefoil',
	'triangle'
];

describe('geometry names (ORISO-Admin#1527: "Blue Circle 482")', () => {
	it('names every shape the geometry set draws, in every language', () => {
		expect(GEOMETRY_FIGURES.map((shape) => shape.stem).sort()).toEqual(
			[...GEOMETRY_FILE_STEMS].sort()
		);
		for (const shape of GEOMETRY_FIGURES)
			for (const lang of SUPPORTED)
				expect(
					shape.labels[lang]?.label,
					`${shape.stem} ${lang}`
				).toBeTruthy();
	});

	it('gives every colour a word in every language and a palette colour', () => {
		for (const colour of GEOMETRY_COLOURS) {
			expect(AVATAR_COLORS).toContain(colour.hex);
			for (const lang of SUPPORTED)
				expect(
					colour.labels[lang],
					`${colour.key} ${lang}`
				).toBeTruthy();
		}
	});

	it('builds colour + shape + number, with the picture of that shape in that colour', () => {
		for (let i = 0; i < 50; i++) {
			const identity = generateGeometryPseudonym('de');
			expect(identity.displayName).toMatch(/^\S+ \S+ [1-9]\d{3}$/);
			const words = identity.usernameWords ?? [];
			expect(words).toHaveLength(2);
			const read = geometryOfAskerName(
				`${words.join('_')}_${identity.suffix}`
			);
			expect(read?.colour.hex).toBe(identity.avatar.bg);
			expect(identity.avatar.file).toMatch(
				new RegExp(`^geometry-${read?.figure.stem}-\\d\\.svg$`)
			);
		}
	});

	const fixture = (stem: string, colourKey = 'blue') => {
		const figureOf = GEOMETRY_FIGURES.find((f) => f.stem === stem);
		const colour = GEOMETRY_COLOURS.find((c) => c.key === colourKey);
		if (!figureOf || !colour) throw new Error(`fixture ${stem}`);
		return [colour, figureOf] as const;
	};
	const named = (lang: string, stem: string, colourKey?: string) =>
		geometryPseudonym(
			lang,
			...fixture(stem, colourKey)
		).displayName.replace(/ \d{4}$/, '');

	it('inflects the colour for the shape in German', () => {
		expect(named('de', 'circle')).toBe('Blauer Kreis');
		expect(named('de', 'rhombus')).toBe('Blaue Raute');
		expect(named('de', 'heart')).toBe('Blaues Herz');
	});

	it('puts the colour after the shape in French and Spanish', () => {
		expect(named('fr', 'circle')).toBe('Cercle bleu');
		expect(named('es', 'circle')).toBe('Círculo azul');
		expect(named('es', 'drop', 'yellow')).toBe('Gota amarilla');
	});

	it('spells the French heart "coeur" in the User-ID, and reads it back', () => {
		const heart = geometryPseudonym('fr', ...fixture('heart', 'red'));
		expect(heart.usernameWords).toEqual(['rouge', 'coeur']);
		expect(geometryOfAskerName('rouge_coeur_1234')?.figure.stem).toBe(
			'heart'
		);
	});

	it('writes the English word, never a file stem, in English and Cyrillic User-IDs', () => {
		const ornament = GEOMETRY_FIGURES.find((f) => f.stem === 'geometric');
		const blue = GEOMETRY_COLOURS.find((c) => c.key === 'blue');
		if (!ornament || !blue) throw new Error('fixture missing');
		for (const lang of ['en', 'ru', 'uk'])
			expect(
				geometryPseudonym(lang, blue, ornament).usernameWords
			).toEqual(['blue', 'ornament']);
	});

	it('spells Cyrillic User-IDs with the English words, so they stay Latin', () => {
		for (const lang of ['ru', 'uk']) {
			const identity = generateGeometryPseudonym(lang);
			expect(identity.displayName).toMatch(/[\u0400-\u04ff]/);
			for (const word of identity.usernameWords ?? [])
				expect(word).toMatch(/^[a-z_]+$/);
		}
	});

	it('reads colour and shape back from a User-ID in any shipped language', () => {
		expect(geometryOfAskerName('blau_kreis_4821')).toMatchObject({
			colour: { key: 'blue' },
			figure: { stem: 'circle' }
		});
		expect(geometryOfAskerName('bleu_cercle_4821')?.figure.stem).toBe(
			'circle'
		);
		expect(geometryOfAskerName('red_half_circle_1234')?.figure.stem).toBe(
			'half-circle'
		);
		expect(geometryOfAskerName('gruen_halbkreis_1234')?.colour.key).toBe(
			'green'
		);
		expect(geometryOfAskerName('maus_pat_9080')).toBeUndefined();
		expect(geometryOfAskerName('blau_mika_1234')).toBeUndefined();
	});

	it('never reads a colour word as an animal or an animal as a colour', async () => {
		const { animalFileOfAskerName } = await import('../askerName');
		for (const colour of GEOMETRY_COLOURS)
			for (const word of Object.values(colour.labels).flatMap((l) =>
				Object.values(l)
			)) {
				const slug = slugifyNameFragment(word);
				if (slug)
					expect(
						animalFileOfAskerName(`${slug}_kreis_1234`),
						word
					).toBeUndefined();
			}
	});
});

describe('persons names: colour + given name + number (Frank, 23 Dec: "Blau unverändert")', () => {
	const blue = GEOMETRY_COLOURS.find((c) => c.key === 'blue');
	if (!blue) throw new Error('fixture blue');
	const shown = (lang: string, name: string) =>
		personsPseudonym(lang, blue, name).displayName.replace(/ \d{4}$/, '');

	it('writes the colour unchanged before the given name', () => {
		expect(shown('de', 'Mika')).toBe('Blau Mika');
		expect(shown('de', 'Kim')).toBe('Blau Kim');
		expect(shown('en', 'Mika')).toBe('Blue Mika');
		expect(shown('fr', 'Mika')).toBe('Bleu Mika');
		expect(shown('es', 'Mika')).toBe('Azul Mika');
		expect(shown('ru', 'Женя')).toBe('Синий Женя');
	});

	it('names the User-ID with the colour word and the given name', () => {
		expect(personsPseudonym('de', blue, 'Mika').usernameWords).toEqual([
			'blau',
			'Mika'
		]);
		expect(personsPseudonym('ru', blue, 'Женя').usernameWords).toEqual([
			'blue',
			'Женя'
		]);
	});

	it('draws a person on the colour the name says', () => {
		for (let i = 0; i < 20; i++) {
			const identity = generatePersonsPseudonym('de');
			expect(identity.avatar.file).toMatch(/^person-/);
			expect(identity.avatar.bg).toBe(
				personsOfAskerName(
					`${identity.usernameWords?.[0]}_${identity.name}_${identity.suffix}`
				)?.colour.hex
			);
		}
	});

	it('reads the colour from a persons User-ID, and nothing from others', () => {
		expect(personsOfAskerName('blau_mika_4821')?.colour.key).toBe('blue');
		expect(personsOfAskerName('turquoise_zhenya_4821')?.colour.key).toBe(
			'turquoise'
		);
		expect(personsOfAskerName('blau_kreis_4821')).toBeUndefined();
		expect(personsOfAskerName('maus_pat_9080')).toBeUndefined();
		expect(personsOfAskerName('blau')).toBeUndefined();
	});
});

describe('persons names never read as a shape', () => {
	it('no generated persons User-ID names a shape (es "Cruz" is a cross)', () => {
		for (const lang of ['de', 'en', 'fr', 'es', 'ru', 'uk'])
			for (let i = 0; i < 400; i++) {
				const identity = generatePersonsPseudonym(lang);
				const id = `${identity.usernameWords?.[0]}_${slugifyNameFragment(identity.name)}_${identity.suffix}`;
				if (lang === 'ru' || lang === 'uk') continue;
				expect(geometryOfAskerName(id), id).toBeUndefined();
			}
	});
});

describe('colour + shape pairs that read as symbols (review on #3104)', () => {
	const denied = [
		['yellow', 'star'],
		['red', 'star'],
		['red', 'cross'],
		['blue', 'cross']
	];
	it('are never rolled for an advice seeker', () => {
		const rolled = new Set<string>();
		for (let i = 0; i < 6000; i++) {
			const named = geometryOfAskerName(
				generateGeometryPseudonym('de').usernameWords.join('_') +
					'_1234'
			);
			if (named) rolled.add(`${named.colour.key}+${named.figure.stem}`);
		}
		for (const [colour, figure] of denied)
			expect(rolled.has(`${colour}+${figure}`)).toBe(false);
		// No triangle at all, in any colour (product owner, 30 Dec 2026).
		expect([...rolled].filter((pair) => /triangle/.test(pair))).toEqual([]);
		// The rest of the table is still in use.
		expect(rolled.has('yellow+circle')).toBe(true);
		expect(rolled.has('green+cross')).toBe(true);
	});
});

describe('only a generated geometry ID names a shape (review on #3104)', () => {
	it('needs the four-digit number', () => {
		expect(geometryOfAskerName('blau_kreis_4821')?.figure.stem).toBe(
			'circle'
		);
		expect(geometryOfAskerName('blue_star_99')).toBeUndefined();
		expect(geometryOfAskerName('rosa_stern')).toBeUndefined();
		expect(geometryOfAskerName('blue_star_0123')).toBeUndefined();
	});
});

describe('no triangle in any colour (product owner, 30 Dec 2026)', () => {
	it('denies every colour + triangle pair', () => {
		for (const colour of GEOMETRY_COLOURS)
			expect(
				DENIED_GEOMETRY_PAIRS.has(`${colour.key}+triangle`),
				colour.key
			).toBe(true);
	});

	it('still reads and draws the triangle of an account that already has one', () => {
		expect(geometryOfAskerName('blau_dreieck_4821')).toMatchObject({
			colour: { key: 'blue' },
			figure: { stem: 'triangle' }
		});
		expect(geometryFilesOfFigure('triangle')).toEqual([
			'geometry-triangle-1.svg',
			'geometry-triangle-2.svg'
		]);
		expect(offeredFilesOfFigure('triangle')).toEqual([]);
		expect(offeredFilesOfFigure('circle')).toEqual(
			geometryFilesOfFigure('circle')
		);
	});
});
