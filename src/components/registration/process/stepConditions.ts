import type {
	ConditionRule,
	JourneyStep,
	StepAnswers,
	StepCondition
} from '../../journey/journeyModel';

/** What the earlier, shown steps of a check-in hold when a condition is read. */
export interface ConditionData {
	mainTopicId?: number;
	topicIds?: number[];
	answers?: Record<string, StepAnswers>;
}

export const ruleHolds = (rule: ConditionRule, data: ConditionData) => {
	if (rule.kind === 'topic') {
		return (
			data.mainTopicId !== undefined &&
			rule.topicIds.includes(data.mainTopicId)
		);
	}
	if (rule.kind === 'topics') {
		return (data.topicIds ?? []).some((id) => rule.topicIds.includes(id));
	}
	const chosen =
		data.answers?.[rule.stepId]?.questions?.[rule.questionId]?.choices ??
		[];
	return chosen.some((id) => rule.optionIds.includes(id));
};

export const conditionHolds = (
	condition: StepCondition | undefined,
	data: ConditionData
): boolean => {
	if (!condition || condition.rules.length === 0) return true;
	return condition.match === 'any'
		? condition.rules.some((rule) => ruleHolds(rule, data))
		: condition.rules.every((rule) => ruleHolds(rule, data));
};

/** The registration's draft as far as a condition can read it. */
export interface CheckInData {
	mainTopicId?: number;
	/** Ticked by the add-on "Weitere Themen". */
	topicIds?: number[];
	processAnswers?: Record<string, StepAnswers>;
}

const isAnswerStep = (step: JourneyStep) =>
	step.kind === 'question' || step.kind === 'rating';

interface ConditionalStep<S> {
	journeyStep?: JourneyStep;
	/** A screen of several check-in steps: each shows while its own condition holds. */
	members?: S[];
	mandatoryFields?: string[];
}

/** The check-in steps a registration step shows: its own, or those of its members. */
export const journeyStepsOf = <S extends ConditionalStep<S>>(
	step: S
): JourneyStep[] =>
	step.members
		? step.members.flatMap(journeyStepsOf)
		: step.journeyStep
			? [step.journeyStep]
			: [];

/**
 * The steps whose condition holds, read in order (ADR-040 decision 3). A condition only sees what
 * shown steps before it hold, so the answers of a hidden step count for nothing. A screen keeps
 * its shown members and goes when none is left.
 */
export const shownSteps = <S extends ConditionalStep<S>>(
	steps: readonly S[],
	data: CheckInData
): S[] => {
	const answers: Record<string, StepAnswers> = {};
	let ticked: number[] = [];
	const shows = ({ journeyStep }: S) => {
		if (!journeyStep) return true;
		if (
			!conditionHolds(journeyStep.when, {
				mainTopicId: data.mainTopicId,
				topicIds: ticked,
				answers
			})
		) {
			return false;
		}
		const own = data.processAnswers?.[journeyStep.id];
		if (isAnswerStep(journeyStep) && own) answers[journeyStep.id] = own;
		if (journeyStep.kind === 'addon' && journeyStep.addon === 'topics') {
			ticked = data.topicIds ?? [];
		}
		return true;
	};
	return steps.flatMap((step): S[] => {
		if (!step.members) return shows(step) ? [step] : [];
		const members = step.members.filter(shows);
		if (members.length === 0) return [];
		return [
			{
				...step,
				members,
				journeyStep: members[0].journeyStep,
				mandatoryFields: members.flatMap(
					(member) => member.mandatoryFields ?? []
				)
			}
		];
	});
};
