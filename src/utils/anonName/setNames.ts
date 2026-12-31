/**
 * Names for the geometry avatar set (ORISO-Admin#1527; Frank, 23 Dec 2026:
 * "wie Admin Vorschau", which shows "Blue Circle 482").
 *
 * Under the animal set the User-ID names the animal ("maus_pat_9080"). An
 * advice seeker who gets a shape must not be called after a mouse, so under
 * the geometry set the name is colour + shape + number: "Blauer Kreis 4821",
 * User-ID `blau_kreis_4821`. The colour is the circle's background and the
 * shape is the drawing, so name and picture always agree, and every view can
 * read both back from the User-ID (`geometryOfAskerName`). The drawing's
 * variant (circle 1, 2 or 3) is not in the name: it is stored on the account
 * (`avatarId`) like before.
 *
 * Without this module the User-ID stayed an animal under the geometry set and
 * the colour came from a hash of the Matrix id, so registration and profile
 * showed the same shape on two different colours.
 *
 * The User-ID stays Latin: Russian and Ukrainian use the English words in it
 * (as the animals use their artwork stem), the display name keeps Cyrillic.
 */
import { pickIconColor, type Avatar, type Pseudonym } from './engine';
import { LANGUAGE_DATA } from './data';
import { slugifyNameFragment } from '../askerName';

import { avatarFilesOfSet, drawableGeometryFiles } from '../avatarSets';

/** A word as the User-ID writes it; "cœur" → "coeur" (NFD keeps œ whole). */
const idSlugOf = (word: string): string =>
	slugifyNameFragment(word.replace(/œ/g, 'oe').replace(/Œ/g, 'Oe'));

type Gender = 'm' | 'f' | 'n';
/** A colour adjective by the gender of the noun it describes. */
type ColourForms = Partial<Record<Gender, string>> & { m: string };

export interface GeometryColour {
	/** English word, also the User-ID word for Cyrillic languages. */
	key: string;
	/** One of the engine's `AVATAR_COLORS`. */
	hex: string;
	/** The base word the User-ID writes, not inflected ("blau" in "blau_kreis"). */
	idWords: Record<'de' | 'fr' | 'es', string>;
	labels: Record<string, ColourForms>;
}

export interface GeometryFigure {
	/** The drawing's file stem: `geometry-<stem>-<n>.svg`. */
	stem: string;
	labels: Record<string, { label: string; gender: Gender }>;
}

const forms = (m: string, f = m, n = m): ColourForms => ({ m, f, n });

