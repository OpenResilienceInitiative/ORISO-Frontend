import { describe, expect, it } from 'vite-plus/test';
import { stepperStepNames } from './stepperSteps';

const DEFAULT_STEPS = [
	'topic-selection',
	'zipcode',
	'agency-selection',
	'account-data'
];

describe('the steps the registration stepper names', () => {
	it('names only the topic and the account page before the topic picks the journey', () => {
		expect(stepperStepNames(DEFAULT_STEPS, false)).toEqual([
			'topic-selection',
			'account-data'
		]);
		expect(
			stepperStepNames(
				['topic-selection', 'main-topic', ...DEFAULT_STEPS.slice(1)],
				false
			)
		).toEqual(['topic-selection', 'main-topic', 'account-data']);
	});

	it('names every step once they are known', () => {
		expect(stepperStepNames(DEFAULT_STEPS, true)).toEqual(DEFAULT_STEPS);
	});
});
