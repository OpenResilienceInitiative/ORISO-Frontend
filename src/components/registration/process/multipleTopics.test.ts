// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import type { RegistrationStep } from '../registrationSteps';
import { withMainTopicAsked, withMultipleTopicSteps } from './checkInSteps';
import { MAIN_TOPIC_STEP, TOPIC_STEP } from './checkInPlan';
import { questionStep, question } from './checkInFixtures';
import { shownSteps } from './stepConditions';
import {
	MainTopicSelection,
	MultipleTopicSelection,
	TopicSelection
} from '../topicSelection/TopicSelection';

const Step = () => null;

const platform: RegistrationStep[] = [
	{
		component: TopicSelection,
		name: TOPIC_STEP,
		mandatoryFields: ['mainTopic']
	},
	{ component: Step, name: 'zipcode', mandatoryFields: ['zipcode'] },
	{ component: Step, name: 'account-data' }
];

const names = (steps: { name: string }[]) => steps.map(({ name }) => name);

describe('withMultipleTopicSteps', () => {
	it('makes the topic step two screens: ticked topics, then the main topic', () => {
		const steps = withMultipleTopicSteps(platform);
		expect(names(steps)).toEqual([
			TOPIC_STEP,
			MAIN_TOPIC_STEP,
			'zipcode',
			'account-data'
		]);
		expect(steps[0].component).toBe(MultipleTopicSelection);
		expect(steps[0].mandatoryFields).toEqual([]);
		expect(steps[1].component).toBe(MainTopicSelection);
		expect(steps[1].mandatoryFields).toEqual(['mainTopic']);
	});

	it('keeps the steps without a topic step', () => {
		const steps = platform.slice(1);
		expect(withMultipleTopicSteps(steps)).toEqual(steps);
	});
});

describe('withMainTopicAsked', () => {
	const steps = withMultipleTopicSteps(platform);

	it('asks the main topic when several topics are ticked', () => {
		expect(withMainTopicAsked(steps, [3, 7])).toBe(steps);
	});

	it('skips it when one topic is ticked: the topic step holds the main topic', () => {
		const shown = withMainTopicAsked(steps, [3]);
		expect(names(shown)).toEqual([TOPIC_STEP, 'zipcode', 'account-data']);
		expect(shown[0].mandatoryFields).toEqual(['mainTopic']);
	});

	it('skips it while nothing is ticked', () => {
		expect(names(withMainTopicAsked(steps, undefined))).not.toContain(
			MAIN_TOPIC_STEP
		);
	});

	it('leaves a single topic registration alone', () => {
		expect(withMainTopicAsked(platform, [])).toBe(platform);
	});
});

describe('conditions on the topics ticked on the topic screen', () => {
	const followUp = {
		component: Step,
		name: 'journey-followUp',
		journeyStep: questionStep('followUp', [question('q')], {
			match: 'all',
			rules: [{ kind: 'topics', topicIds: [7] }]
		})
	};

	it('read the ticks without a topics add-on', () => {
		expect(
			names(
				shownSteps([followUp], {
					topicIds: [3, 7],
					multipleTopics: true
				})
			)
		).toEqual(['journey-followUp']);
	});

	it('read nothing in a single topic registration', () => {
		expect(names(shownSteps([followUp], { topicIds: [3, 7] }))).toEqual([]);
	});
});
