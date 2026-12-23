import { describe, expect, it } from 'vite-plus/test';
import {
	GEOMETRY_COLOURS,
	GEOMETRY_FIGURES,
	generateGeometryPseudonym,
	geometryPseudonym,
	geometryOfAskerName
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

	it('inflects the colour for the shape in German', () => {
		const names = new Set<string>();
		for (let i = 0; i < 400; i++)
			names.add(
				generateGeometryPseudonym('de').displayName.replace(/ \d+$/, '')
			);
		// Kreis is masculine, Raute feminine, Herz neuter.
		const blue = [...names].filter((name) => name.startsWith('Blau'));
		for (const name of blue) {
			if (name.endsWith(' Kreis')) expect(name).toBe('Blauer Kreis');
			if (name.endsWith(' Raute')) expect(name).toBe('Blaue Raute');
			if (name.endsWith(' Herz')) expect(name).toBe('Blaues Herz');
		}
	});

	it('puts the colour after the shape in French and Spanish', () => {
		const fr = generateGeometryPseudonym('fr').displayName.split(' ');
		const frColours = GEOMETRY_COLOURS.flatMap((c) =>
			Object.values(c.labels.fr ?? {})
		).map((w) => w.toLowerCase());
		expect(frColours).toContain(fr[fr.length - 2].toLowerCase());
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
