import { describe, expect, it } from 'vite-plus/test';
import { conditionHolds, shownSteps } from './stepConditions';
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
