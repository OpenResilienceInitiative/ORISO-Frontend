import { describe, expect, it } from 'vite-plus/test';
import { checkInPlan } from './checkInPlan';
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
