import type { RegistrationEntry } from './registrationEntry';
import {
	OTHER_OPTION,
	isKeptAnswer,
	isQuestionAnswered,
	type JourneyStep,
	type QuestionAnswer,
	type StepAnswers
} from '../../journey/journeyModel';
import { answersOfShown } from './stepConditions';

/** The add-on "Sprache": no wish, every centre. */
export const ANY_LANGUAGE = 'any';

/** The registration draft fields a check-in fills. */
export interface CheckInDraft {
	mainTopicId?: number;
	topicIds?: number[];
	processAnswers?: Record<string, StepAnswers>;
	age?: string;
	gender?: string;
	state?: string;
	counsellingLanguage?: string;
	zipcode?: string;
	/** The postcode is the person's own, typed in the postcode step; never a centre's. */
	postcodeTyped?: boolean;
	/** The topic screen ticked the topics: they travel whatever the add-on "Weitere Themen". */
	multipleTopics?: boolean;
}

/** One step's answers as they travel: per question, or the chosen language. */
export type SentStepAnswers =
	| { questions: Record<string, QuestionAnswer> }
	| { language: string };

export interface CheckInRequestFields {
	processJourneyId: string;
	processAnswers: Record<string, SentStepAnswers>;
	topicIds: number[];
	age?: string;
	ageInYears?: boolean;
	userGender?: string;
	state?: string;
	postcode?: string;
}

const addonOf = (steps: readonly JourneyStep[], addon: string) =>
	steps.find((step) => step.kind === 'addon' && step.addon === addon);

const coreOf = (steps: readonly JourneyStep[], core: string) =>
	steps.find((step) => step.kind === 'core' && step.core === core);

const kept = (steps: readonly JourneyStep[], step?: JourneyStep) =>
	Boolean(step && steps.includes(step) && isKeptAnswer(step));

/** The main topic first, then the ticked ones, each once. */
export const topicIdsOf = (mainTopicId?: number, ticked: number[] = []) => [
	...new Set(
		[mainTopicId, ...ticked].filter((id): id is number =>
			Number.isFinite(id)
		)
	)
];

const keptQuestionAnswers = (step: JourneyStep, answers?: StepAnswers) => {
	const questions = Object.fromEntries(
		(step.questions ?? [])
			.filter(
				(question) =>
					question.type !== 'hint' &&
					isKeptAnswer(question) &&
					isQuestionAnswered(
						question,
						answers?.questions[question.id]
					)
			)
			.map((question) => {
				const answer = answers.questions[question.id];
				const sent: QuestionAnswer = {};
				if (question.type !== 'text')
					sent.choices = answer.choices ?? [];
				const text = answer.text?.trim();
				if (text) sent.text = text;
				return [question.id, sent];
			})
	);
	return Object.keys(questions).length > 0 ? { questions } : undefined;
};

/**
 * What the registration sends of a check-in (ADR-040 decision 5): only answers of shown steps and
 * shown questions whose use is the counsellor or the statistics. Answers used only for
 * conditions and matching stay in the browser.
 */
export const checkInRequestFields = (
	journeyId: string,
	shown: readonly JourneyStep[],
	draft: CheckInDraft
): CheckInRequestFields => {
	const processAnswers: Record<string, SentStepAnswers> = {};
	const shownAnswers = answersOfShown(shown, draft);
	shown.forEach((step) => {
		if (step.kind !== 'question') return;
		const answers = keptQuestionAnswers(step, shownAnswers[step.id]);
		if (answers) processAnswers[step.id] = answers;
	});
	const language = addonOf(shown, 'language');
	if (
		language &&
		kept(shown, language) &&
		draft.counsellingLanguage !== undefined
	) {
		processAnswers[language.id] = { language: draft.counsellingLanguage };
	}
	const age = addonOf(shown, 'age');
	const gender = addonOf(shown, 'gender');
	const state = addonOf(shown, 'state');
	const topics = addonOf(shown, 'topics');
	const postcode = coreOf(shown, 'postcode');
	const fields: CheckInRequestFields = {
		processJourneyId: journeyId,
		processAnswers,
		topicIds: topicIdsOf(
			draft.mainTopicId,
			draft.multipleTopics || kept(shown, topics) ? draft.topicIds : []
		)
	};
	if (kept(shown, age) && draft.age) {
		fields.age = draft.age;
		fields.ageInYears = true;
	}
	if (kept(shown, gender) && draft.gender) fields.userGender = draft.gender;
	if (kept(shown, state) && draft.state) fields.state = draft.state;
	if (kept(shown, postcode) && draft.postcodeTyped && draft.zipcode) {
		fields.postcode = draft.zipcode;
	}
	return fields;
};