export const GEOMETRY_COLOURS: readonly GeometryColour[] = [
	{
		key: 'red',
		idWords: { de: 'rot', fr: 'rouge', es: 'rojo' },
		hex: '#C9171E',
		labels: {
			de: forms('roter', 'rote', 'rotes'),
			en: forms('red'),
			fr: forms('rouge'),
			es: forms('rojo', 'roja'),
			ru: forms('красный', 'красная', 'красное'),
			uk: forms('червоний', 'червона', 'червоне')
		}
	},
	{
		key: 'blue',
		idWords: { de: 'blau', fr: 'bleu', es: 'azul' },
		hex: '#1E50A2',
		labels: {
			de: forms('blauer', 'blaue', 'blaues'),
			en: forms('blue'),
			fr: forms('bleu', 'bleue'),
			es: forms('azul'),
			ru: forms('синий', 'синяя', 'синее'),
			uk: forms('синій', 'синя', 'синє')
		}
	},
	{
		key: 'green',
		idWords: { de: 'gruen', fr: 'vert', es: 'verde' },
		hex: '#007B43',
		labels: {
			de: forms('grüner', 'grüne', 'grünes'),
			en: forms('green'),
			fr: forms('vert', 'verte'),
			es: forms('verde'),
			ru: forms('зелёный', 'зелёная', 'зелёное'),
			uk: forms('зелений', 'зелена', 'зелене')
		}
	},
	{
		key: 'yellow',
		idWords: { de: 'gelb', fr: 'jaune', es: 'amarillo' },
		hex: '#FABF14',
		labels: {
			de: forms('gelber', 'gelbe', 'gelbes'),
			en: forms('yellow'),
			fr: forms('jaune'),
			es: forms('amarillo', 'amarilla'),
			ru: forms('жёлтый', 'жёлтая', 'жёлтое'),
			uk: forms('жовтий', 'жовта', 'жовте')
		}
	},
	{
		key: 'pink',
		idWords: { de: 'rosa', fr: 'rose', es: 'rosa' },
		hex: '#F6BFBC',
		labels: {
			de: forms('rosa'),
			en: forms('pink'),
			fr: forms('rose'),
			es: forms('rosa'),
			ru: forms('розовый', 'розовая', 'розовое'),
			uk: forms('рожевий', 'рожева', 'рожеве')
		}
	},
	{
		key: 'purple',
		idWords: { de: 'lila', fr: 'violet', es: 'morado' },
		hex: '#745399',
		labels: {
			de: forms('lila'),
			en: forms('purple'),
			fr: forms('violet', 'violette'),
			es: forms('morado', 'morada'),
			ru: forms('фиолетовый', 'фиолетовая', 'фиолетовое'),
			uk: forms('фіолетовий', 'фіолетова', 'фіолетове')
		}
	},
	{
		key: 'grey',
		idWords: { de: 'grau', fr: 'gris', es: 'gris' },
		hex: '#48586A',
		labels: {
			de: forms('grauer', 'graue', 'graues'),
			en: forms('grey'),
			fr: forms('gris', 'grise'),
			es: forms('gris'),
			ru: forms('серый', 'серая', 'серое'),
			uk: forms('сірий', 'сіра', 'сіре')
		}
	},
	{
		key: 'turquoise',
		idWords: { de: 'tuerkis', fr: 'turquoise', es: 'turquesa' },
		hex: '#005F6A',
		labels: {
			de: forms('türkiser', 'türkise', 'türkises'),
			en: forms('turquoise'),
			fr: forms('turquoise'),
			es: forms('turquesa'),
			ru: forms('бирюзовый', 'бирюзовая', 'бирюзовое'),
			uk: forms('бірюзовий', 'бірюзова', 'бірюзове')
		}
	}
];

const figure = (
	stem: string,
	labels: Record<string, [string, Gender]>
): GeometryFigure => ({
	stem,
	labels: Object.fromEntries(
		Object.entries(labels).map(([lang, [label, gender]]) => [
			lang,
			{ label, gender }
		])
	)
});

