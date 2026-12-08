import { describe, expect, it, vi } from 'vite-plus/test';
import {
	singleCategoryTopicOrder,
	buildRegistrationTopicPresentationGroups,
	getRegistrationCategoryIcon,
	getRegistrationCategoryName,
	RegistrationCategoryId,
	getRegistrationTopicDisplay,
	getRegistrationTopicIcon,
	getRegistrationTopicIconForGroup
} from './registrationDesign';

import { TopicsDataInterface } from '../../../globalState/interfaces/TopicsDataInterface';
import deCommon from '../../../resources/i18n/de/common.json';
import enCommon from '../../../resources/i18n/en/common.json';
import trCommon from '../../../resources/i18n/tr/common.json';

// The pinned de/en/tr copy never consults i18n, so this stub only ever answers
// for the languages #1154 is about. An unknown key returns the empty
// `defaultValue`, which is what i18next does for a key no catalogue carries.
const translations: Record<string, Record<string, string>> = {
	'registration.topic.catalog.trauerberatung.title': {
		ru: 'Консультация в связи с утратой'
	},
	'registration.topic.category.alter': { ru: 'Пожилой возраст' }
};

vi.mock('i18next', () => ({
	default: {
		isInitialized: true,
		t: (key: string, options?: { lng?: string; defaultValue?: string }) =>
			translations[key]?.[options?.lng ?? ''] ??
			options?.defaultValue ??
			''
	}
}));

/**
 * The cluster/topic taxonomy of the first registration step is owned by
 * Deutscher Caritasverband e.V. (ORISO-Frontend#973). These tests pin the
 * agreed wording and the agreed cluster membership so a future refactor of the
 * presentation layer cannot silently reshuffle the offering.
 */

const topicBySlug = (slug: string, id: number): TopicsDataInterface =>
	({
		id,
		name: slug,
		slug,
		description: '',
		internalIdentifier: slug,
		status: 'ACTIVE',
		createDate: '2026-08-07T00:00:00Z',
		updateDate: '2026-08-07T00:00:00Z',
		fallbackUrl: '',
		titles: {
			short: slug,
			long: slug,
			registrationDropdown: slug,
			welcome: slug
		}
	}) as unknown as TopicsDataInterface;

const ALL_TOPIC_SLUGS = [
	'general-social-counselling',
	'hospice-palliative-care-counselling',
	'life-in-old-age',
	'trauerberatung',
	'debt',
	'pregnancy',
	'offending',
	'sucht',
	'u25-suicide-prevention',
	'disability-psychological-impairment',
	'hiv-aids',
	'child-youth-rehabilitation',
	'cures-mothers-fathers',
	'parents-and-family',
	'counselling-men-boys',
	'children-youth-counselling',
	'school-to-work-transition',
	'initial-return-further-migration',
	'migration',
	'legal-guardianship-advance-care'
];

const allTopics = ALL_TOPIC_SLUGS.map((slug, index) =>
	topicBySlug(slug, index + 1)
);