export interface AgencyMatchRequest {
	topicId?: number;
	postcode?: string;
	answers: Record<string, string[]>;
	/** The version of each answered question: a rule written for another one does not hold. */
	questionVersions: Record<string, number>;
	topicIds: number[];
}

/**
 * What "Beratungsstelle wählen" asks the server (ADR-040 decision 10): the topic, and every
 * choice of a shown question and the postcode given in the shown steps before it, whatever
 * their use. Free text never.
 */
export const agencyMatchRequest = (
	shownBefore: readonly JourneyStep[],
	draft: CheckInDraft
): AgencyMatchRequest => {
	const answers: Record<string, string[]> = {};
	const questionVersions: Record<string, number> = {};
	const shownAnswers = answersOfShown(shownBefore, draft);
	shownBefore.forEach((step) => {
		if (step.kind !== 'question') return;
		(step.questions ?? []).forEach((question) => {
			if (question.type !== 'single' && question.type !== 'multi') return;
			const choices = (
				shownAnswers[step.id]?.questions[question.id]?.choices ?? []
			).filter((id) => id !== OTHER_OPTION);
			if (choices.length === 0) return;
			answers[question.id] = choices;
			questionVersions[question.id] = question.version ?? 1;
		});
	});
	const asksPostcode =
		Boolean(coreOf(shownBefore, 'postcode')) && draft.postcodeTyped;
	const topics = addonOf(shownBefore, 'topics');
	const request: AgencyMatchRequest = {
		topicId: draft.mainTopicId,
		answers,
		questionVersions,
		topicIds: topicIdsOf(
			draft.mainTopicId,
			draft.multipleTopics || topics ? draft.topicIds : []
		)
	};
	if (asksPostcode && draft.zipcode) request.postcode = draft.zipcode;
	return request;
};

/** The language the person chose before the centre, if any: it narrows the centres. */
export const chosenLanguage = (
	shownBefore: readonly JourneyStep[],
	draft: CheckInDraft
) => (addonOf(shownBefore, 'language') ? draft.counsellingLanguage : undefined);

/**
 * The fields a check-in puts into the registration request, over what the draft would send:
 * the session fields from add-ons the journey asks, and no `zipcode` of its own. A field set to
 * `undefined` is left out of the request.
 */
export interface CheckInPayload extends CheckInRequestFields {
	zipcode: undefined;
	/** Every choice of the shown steps, whatever its use: only for the server's centre check. */
	matchAnswers: Record<string, string[]>;
	entry: RegistrationEntry;
}

export const checkInPayload = (
	journey: { id: string; phases: { departure?: JourneyStep[] } },
	shown: readonly JourneyStep[],
	draft: CheckInDraft,
	entry: RegistrationEntry
): CheckInPayload => {
	const fields = checkInRequestFields(journey.id, shown, draft);
	const asks = (addon: string) =>
		(journey.phases.departure ?? []).some(
			(step) => step.kind === 'addon' && step.addon === addon
		);
	const payload: CheckInPayload = {
		processJourneyId: fields.processJourneyId,
		processAnswers: fields.processAnswers,
		topicIds: fields.topicIds,
		userGender: fields.userGender,
		postcode: fields.postcode,
		zipcode: undefined,
		matchAnswers: agencyMatchRequest(shown, draft).answers,
		entry
	};
	if (asks('age')) {
		payload.age = fields.age;
		payload.ageInYears = fields.ageInYears;
	}
	if (asks('state')) payload.state = fields.state;
	return payload;
};