export const GEOMETRY_FIGURES: readonly GeometryFigure[] = [
	figure('arch', {
		de: ['Bogen', 'm'],
		en: ['Arch', 'n'],
		fr: ['arc', 'm'],
		es: ['arco', 'm'],
		ru: ['арка', 'f'],
		uk: ['арка', 'f']
	}),
	figure('circle', {
		de: ['Kreis', 'm'],
		en: ['Circle', 'n'],
		fr: ['cercle', 'm'],
		es: ['círculo', 'm'],
		ru: ['круг', 'm'],
		uk: ['коло', 'n']
	}),
	figure('cone', {
		de: ['Kegel', 'm'],
		en: ['Cone', 'n'],
		fr: ['cône', 'm'],
		es: ['cono', 'm'],
		ru: ['конус', 'm'],
		uk: ['конус', 'm']
	}),
	figure('cross', {
		de: ['Kreuz', 'n'],
		en: ['Cross', 'n'],
		fr: ['croix', 'f'],
		es: ['cruz', 'f'],
		ru: ['крест', 'm'],
		uk: ['хрест', 'm']
	}),
	figure('cube', {
		de: ['Würfel', 'm'],
		en: ['Cube', 'n'],
		fr: ['cube', 'm'],
		es: ['cubo', 'm'],
		ru: ['куб', 'm'],
		uk: ['куб', 'm']
	}),
	figure('drop', {
		de: ['Tropfen', 'm'],
		en: ['Drop', 'n'],
		fr: ['goutte', 'f'],
		es: ['gota', 'f'],
		ru: ['капля', 'f'],
		uk: ['крапля', 'f']
	}),
	figure('geometric', {
		de: ['Ornament', 'n'],
		en: ['Ornament', 'n'],
		fr: ['ornement', 'm'],
		es: ['adorno', 'm'],
		ru: ['орнамент', 'm'],
		uk: ['орнамент', 'm']
	}),
	figure('half-circle', {
		de: ['Halbkreis', 'm'],
		en: ['Half Circle', 'n'],
		fr: ['demi-cercle', 'm'],
		es: ['semicírculo', 'm'],
		ru: ['полукруг', 'm'],
		uk: ['півколо', 'n']
	}),
	figure('heart', {
		de: ['Herz', 'n'],
		en: ['Heart', 'n'],
		fr: ['cœur', 'm'],
		es: ['corazón', 'm'],
		ru: ['сердце', 'n'],
		uk: ['серце', 'n']
	}),
	figure('hexagon', {
		de: ['Sechseck', 'n'],
		en: ['Hexagon', 'n'],
		fr: ['hexagone', 'm'],
		es: ['hexágono', 'm'],
		ru: ['шестиугольник', 'm'],
		uk: ['шестикутник', 'm']
	}),
	figure('oval', {
		de: ['Oval', 'n'],
		en: ['Oval', 'n'],
		fr: ['ovale', 'm'],
		es: ['óvalo', 'm'],
		ru: ['овал', 'm'],
		uk: ['овал', 'm']
	}),
	figure('pentagon', {
		de: ['Fünfeck', 'n'],
		en: ['Pentagon', 'n'],
		fr: ['pentagone', 'm'],
		es: ['pentágono', 'm'],
		ru: ['пятиугольник', 'm'],
		uk: ["п'ятикутник", 'm']
	}),
	figure('pie', {
		de: ['Sektor', 'm'],
		en: ['Sector', 'n'],
		fr: ['secteur', 'm'],
		es: ['sector', 'm'],
		ru: ['сектор', 'm'],
		uk: ['сектор', 'm']
	}),
	figure('pipe', {
		de: ['Rohr', 'n'],
		en: ['Pipe', 'n'],
		fr: ['tube', 'm'],
		es: ['tubo', 'm'],
		ru: ['труба', 'f'],
		uk: ['труба', 'f']
	}),
	figure('polygon', {
		de: ['Vieleck', 'n'],
		en: ['Polygon', 'n'],
		fr: ['polygone', 'm'],
		es: ['polígono', 'm'],
		ru: ['многоугольник', 'm'],
		uk: ['багатокутник', 'm']
	}),
	figure('rectangle', {
		de: ['Rechteck', 'n'],
		en: ['Rectangle', 'n'],
		fr: ['rectangle', 'm'],
		es: ['rectángulo', 'm'],
		ru: ['прямоугольник', 'm'],
		uk: ['прямокутник', 'm']
	}),
	figure('rhombus', {
		de: ['Raute', 'f'],
		en: ['Rhombus', 'n'],
		fr: ['losange', 'm'],
		es: ['rombo', 'm'],
		ru: ['ромб', 'm'],
		uk: ['ромб', 'm']
	}),
	figure('square', {
		de: ['Quadrat', 'n'],
		en: ['Square', 'n'],
		fr: ['carré', 'm'],
		es: ['cuadrado', 'm'],
		ru: ['квадрат', 'm'],
		uk: ['квадрат', 'm']
	}),
	figure('star', {
		de: ['Stern', 'm'],
		en: ['Star', 'n'],
		fr: ['étoile', 'f'],
		es: ['estrella', 'f'],
		ru: ['звезда', 'f'],
		uk: ['зірка', 'f']
	}),
	figure('trapezoid', {
		de: ['Trapez', 'n'],
		en: ['Trapezoid', 'n'],
		fr: ['trapèze', 'm'],
		es: ['trapecio', 'm'],
		ru: ['трапеция', 'f'],
		uk: ['трапеція', 'f']
	}),
	figure('trefoil', {
		de: ['Kleeblatt', 'n'],
		en: ['Trefoil', 'n'],
		fr: ['trèfle', 'm'],
		es: ['trébol', 'm'],
		ru: ['трилистник', 'm'],
		uk: ['трилисник', 'm']
	}),
	figure('triangle', {
		de: ['Dreieck', 'n'],
		en: ['Triangle', 'n'],
		fr: ['triangle', 'm'],
		es: ['triángulo', 'm'],
		ru: ['треугольник', 'm'],
		uk: ['трикутник', 'm']
	})
];