describe('registration topic clusters (ORISO-Frontend#973)', () => {
	it('offers the six Caritas clusters in the agreed German wording and order', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			allTopics,
			'de'
		);

		expect(groups.map((group) => group.name)).toEqual([
			'Alter',
			'Besondere Lebenssituationen & Krisen',
			'Gesundheit & Sucht',
			'Kinder, Jugend, Erwachsene, Schwangerschaft und Familie',
			'Migration',
			'Teilhabe für Menschen mit Beeinträchtigungen'
		]);
	});

	it('offers the same six clusters in the agreed English wording', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			allTopics,
			'en'
		);

		expect(groups.map((group) => group.name)).toEqual([
			'Ageing, Older Adults',
			'Challenging Life Situations & Crises',
			'Health and Addiction',
			'Children, Young People and Families',
			'Migration & Integration',
			'Disability Inclusion'
		]);
	});

	it('assigns every topic to the agreed clusters (German wording)', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			allTopics,
			'de'
		);
		const assignment = Object.fromEntries(
			groups.map((group) => [
				group.name,
				group.topics.map(
					(placement) =>
						getRegistrationTopicDisplay(placement.topic, 'de').title
				)
			])
		);

		expect(assignment).toEqual({
			'Alter': [
				'Allgemeine Sozialberatung',
				'Hospiz- und Palliativberatung',
				'Leben im Alter',
				'Trauerberatung'
			],
			'Besondere Lebenssituationen & Krisen': [
				'Allgemeine Sozialberatung',
				'Hospiz- und Palliativberatung',
				'Schulden',
				'Schwangerschaft',
				'Straffälligkeit',
				'Sucht',
				'Trauerberatung',
				'[U25] Suizidprävention'
			],
			'Gesundheit & Sucht': [
				'Behinderung und psychische Beeinträchtigung',
				'HIV und Aids',
				'Hospiz- und Palliativberatung',
				'Kinder- und Jugend-Reha',
				'Kuren für Mütter und Väter',
				'Leben im Alter',
				'Sucht',
				'[U25] Suizidprävention'
			],
			'Kinder, Jugend, Erwachsene, Schwangerschaft und Familie': [
				'Allgemeine Sozialberatung',
				'Eltern und Familie',
				'Hospiz- und Palliativberatung',
				'Jungen- und Männerberatung',
				'Kinder und Jugendliche',
				'Kinder- und Jugend-Reha',
				'Kuren für Mütter und Väter',
				'Schwangerschaft',
				'Sucht',
				'Übergang von Schule zu Beruf',
				'Trauerberatung',
				'[U25] Suizidprävention'
			],
			'Migration': ['Aus-/Rück- und Weiterwanderung', 'Migration'],
			'Teilhabe für Menschen mit Beeinträchtigungen': [
				'Behinderung und psychische Beeinträchtigung',
				'Kinder- und Jugend-Reha',
				'Rechtliche Betreuung und Vorsorge'
			]
		});
	});

	it('renders every topic with the agreed English title', () => {
		const titles = Object.fromEntries(
			allTopics.map((topic) => [
				topic.slug,
				getRegistrationTopicDisplay(topic, 'en').title
			])
		);

		expect(titles).toEqual({
			'general-social-counselling': 'Social Support',
			'hospice-palliative-care-counselling':
				'Hospice and Palliative Care Support',
			'life-in-old-age': 'Later Life Support',
			'trauerberatung': 'Bereavement Support',
			'debt': 'Debt',
			'pregnancy': 'Pregnancy',
			'offending': 'Offender Support',
			'sucht': 'Addiction',
			'u25-suicide-prevention': '[U25] Suicide Prevention',
			'disability-psychological-impairment':
				'Disability and Mental Health Support',
			'hiv-aids': 'HIV and AIDS',
			'child-youth-rehabilitation': 'Pediatric Rehabilitation',
			'cures-mothers-fathers': 'Parent Health Rehabilitation',
			'parents-and-family': 'Parent and Family Support',
			'counselling-men-boys': "Boys and Men's Support",
			'children-youth-counselling': 'Children and Young People',
			'school-to-work-transition': 'School-to-Work Transition',
			'initial-return-further-migration': 'Relocation and Return Support',
			'migration': 'Migration Support',
			'legal-guardianship-advance-care':
				'Supported Decision-Making and Advance Planning'
		});
	});

	// Topics created through the admin panel carry no slug — the form only
	// offers name, description, internal identifier and status. The four
	// topics #973 still needs from the backend must therefore be reachable by
	// internal identifier alone, and "migration" is already taken by
	// Aus-/Rück- und Weiterwanderung.
	it.each([
		['school-to-work', 'Übergang von Schule zu Beruf'],
		['addiction', 'Sucht'],
		['bereavement', 'Trauerberatung'],
		['migration-support', 'Migration']
	])(
		'recognises internal identifier "%s" when the backend sends no slug',
		(internalIdentifier, expectedTitle) => {
			const backendTopic = { slug: undefined, internalIdentifier };

			expect(getRegistrationTopicDisplay(backendTopic, 'de').title).toBe(
				expectedTitle
			);
		}
	);

	it('keeps Aus-/Rück- und Weiterwanderung on the internal identifier it already uses', () => {
		expect(
			getRegistrationTopicDisplay(
				{ slug: undefined, internalIdentifier: 'migration' },
				'de'
			).title
		).toBe('Aus-/Rück- und Weiterwanderung');
	});

	it('gives the school-to-work topic its own icon rather than the cluster fallback', () => {
		const icon = getRegistrationTopicIcon({
			slug: 'school-to-work-transition',
			internalIdentifier: 'school-to-work'
		});

		expect(icon).not.toBe(getRegistrationCategoryIcon(10004));
		expect(icon).toContain('schule');
	});

	it('keeps a topic that lives in several clusters independently selectable', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			allTopics,
			'de'
		);
		const addictionPlacements = groups
			.flatMap((group) => group.topics)
			.filter((placement) => placement.topic.slug === 'sucht');

		expect(addictionPlacements).toHaveLength(3);
		expect(
			new Set(addictionPlacements.map((p) => p.placementId)).size
		).toBe(3);
		expect(new Set(addictionPlacements.map((p) => p.topic.id)).size).toBe(
			1
		);
	});

	it('drops topics the backend does not offer instead of rendering empty rows', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			allTopics.filter((topic) => topic.slug !== 'migration'),
			'de'
		);
		const migrationGroup = groups.find(
			(group) => group.name === 'Migration'
		);

		expect(
			migrationGroup?.topics.map(
				(placement) =>
					getRegistrationTopicDisplay(placement.topic, 'de').title
			)
		).toEqual(['Aus-/Rück- und Weiterwanderung']);
	});
});

