import { describe, expect, it } from 'vite-plus/test';
import {
	answersOfShown,
	conditionDataBefore,
	conditionHolds,
	journeyStepsOf,
	shownQuestions,
	shownSteps
} from './stepConditions';
import type { JourneyStep } from '../../journey/journeyModel';
import { addon, core, question, questionStep } from './checkInFixtures';

const answered = (questionId: string, choices: string[]) => ({
	questions: { [questionId]: { choices } },
	ratings: {}
});

describe('conditionHolds', () => {
	const data = {
		mainTopicId: 3,
		topicIds: [5, 7],
		answers: { reason: answered('who', ['who-b']) }
	};

	it('reads the topic, the ticked topics and earlier answers', () => {
		expect(
			conditionHolds(
				{ match: 'all', rules: [{ kind: 'topic', topicIds: [3] }] },
				data
			)
		).toBe(true);
		expect(
			conditionHolds(
				{ match: 'all', rules: [{ kind: 'topics', topicIds: [9, 7] }] },
				data
			)
		).toBe(true);
		expect(
			conditionHolds(
				{
					match: 'all',
					rules: [
						{
							kind: 'answer',
							stepId: 'reason',
							questionId: 'who',
							optionIds: ['who-a']
						}
					]
				},
				data
			)
		).toBe(false);
	});

	it('needs every rule for all and one for any', () => {
		const rules = [
			{ kind: 'topic' as const, topicIds: [3] },
			{ kind: 'topics' as const, topicIds: [99] }
		];
		expect(conditionHolds({ match: 'all', rules }, data)).toBe(false);
		expect(conditionHolds({ match: 'any', rules }, data)).toBe(true);
	});

	it('holds without a condition or without rules', () => {
		expect(conditionHolds(undefined, {})).toBe(true);
		expect(conditionHolds({ match: 'all', rules: [] }, {})).toBe(true);
	});
});

describe('shownSteps', () => {
	const reason = questionStep('reason', [question('who')]);
	const relatives = questionStep('relatives', [question('rel')], {
		match: 'all',
		rules: [
			{
				kind: 'answer',
				stepId: 'reason',
				questionId: 'who',
				optionIds: ['who-b']
			}
		]
	});
	const afterRelatives = questionStep('more', [question('more')], {
		match: 'any',
		rules: [
			{
				kind: 'answer',
				stepId: 'relatives',
				questionId: 'rel',
				optionIds: ['rel-a']
			}
		]
	});
	const gambling = questionStep('gambling', [question('g')], {
		match: 'all',
		rules: [{ kind: 'topics', topicIds: [5] }]
	});
	const steps = [
		addon('topics', 'topics'),
		reason,
		relatives,
		afterRelatives,
		gambling,
		core('topic', 'topic')
	].map((journeyStep) => ({ name: journeyStep.id, journeyStep }));
	const names = (data: Parameters<typeof shownSteps>[1]) =>
		shownSteps(steps, data).map((step) => step.name);

	it('skips a step whose condition fails', () => {
		expect(
			names({ processAnswers: { reason: answered('who', ['who-a']) } })
		).toEqual(['topics', 'reason', 'topic']);
	});

	it('shows a step once an earlier answer meets its condition', () => {
		expect(
			names({
				topicIds: [5],
				processAnswers: {
					reason: answered('who', ['who-b']),
					relatives: answered('rel', ['rel-a'])
				}
			})
		).toEqual([
			'topics',
			'reason',
			'relatives',
			'more',
			'gambling',
			'topic'
		]);
	});

	it('lets the answers of a hidden step count for nothing', () => {
		expect(
			names({
				processAnswers: {
					reason: answered('who', ['who-a']),
					relatives: answered('rel', ['rel-a'])
				}
			})
		).toEqual(['topics', 'reason', 'topic']);
	});

	it('reads ticked topics only from a shown topics add-on before the step', () => {
		const withoutAddon = steps.filter((step) => step.name !== 'topics');
		expect(
			shownSteps(withoutAddon, { topicIds: [5] }).map((step) => step.name)
		).toEqual(['reason', 'topic']);
	});

	it('keeps steps that are not check-in steps', () => {
		expect(
			shownSteps([{ name: 'account-data' }], {}).map((step) => step.name)
		).toEqual(['account-data']);
	});
});