/** Languages whose colour follows the noun ("cercle bleu"). */
const COLOUR_AFTER_NOUN = new Set(['fr', 'es']);

const LANGS = Object.keys(GEOMETRY_FIGURES[0].labels);
const langOf = (lang: string): string => {
	const base = lang.toLowerCase().split(/[-_@.]/)[0];
	return LANGS.includes(base) ? base : 'en';
};

const randomInt = (maxExclusive: number): number => {
	// Rejection sampling, so no value is slightly more likely than another.
	const limit = 2 ** 32 - (2 ** 32 % maxExclusive);
	const values = new Uint32Array(1);
	do crypto.getRandomValues(values);
	while (values[0] >= limit);
	return values[0] % maxExclusive;
};
const pick = <T>(items: readonly T[]): T => items[randomInt(items.length)];

const capitalise = (value: string): string =>
	value.charAt(0).toLocaleUpperCase() + value.slice(1);

/** The stem of a geometry drawing, e.g. `geometry-half-circle-2.svg` → `half-circle`. */
export const figureStemOfFile = (file: string): string | undefined =>
	/^geometry-(.+)-\d+\.svg$/.exec(file)?.[1];

/**
 * Every drawing of a shape, e.g. circle → circle-1, circle-2, circle-3: for
 * showing a name, so it includes a shape that is no longer offered.
 */
export const geometryFilesOfFigure = (stem: string): string[] =>
	drawableGeometryFiles().filter((file) => figureStemOfFile(file) === stem);

/** The drawings of a shape a person can get or pick; none for the triangle. */
export const offeredFilesOfFigure = (stem: string): string[] =>
	avatarFilesOfSet('geometry').filter(
		(file) => figureStemOfFile(file) === stem
	);

/** The colours of a geometry picture: the named colour and its legible ink. */
export const geometryAvatarColours = (
	colour: GeometryColour
): Pick<Avatar, 'bg' | 'iconColor'> => ({
	bg: colour.hex,
	iconColor: pickIconColor(colour.hex)
});

/** The words of the User-ID, e.g. ["blau", "kreis"]. */
const idWordsOf = (
	colour: GeometryColour,
	figureOf: GeometryFigure,
	lang: string
): string[] =>
	lang === 'de' || lang === 'fr' || lang === 'es'
		? [colour.idWords[lang], idSlugOf(figureOf.labels[lang].label)]
		: [colour.key, idSlugOf(figureOf.labels.en.label)];

/** Display name, e.g. "Blauer Kreis 4821", "Cercle bleu 4821". */
const displayNameOf = (
	colour: GeometryColour,
	figureOf: GeometryFigure,
	lang: string,
	suffix: number
): string => {
	const { label, gender } = figureOf.labels[lang];
	const forms = colour.labels[lang];
	const adjective = forms[gender] ?? forms.m;
	const words = COLOUR_AFTER_NOUN.has(lang)
		? [label, adjective]
		: [adjective, label];
	return `${capitalise(words.join(' '))} ${suffix}`;
};

/**
 * A geometry identity: colour + shape + number, with that shape drawn on
 * that colour. A given `file` keeps a drawing the person already has.
 */
