import { describe, expect, it } from 'vite-plus/test';
import { checkInPlan, journeyEmailStep } from './checkInPlan';
import { addon, core, question, questionStep } from './checkInFixtures';

const PLATFORM = [
	'topic-selection',
	'zipcode',
	'agency-selection',
	'account-data'
];

const plan = (
	departure: Parameters<typeof checkInPlan>[0],
	platform = PLATFORM
) =>
	checkInPlan(departure, platform).map(
		({ name, block }) => `${name}:${block}`
	);

describe('checkInPlan', () => {
	it('follows the journey and puts the account screen last', () => {
		expect(
			plan([
				core('t', 'topic'),
				core('u', 'username'),
				core('p', 'postcode'),
				questionStep('q1', [question('a')]),
				core('a', 'agency'),
				core('c', 'consent'),
				core('e', 'email')
			])
		).toEqual([
			'topic-selection:platform',
			'zipcode:postcode',
			'journey-q1:question',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});

	it('skips the topics add-on when the topic screen ticks several topics', () => {
		expect(
			checkInPlan(
				[
					addon('topics', 'topics'),
					core('t', 'topic'),
					addon('age', 'age'),
					core('a', 'agency')
				],
				PLATFORM,
				{ multipleTopics: true }
			).map(({ name, block }) => `${name}:${block}`)
		).toEqual([
			'topic-selection:platform',
			'age:ageYears',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});

	it('asks the topic later, out of the ticked topics after the topics add-on', () => {
		expect(
			plan([
				addon('age', 'age'),
				addon('gender', 'gender'),
				addon('topics', 'topics'),
				core('t', 'topic'),
				addon('lang', 'language'),
				core('a', 'agency'),
				core('c', 'consent')
			])
		).toEqual([
			'age:ageYears',
			'gender:gender',
			'topics:topics',
			'topic-selection:topicChoice',
			'language:language',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});

	it('uses the platform topic step when no topics add-on comes before it', () => {
		expect(
			plan([
				addon('age', 'age'),
				core('t', 'topic'),
				core('c', 'consent')
			])
		).toEqual([
			'age:ageYears',
			'topic-selection:platform',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});

	it('skips the topic, the centre and a matching-only postcode a link preselects', () => {
		const linked = ['account-data'];
		expect(
			plan(
				[
					core('t', 'topic'),
					core('p', 'postcode', {
						use: { counsellor: false, statistics: false }
					}),
					core('a', 'agency'),
					core('c', 'consent')
				],
				linked
			)
		).toEqual(['account-data:platform']);
		expect(
			plan(
				[
					core('t', 'topic'),
					core('p', 'postcode', {
						use: { counsellor: false, statistics: true }
					}),
					core('a', 'agency'),
					core('c', 'consent')
				],
				linked
			)
		).toEqual(['zipcode:postcode', 'account-data:platform']);
	});

	it('keeps the platform steps a journey does not place', () => {
		expect(plan([core('c', 'consent')], [...PLATFORM, 'age'])).toEqual([
			'topic-selection:platform',
			'agency-selection:agency',
			'age:platform',
			'account-data:platform'
		]);
	});

	it('leaves out add-ons and kinds the registration does not ask', () => {
		expect(
			plan([
				core('t', 'topic'),
				addon('x', 'accountCompletion'),
				{
					id: 'm',
					kind: 'message',
					title: {},
					description: {}
				},
				core('c', 'consent')
			])
		).toEqual([
			'topic-selection:platform',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});
});

const linked = <S extends { withPrevious?: boolean }>(step: S): S => ({
	...step,
	withPrevious: true
});

const screens = (
	departure: Parameters<typeof checkInPlan>[0],
	platform = PLATFORM
) =>
	checkInPlan(departure, platform).map(({ name, block, members }) =>
		members
			? `${name}:${block}[${members.map((m) => m.name).join(',')}]`
			: `${name}:${block}`
	);

describe('checkInPlan: linked steps share a screen', () => {
	it('joins a run of linked steps into one screen named after its first step', () => {
		expect(
			screens([
				core('t', 'topic'),
				addon('age', 'age'),
				linked(addon('gender', 'gender')),
				linked(questionStep('q1', [question('a')])),
				core('p', 'postcode'),
				linked(addon('lang', 'language')),
				core('c', 'consent')
			])
		).toEqual([
			'topic-selection:platform',
			'age:screen[age,gender,journey-q1]',
			'zipcode:screen[zipcode,language]',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});

	it('ignores a link on a step that may not share a screen', () => {
		expect(
			screens([
				addon('age', 'age'),
				linked(core('t', 'topic')),
				linked(addon('gender', 'gender')),
				linked({
					id: 'panel',
					kind: 'panel',
					title: {},
					description: {}
				}),
				linked(addon('extra', 'accountCompletion')),
				linked(addon('state', 'state')),
				core('c', 'consent')
			])
		).toEqual([
			'age:ageYears',
			'topic-selection:platform',
			'gender:gender',
			'journey-panel:panel',
			'state:state',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});

	it('ignores a link on the first step and after the account screen', () => {
		expect(
			screens([
				linked(addon('age', 'age')),
				core('u', 'username'),
				linked(addon('gender', 'gender')),
				core('c', 'consent')
			])
		).toEqual([
			'topic-selection:platform',
			'age:ageYears',
			'gender:gender',
			'agency-selection:agency',
			'account-data:platform'
		]);
	});

	it('keeps a screen together when a step inside it is not asked', () => {
		expect(
			screens(
				[
					core('t', 'topic'),
					addon('age', 'age'),
					linked(
						core('p', 'postcode', {
							use: { counsellor: false, statistics: false }
						})
					),
					linked(addon('gender', 'gender')),
					core('c', 'consent')
				],
				['topic-selection', 'account-data']
			)
		).toEqual([
			'topic-selection:platform',
			'age:screen[age,gender]',
			'account-data:platform'
		]);
	});

	it('leaves a plan without links as it was', () => {
		const departure = [
			core('t', 'topic'),
			addon('age', 'age'),
			addon('gender', 'gender'),
			questionStep('q1', [question('a')]),
			core('c', 'consent')
		];
		expect(
			checkInPlan(departure, PLATFORM).every((entry) => !entry.members)
		).toBe(true);
		expect(
			screens(departure.map((step) => ({ ...step, withPrevious: false })))
		).toEqual(screens(departure));
	});
});

describe('journeyEmailStep', () => {
	const journey = (departure: Parameters<typeof checkInPlan>[0]) => ({
		id: 'j',
		conversationType: 'AGENCY_COUNSELLING',
		phases: { departure }
	});

	it('finds the e-mail core of the check-in', () => {
		const email = core('mail', 'email');
		expect(
			journeyEmailStep(journey([core('name', 'username'), email]))
		).toBe(email);
	});

	it('finds none without one or without a journey', () => {
		expect(
			journeyEmailStep(journey([core('name', 'username')]))
		).toBeUndefined();
		expect(journeyEmailStep(null)).toBeUndefined();
	});
});