/**
 * Registration topic copy used to resolve through a `de | en | tr` table whose
 * default branch was English, so a Russian advice seeker got a Russian frame
 * around an English topic list. The pinned three stay pinned; every other
 * language now resolves through i18n and degrades to German like the rest of
 * the registration flow.
 */
describe('registration topic copy for other languages (ORISO-Frontend#1154)', () => {
	const bereavement = topicBySlug('trauerberatung', 1);

	it('renders a translated topic title when the catalogue carries one', () => {
		expect(getRegistrationTopicDisplay(bereavement, 'ru').title).toBe(
			'Консультация в связи с утратой'
		);
	});

	it('renders a translated cluster name when the catalogue carries one', () => {
		expect(getRegistrationCategoryName('alter', 'ru')).toBe(
			'Пожилой возраст'
		);
	});

	it('degrades an untranslated topic to German rather than English', () => {
		const { title } = getRegistrationTopicDisplay(
			topicBySlug('debt', 2),
			'ru'
		);

		expect(title).not.toBe('Debt');
		expect(title).toBe('Schulden');
	});

	it('degrades an untranslated cluster to German rather than English', () => {
		expect(getRegistrationCategoryName('migration', 'fr')).toBe(
			'Migration'
		);
		expect(getRegistrationCategoryName('gesundheit', 'fr')).toBe(
			'Gesundheit & Sucht'
		);
	});

	it('never renders the English cluster names for an unpinned language', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			allTopics,
			'ti'
		);

		expect(groups.map((group) => group.name)).not.toContain(
			'Ageing, Older Adults'
		);
		expect(groups.map((group) => group.name)).not.toContain(
			'Disability Inclusion'
		);
	});

	it.each([
		['de', 'Trauerberatung'],
		['en', 'Bereavement Support'],
		['tr', 'Yas danışmanlığı']
	])('keeps the agreed %s wording pinned in code', (locale, expected) => {
		expect(getRegistrationTopicDisplay(bereavement, locale).title).toBe(
			expected
		);
	});
});

/**
 * de/en/tr copy is served from the pinned code table, not from i18n, so that
 * translation tooling cannot reword what Caritas agreed (#973). The catalogue
 * still has to carry those strings: the drift guard requires every locale to
 * hold the German key set, and Weblate needs the German source to translate
 * from. That leaves two copies of the same three languages, so pin them to
 * each other — otherwise they drift apart silently.
 */
describe('pinned copy matches the catalogue it is duplicated into', () => {
	type CatalogueTopicCopy = {
		category: Record<string, string>;
		catalog: Record<string, { title: string; description: string }>;
	};

	const catalogueOf = (catalogue: unknown): CatalogueTopicCopy =>
		(catalogue as { registration: { topic: CatalogueTopicCopy } })
			.registration.topic;

	it.each([
		['de', deCommon],
		['en', enCommon],
		['tr', trCommon]
	])('%s/common.json matches the pinned table', (locale, catalogue) => {
		const { category, catalog } = catalogueOf(catalogue);

		Object.entries(catalog).forEach(([slug, copy]) => {
			const display = getRegistrationTopicDisplay(
				topicBySlug(slug, 1),
				locale
			);

			expect(display.title, `${locale} ${slug} title`).toBe(copy.title);
			expect(display.description, `${locale} ${slug} description`).toBe(
				copy.description
			);
		});

		Object.entries(category).forEach(([id, name]) => {
			expect(
				getRegistrationCategoryName(
					id as RegistrationCategoryId,
					locale
				),
				`${locale} category ${id}`
			).toBe(name);
		});
	});
});