export const geometryPseudonym = (
	lang: string,
	colour: GeometryColour,
	figureOf: GeometryFigure,
	file?: string
): Pseudonym => {
	const language = langOf(lang);
	const suffix = 1000 + randomInt(9000);
	const drawing =
		file && figureStemOfFile(file) === figureOf.stem
			? file
			: pick(offeredFilesOfFigure(figureOf.stem));
	return {
		displayName: displayNameOf(colour, figureOf, language, suffix),
		avatar: { file: drawing, ...geometryAvatarColours(colour) },
		animalLabel: '',
		name: '',
		usernameWords: idWordsOf(colour, figureOf, language),
		suffix
	};
};

/**
 * Colour + shape pairs never rolled for an advice seeker, because they read
 * as a symbol: the yellow star of the Nazi camps, the red and blue cross
 * (protected emblem, Blue Cross charity) and the red star (review on
 * ORISO-Frontend#3104), and the triangle in every colour, because coloured
 * triangles were badges in the Nazi camps (product owner, 30 Dec 2026). A
 * person may still type one; the generator never suggests it. The triangle
 * stays in `GEOMETRY_FIGURES` so that existing names are still read. The
 * UserService builds its list of accepted names from this set.
 */
export const DENIED_GEOMETRY_PAIRS: ReadonlySet<string> = new Set([
	'yellow+star',
	'red+star',
	'red+cross',
	'blue+cross',
	...GEOMETRY_COLOURS.map((colour) => `${colour.key}+triangle`)
]);

/** A fresh geometry identity in the given language, never a symbol pair. */
export const generateGeometryPseudonym = (lang = 'de'): Pseudonym => {
	for (;;) {
		const colour = pick(GEOMETRY_COLOURS);
		const drawn = pick(GEOMETRY_FIGURES);
		if (!DENIED_GEOMETRY_PAIRS.has(`${colour.key}+${drawn.stem}`))
			return geometryPseudonym(lang, colour, drawn);
	}
};

/**
 * Persons names (ORISO-Admin#1527 preview "Blue Mika 482"; Frank, 23 Dec:
 * "Blau unverändert"): colour + given name + number, the colour word not
 * inflected by the name, e.g. "Blau Mika 4821", User-ID `blau_mika_4821`.
 * The person is drawn on that colour; which of the 153 people is stored on
 * the account (`avatarId`), since a person has no word of its own.
 */
const personsColourWord = (colour: GeometryColour, lang: string): string =>
	lang === 'de' || lang === 'fr' || lang === 'es'
		? colour.idWords[lang]
		: colour.labels[lang].m;

/** A persons identity: `name` on `colour`, keeping a person already drawn. */
export const personsPseudonym = (
	lang: string,
	colour: GeometryColour,
	name: string,
	file?: string
): Pseudonym => {
	const language = langOf(lang);
	const suffix = 1000 + randomInt(9000);
	const people = avatarFilesOfSet('persons');
	const drawing = file && people.includes(file) ? file : pick(people);
	const idColour =
		language === 'de' || language === 'fr' || language === 'es'
			? colour.idWords[language]
			: colour.key;
	return {
		displayName: `${capitalise(personsColourWord(colour, language))} ${name} ${suffix}`,
		avatar: { file: drawing, ...geometryAvatarColours(colour) },
		animalLabel: '',
		name,
		usernameWords: [idColour, name],
		suffix
	};
};

/** A fresh persons identity in the given language. */
export const generatePersonsPseudonym = (lang = 'de'): Pseudonym => {
	const language = langOf(lang);
	const data = LANGUAGE_DATA[language] ?? LANGUAGE_DATA.en;
	// A given name that is also a shape word (es "Cruz", a cross) would make
	// "azul_cruz_4821" read as colour + shape, so every view drew a cross.
	const names = data.names.filter((name) => !isFigureWord(name));
	return personsPseudonym(language, pick(GEOMETRY_COLOURS), pick(names));
};

