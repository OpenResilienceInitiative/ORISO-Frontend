import {
	ACCOUNT_STEP,
	MAIN_TOPIC_STEP,
	TOPIC_STEP
} from './process/checkInPlan';

/** Until the topic picks the journey, only the topic screens and the account page are certain. */
export const stepperStepNames = (
	stepNames: string[],
	stepsAfterTopicKnown: boolean
) =>
	stepsAfterTopicKnown
		? stepNames
		: stepNames.filter(
				(name) =>
					name === TOPIC_STEP ||
					name === MAIN_TOPIC_STEP ||
					name === ACCOUNT_STEP
			);