/**
 * Since the ConsultingTypeService ships the Caritas topics itself (with icons and
 * every translation) and the platform admin can override them, a topic that carries
 * an `icon` comes from that catalogue: its texts, pictures and categories win. A
 * backend without the catalogue sends no `icon`, and the built-in copy stays.
 */
describe('topic catalogue from the API', () => {
	const fromCatalogue = (
		slug: string,
		id: number,
		overrides: Partial<TopicsDataInterface> = {}
	): TopicsDataInterface => ({
		...topicBySlug(slug, id),
		icon: `/service/topic/public/icons/${slug}.png`,
		...overrides
	});

	it('shows the text the platform admin saved instead of the built-in copy', () => {
		const display = getRegistrationTopicDisplay(
			fromCatalogue('debt', 5, {
				name: 'Geld & Schulden',
				description: 'Wir helfen bei Geldsorgen.'
			}),
			'de'
		);

		expect(display).toEqual({
			title: 'Geld & Schulden',
			description: 'Wir helfen bei Geldsorgen.'
		});
	});

	it('shows the picture the platform admin uploaded for a topic', () => {
		const ownPicture = 'data:image/png;base64,iVBORw0KGgo=';
		const topic = fromCatalogue('debt', 5, { icon: ownPicture });

		expect(getRegistrationTopicIcon(topic)).toBe(ownPicture);
		expect(getRegistrationTopicIconForGroup(topic, 10001)).toBe(ownPicture);
	});

	it('shows an uploaded topic picture also in the built-in categories', () => {
		const ownPicture = 'data:image/png;base64,iVBORw0KGgo=';
		const topics = allTopics.map((topic) =>
			topic.slug === 'debt' ? { ...topic, icon: ownPicture } : topic
		);

		const debtRows = buildRegistrationTopicPresentationGroups(topics, 'de')
			.flatMap(({ topics: rows }) => rows)
			.filter(({ topic }) => topic.slug === 'debt');

		expect(debtRows.length).toBeGreaterThan(0);
		debtRows.forEach(({ icon }) => expect(icon).toBe(ownPicture));
	});

	it('keeps the per-category picture of a shipped Caritas icon', () => {
		const topic = fromCatalogue('u25-suicide-prevention', 9);

		expect(getRegistrationTopicIconForGroup(topic, 10002)).toBe(
			getRegistrationTopicIconForGroup(
				topicBySlug('u25-suicide-prevention', 9),
				10002
			)
		);
		expect(getRegistrationTopicIcon(topic)).toBe(
			getRegistrationTopicIcon(topicBySlug('u25-suicide-prevention', 9))
		);
	});

	it('loads the shipped icon of a topic the frontend does not know from the topic service', () => {
		const topic = fromCatalogue('new-topic', 30, {
			icon: '/service/topic/public/icons/t-05-schulden.png'
		});

		expect(getRegistrationTopicIcon(topic)).toMatch(
			/\/service\/topic\/public\/icons\/t-05-schulden\.png$/
		);
	});

	const alterGroup = {
		id: 1,
		name: 'Alter',
		icon: '/service/topic/public/icons/cat-02.png',
		topicIds: [3, 1]
	};
	const ownGroup = {
		id: 7,
		name: 'Wohnen',
		icon: 'data:image/png;base64,AAAA',
		topicIds: [5, 99]
	};
	const catalogueTopics = [
		fromCatalogue('general-social-counselling', 1),
		fromCatalogue('life-in-old-age', 3),
		fromCatalogue('debt', 5)
	];

	it('shows the categories in the order, with the topics and names the platform admin saved', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			catalogueTopics,
			'de',
			[ownGroup, alterGroup]
		);

		expect(
			groups.map(({ id, name, topicIds }) => ({ id, name, topicIds }))
		).toEqual([
			{ id: 7, name: 'Wohnen', topicIds: [5] },
			{ id: 1, name: 'Alter', topicIds: [3, 1] }
		]);
		expect(groups[0].icon).toBe('data:image/png;base64,AAAA');
		expect(groups[1].icon).toBe(getRegistrationCategoryIcon(10001));
		expect(groups[1].topics[0].icon).toBe(
			buildRegistrationTopicPresentationGroups(
				allTopics,
				'de'
			)[0].topics.find(({ topic }) => topic.slug === 'life-in-old-age')
				?.icon
		);
	});

	it('shows the shipped picture the platform admin chose for a known category', () => {
		const [crisisPicture] = buildRegistrationTopicPresentationGroups(
			catalogueTopics,
			'de',
			[{ ...alterGroup, icon: '/service/topic/public/icons/cat-05.png' }]
		).map(({ icon }) => icon);
		const [otherShipped] = buildRegistrationTopicPresentationGroups(
			catalogueTopics,
			'de',
			[{ ...alterGroup, icon: '/service/topic/public/icons/cat-06.png' }]
		).map(({ icon }) => icon);

		expect(crisisPicture).toBe(getRegistrationCategoryIcon(10002));
		expect(crisisPicture).not.toBe(getRegistrationCategoryIcon(10001));
		expect(otherShipped).toMatch(
			/\/service\/topic\/public\/icons\/cat-06\.png$/
		);
	});

	it('gives every category its own panel id, also a category the frontend does not know', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			catalogueTopics,
			'de',
			[ownGroup, alterGroup]
		);

		expect(groups.map(({ categoryId }) => categoryId)).toEqual([
			'group-7',
			'alter'
		]);
	});

	it('keeps the built-in categories when the topic service sends no catalogue', () => {
		const groups = buildRegistrationTopicPresentationGroups(
			allTopics,
			'de',
			[{ id: 1, name: 'Alt', topicIds: [1] }]
		);

		expect(groups).toHaveLength(6);
		expect(groups[0].name).toBe('Alter');
	});
});