describe('shownSteps on a screen of linked steps', () => {
	interface Step {
		name: string;
		journeyStep?: JourneyStep;
		members?: Step[];
		mandatoryFields?: string[];
	}
	const whenReason = (optionId: string) => ({
		match: 'all' as const,
		rules: [
			{
				kind: 'answer' as const,
				stepId: 'reason',
				questionId: 'who',
				optionIds: [optionId]
			}
		]
	});
	const step = (journeyStep: JourneyStep, mandatoryFields?: string[]) => ({
		name: journeyStep.id,
		journeyStep,
		mandatoryFields
	});
	const screen = (members: Step[]): Step => ({
		name: members[0].name,
		members,
		journeyStep: members[0].journeyStep
	});
	const reason = questionStep('reason', [question('who')]);
	const age = addon('age', 'age', { when: whenReason('who-b') });
	const after = questionStep('after', [question('x')], whenReason('who-b'));
	const steps: Step[] = [
		screen([step(reason), step(age, ['age']), step(after)]),
		{ name: 'account-data' }
	];
	const describeShown = (data: Parameters<typeof shownSteps>[1]) =>
		shownSteps(steps, data).map(({ name, members, mandatoryFields }) => ({
			name,
			members: members?.map((member) => member.name),
			mandatoryFields
		}));

	it('hides a member live on an answer given on the same screen', () => {
		expect(
			describeShown({
				processAnswers: { reason: answered('who', ['who-a']) }
			})
		).toEqual([
			{ name: 'reason', members: ['reason'], mandatoryFields: [] },
			{ name: 'account-data' }
		]);
		expect(
			describeShown({
				processAnswers: { reason: answered('who', ['who-b']) }
			})
		).toEqual([
			{
				name: 'reason',
				members: ['reason', 'age', 'after'],
				mandatoryFields: ['age']
			},
			{ name: 'account-data' }
		]);
	});

	it('skips a screen whose members are all hidden, keeping its name', () => {
		const hidden: Step[] = [
			screen([step(age), step(after)]),
			{ name: 'account-data' }
		];
		expect(shownSteps(hidden, {}).map(({ name }) => name)).toEqual([
			'account-data'
		]);
		const firstHidden = shownSteps([screen([step(age), step(reason)])], {});
		expect(firstHidden.map(({ name }) => name)).toEqual(['age']);
		expect(firstHidden[0].journeyStep).toBe(reason);
	});

	it('lists the check-in steps a screen shows', () => {
		const [shown] = shownSteps(steps, {
			processAnswers: { reason: answered('who', ['who-b']) }
		});
		expect(journeyStepsOf(shown)).toEqual([reason, age, after]);
		expect(journeyStepsOf({ journeyStep: reason })).toEqual([reason]);
		expect(journeyStepsOf({})).toEqual([]);
	});
});

describe('question conditions', () => {
	const ifChosen = (
		stepId: string,
		questionId: string,
		optionId: string
	) => ({
		match: 'all' as const,
		rules: [
			{
				kind: 'answer' as const,
				stepId,
				questionId,
				optionIds: [optionId]
			}
		]
	});
	const reason = questionStep('reason', [
		question('who'),
		question('relation', { when: ifChosen('reason', 'who', 'who-b') }),
		question('since', {
			when: ifChosen('reason', 'relation', 'relation-a')
		})
	]);
	const followUp = questionStep('follow', [
		question('care', { when: ifChosen('reason', 'relation', 'relation-a') })
	]);
	const answers = (questions: Record<string, string[]>) => ({
		questions: Object.fromEntries(
			Object.entries(questions).map(([id, choices]) => [id, { choices }])
		),
		ratings: {}
	});

	it('shows a question while an earlier question of its step holds', () => {
		const ids = (own: Record<string, string[]>) =>
			shownQuestions(reason, answers(own)).map(({ id }) => id);
		expect(ids({})).toEqual(['who']);
		expect(ids({ who: ['who-b'] })).toEqual(['who', 'relation']);
		expect(ids({ who: ['who-b'], relation: ['relation-a'] })).toEqual([
			'who',
			'relation',
			'since'
		]);
	});

	it('counts the answer of a hidden question for nothing', () => {
		const stale = answers({ who: ['who-a'], relation: ['relation-a'] });
		expect(shownQuestions(reason, stale).map(({ id }) => id)).toEqual([
			'who'
		]);
		const processAnswers = { reason: stale, follow: answers({}) };
		expect(answersOfShown([reason, followUp], { processAnswers })).toEqual({
			reason: answers({ who: ['who-a'] }),
			follow: answers({})
		});
		const before = conditionDataBefore(
			[reason, followUp],
			{ processAnswers },
			'follow'
		);
		expect(shownQuestions(followUp, undefined, before)).toEqual([]);
	});

	it('reads questions of earlier steps', () => {
		const processAnswers = {
			reason: answers({ who: ['who-b'], relation: ['relation-a'] })
		};
		const before = conditionDataBefore(
			[reason, followUp],
			{ processAnswers },
			'follow'
		);
		expect(shownQuestions(followUp, undefined, before)).toEqual(
			followUp.questions
		);
	});

	it('hides a later step whose rule names a hidden question', () => {
		const later = questionStep(
			'later',
			[question('x')],
			ifChosen('reason', 'relation', 'relation-a')
		);
		const shown = shownSteps(
			[{ journeyStep: reason }, { journeyStep: later }],
			{
				processAnswers: {
					reason: answers({
						who: ['who-a'],
						relation: ['relation-a']
					})
				}
			}
		);
		expect(shown.map(({ journeyStep }) => journeyStep)).toEqual([reason]);
	});
});
