import type {
	ConditionRule,
	JourneyQuestion,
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

/**
 * The questions of a step whose condition holds, read in order: a question sees the earlier steps
 * and the shown questions before it in its own step, so the answer of a hidden question counts for
 * nothing.
 */
export const shownQuestions = (
	step: JourneyStep,
	own: StepAnswers | undefined,
	data: ConditionData = {}
): JourneyQuestion[] => {
	const seen: StepAnswers = { questions: {}, ratings: {} };
	const answers = { ...data.answers, [step.id]: seen };
	return (step.questions ?? []).filter((question) => {
		if (!conditionHolds(question.when, { ...data, answers })) return false;
		const answer = own?.questions[question.id];
		if (answer) seen.questions[question.id] = answer;
		return true;
	});
};

/** A step's answers without those of its hidden questions. */
export const shownAnswers = (
	step: JourneyStep,
	own: StepAnswers,
	data: ConditionData = {}
): StepAnswers => ({
	questions: Object.fromEntries(
		shownQuestions(step, own, data)
			.filter((question) => own.questions[question.id])
			.map((question) => [question.id, own.questions[question.id]])
	),
	ratings: own.ratings
});

/** The step as it is asked: only the questions whose condition holds. */
export const withShownQuestions = (
	step: JourneyStep,
	own: StepAnswers | undefined,
	data: ConditionData = {}
): JourneyStep =>
	(step.questions ?? []).some((question) => question.when)
		? { ...step, questions: shownQuestions(step, own, data) }
		: step;

/** The registration's draft as far as a condition can read it. */
export interface CheckInData {
	mainTopicId?: number;
	/** Ticked by the add-on "Weitere Themen", or on the topic screen when it ticks several. */
	topicIds?: number[];
	processAnswers?: Record<string, StepAnswers>;
	/** The topic screen ticked the topics, before every other step. */
	multipleTopics?: boolean;
}

const isAnswerStep = (step: JourneyStep) =>
	step.kind === 'question' || step.kind === 'rating';

/** Reads the check-in in order: what the steps passed so far hold for a condition. */
const checkInReader = (data: CheckInData) => {
	const answers: Record<string, StepAnswers> = {};
	let ticked: number[] = data.multipleTopics ? (data.topicIds ?? []) : [];
	const now = (): ConditionData => ({
		mainTopicId: data.mainTopicId,
		topicIds: ticked,
		answers: { ...answers }
	});
	return {
		now,
		answers,
		shows: (step: JourneyStep) => conditionHolds(step.when, now()),
		pass: (step: JourneyStep) => {
			const own = data.processAnswers?.[step.id];
			if (isAnswerStep(step) && own) {
				answers[step.id] = shownAnswers(step, own, now());
			}
			if (step.kind === 'addon' && step.addon === 'topics') {
				ticked = data.topicIds ?? [];
			}
		}
	};
};

/** The answers of shown steps, each without the answers of its hidden questions. */
export const answersOfShown = (
	shown: readonly JourneyStep[],
	data: CheckInData
): Record<string, StepAnswers> => {
	const reader = checkInReader(data);
	shown.forEach(reader.pass);
	return reader.answers;
};

/** What a condition of the step `stepId` (or of its questions) can read: the shown steps before it. */
export const conditionDataBefore = (
	steps: readonly JourneyStep[],
	data: CheckInData,
	stepId: string
): ConditionData => {
	const reader = checkInReader(data);
	for (const step of steps) {
		if (step.id === stepId) break;
		if (reader.shows(step)) reader.pass(step);
	}
	return reader.now();
};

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
	const reader = checkInReader(data);
	const shows = ({ journeyStep }: S) => {
		if (!journeyStep) return true;
		if (!reader.shows(journeyStep)) return false;
		reader.pass(journeyStep);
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