describe('registrationDisabledButtonSx', () => {
	it('takes the disabled colours from the scheme tokens, not from light-only literals', async () => {
		const { registrationDisabledButtonSx } = await import(
			'./registrationDesign'
		);
		const disabled = registrationDisabledButtonSx['&.Mui-disabled'];

		// M3 disabled: on-surface at 12 % (container) and 38 % (content), so a
		// dark device gets light ink on a dark fill (W2/W8).
		expect(disabled.backgroundColor).toBe(
			'color-mix(in srgb, var(--m3-on-surface, #1b1b1c) 12%, transparent)'
		);
		expect(disabled.color).toBe(
			'color-mix(in srgb, var(--m3-on-surface, #1b1b1c) 38%, transparent)'
		);
		expect(JSON.stringify(disabled)).not.toMatch(/rgba\(0, 0, 0/);
	});
});

describe('singleCategoryTopicOrder', () => {
	const group = (id: number, topicIds: number[]) =>
		({ id, name: { de: `G${id}` }, topicIds }) as never;
	const offered = [{ id: 21 }, { id: 22 }, { id: 30 }];

	it('takes the order of the one category that holds every offered topic', () => {
		expect(
			singleCategoryTopicOrder(offered, [
				group(1, [5, 6]),
				group(2, [22, 21, 99, 30])
			])
		).toEqual([22, 21, 30]);
	});

	it('ignores categories with a picture that hold no offered topic', () => {
		expect(
			singleCategoryTopicOrder(offered, [
				{ ...(group(1, [5, 6]) as object), icon: 'x' } as never,
				group(2, [30, 21, 22])
			])
		).toEqual([30, 21, 22]);
	});

	it('gives no order for several categories, none, or one that misses a topic', () => {
		expect(
			singleCategoryTopicOrder(offered, [
				group(1, [21]),
				group(2, [22, 30])
			])
		).toBeUndefined();
		expect(singleCategoryTopicOrder(offered, [])).toBeUndefined();
		expect(singleCategoryTopicOrder(offered, undefined)).toBeUndefined();
		expect(
			singleCategoryTopicOrder(offered, [group(1, [21, 22])])
		).toBeUndefined();
		expect(
			singleCategoryTopicOrder(offered, [
				{ ...(group(2, [22, 21, 30]) as object), icon: 'x' } as never
			])
		).toBeUndefined();
	});
});