interface Prefixes {
	colours: ReadonlyArray<readonly [string, GeometryColour]>;
	figures: ReadonlyArray<readonly [string, GeometryFigure]>;
}

/* Built on first use: `askerName` imports this module and is imported here. */
let prefixes: Prefixes | undefined;
const prefixTables = (): Prefixes => {
	if (prefixes) return prefixes;
	const longestFirst = <T>(map: Map<string, T>) =>
		[...map.entries()].sort((a, b) => b[0].length - a[0].length);
	const colours = new Map<string, GeometryColour>();
	for (const colour of GEOMETRY_COLOURS) {
		const words = [
			colour.key,
			...Object.values(colour.idWords),
			...Object.values(colour.labels).flatMap((l) => Object.values(l))
		];
		for (const word of words) {
			const slug = idSlugOf(word);
			if (slug && !colours.has(slug)) colours.set(slug, colour);
		}
	}
	const figures = new Map<string, GeometryFigure>();
	for (const figureOf of GEOMETRY_FIGURES) {
		const words = [
			figureOf.stem,
			...Object.values(figureOf.labels).map((l) => l.label)
		];
		for (const word of words) {
			const slug = idSlugOf(word);
			if (slug && !figures.has(slug)) figures.set(slug, figureOf);
		}
	}
	prefixes = {
		colours: longestFirst(colours),
		figures: longestFirst(figures)
	};
	return prefixes;
};

/**
 * Colour and shape a User-ID names, e.g. `blau_kreis_4821`. Undefined for a
 * name that is not colour + shape + number (animal names, typed names).
 */
export const geometryOfAskerName = (
	raw?: string | null
): { colour: GeometryColour; figure: GeometryFigure } | undefined => {
	const slug = slugifyNameFragment(raw ?? '');
	if (!slug) return undefined;
	const { colours, figures } = prefixTables();
	for (const [colourWord, colour] of colours) {
		if (!slug.startsWith(`${colourWord}_`)) continue;
		const rest = slug.slice(colourWord.length + 1);
		// Only the generated form, colour + shape + four digits: an older typed
		// ID such as `blue_star_99` keeps its animal (review on #3104).
		for (const [figureWord, figureOf] of figures)
			if (new RegExp(`^${figureWord}_[1-9]\\d{3}$`).test(rest))
				return { colour, figure: figureOf };
	}
	return undefined;
};

/** Whether `word` names a shape in any language ("Cruz", "Kreis"). */
const isFigureWord = (word: string): boolean => {
	const slug = idSlugOf(word);
	return prefixTables().figures.some(([figureWord]) => figureWord === slug);
};

/* The colour words a persons User-ID starts with: the uninflected ones. */
let personsColourWords: ReadonlyArray<readonly [string, GeometryColour]>;
const personsColourTable = () => {
	if (personsColourWords) return personsColourWords;
	const words = new Map<string, GeometryColour>();
	for (const colour of GEOMETRY_COLOURS)
		for (const word of [colour.key, ...Object.values(colour.idWords)]) {
			const slug = idSlugOf(word);
			if (slug && !words.has(slug)) words.set(slug, colour);
		}
	personsColourWords = [...words.entries()].sort(
		(a, b) => b[0].length - a[0].length
	);
	return personsColourWords;
};

/**
 * The colour a persons User-ID names, e.g. `blau_mika_4821` → blue. Only
 * colour + given name + four digits; undefined for colour + shape names,
 * animal names and anything else.
 */
export const personsOfAskerName = (
	raw?: string | null
): { colour: GeometryColour } | undefined => {
	const slug = slugifyNameFragment(raw ?? '');
	if (!slug || geometryOfAskerName(slug)) return undefined;
	for (const [word, colour] of personsColourTable())
		if (new RegExp(`^${word}(?:_[a-z]+)+_[1-9]\\d{3}$`).test(slug))
			return { colour };
	return undefined;
};
