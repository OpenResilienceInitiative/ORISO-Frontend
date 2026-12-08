import type { Journey, JourneyStep } from '../../journey/journeyModel';
import type { RegistrationData } from '../../../globalState';
import type { RegistrationStep } from '../registrationSteps';
import {
	checkInPlan,
	MAIN_TOPIC_STEP,
	TOPIC_STEP,
	type CheckInBlock,
	type CheckInEntry
} from './checkInPlan';
import {
	MainTopicSelection,
	MultipleTopicSelection
} from '../topicSelection/TopicSelection';
import { CheckInScreen } from './CheckInScreen';
import {
	AgeYearsInput,
	GenderInput,
	JourneyPanelStep,
	JourneyQuestionStep,
	LanguageInput,
	PostcodeStep,
	StateAddonInput,
	TopicChoice,
	TopicsInput
} from './CheckInBlocks';
import { MatchedAgencySelection } from './MatchedAgencySelection';

const BLOCKS: Record<
	Exclude<CheckInBlock, 'platform' | 'screen'>,
	Pick<RegistrationStep, 'component' | 'mandatoryFields'>
> = {
	topicChoice: { component: TopicChoice, mandatoryFields: ['mainTopic'] },
	postcode: { component: PostcodeStep, mandatoryFields: ['zipcode'] },
	agency: { component: MatchedAgencySelection, mandatoryFields: ['agency'] },
	ageYears: { component: AgeYearsInput, mandatoryFields: ['age'] },
	state: { component: StateAddonInput, mandatoryFields: ['state'] },
	gender: { component: GenderInput },
	topics: { component: TopicsInput },
	language: { component: LanguageInput },
	question: { component: JourneyQuestionStep },
	panel: { component: JourneyPanelStep }
};

/** Whether a journey runs the registration (ORISO-Frontend#2333); otherwise today's form. */
export const hasCheckIn = (journey?: Journey | null): journey is Journey =>
	Boolean(journey?.phases.departure?.length);

/** Whether the check-in asks an add-on itself; then its value is the person's, not a centre's. */
export const asksAddon = (
	journey: Journey | null | undefined,
	addon: NonNullable<JourneyStep['addon']>
) =>
	Boolean(
		journey?.phases.departure?.some(
			(step) => step.kind === 'addon' && step.addon === addon
		)
	);

/** Age and state that belong to a centre (the consulting type's), cleared with it. */
export const centreBoundDemographics = (
	journey: Journey | null | undefined
) => {
	const cleared: Partial<Pick<RegistrationData, 'age' | 'state'>> = {};
	if (!asksAddon(journey, 'age')) cleared.age = undefined;
	if (!asksAddon(journey, 'state')) cleared.state = undefined;
	return cleared;
};

const stepsOf = (
	entry: CheckInEntry,
	platformSteps: RegistrationStep[]
): RegistrationStep[] => {
	if (entry.block === 'platform') {
		const platform = platformSteps.find((step) => step.name === entry.name);
		return platform
			? [{ ...platform, journeyStep: entry.journeyStep }]
			: [];
	}
	if (entry.block === 'screen') {
		const members = (entry.members ?? []).flatMap((member) =>
			stepsOf(member, platformSteps)
		);
		return [
			{
				component: CheckInScreen,
				name: entry.name,
				members,
				journeyStep: members[0]?.journeyStep,
				mandatoryFields: members.flatMap(
					(member) => member.mandatoryFields ?? []
				)
			}
		];
	}
	return [
		{
			...BLOCKS[entry.block],
			name: entry.name,
			journeyStep: entry.journeyStep
		}
	];
};

/** The registration's steps for the check-in of a journey (ADR-040). */
export const checkInSteps = (
	journey: Journey,
	platformSteps: RegistrationStep[],
	options: { multipleTopics?: boolean } = {}
): RegistrationStep[] =>
	checkInPlan(
		journey.phases.departure ?? [],
		platformSteps.map((step) => step.name),
		options
	).flatMap((entry) => stepsOf(entry, platformSteps));

/**
 * The topic step as two screens: every topic that applies, ticked, then the main topic out of
 * the ticked ones.
 */
export const withMultipleTopicSteps = (
	steps: RegistrationStep[]
): RegistrationStep[] =>
	steps.flatMap((step) =>
		step.name === TOPIC_STEP
			? [
					{
						...step,
						component: MultipleTopicSelection,
						mandatoryFields: []
					},
					{
						component: MainTopicSelection,
						name: MAIN_TOPIC_STEP,
						mandatoryFields: ['mainTopic']
					}
				]
			: [step]
	);

/**
 * The main topic is asked only when several topics are ticked; with one, that one is the main
 * topic, and the topic step itself must hold it.
 */
export const withMainTopicAsked = <
	S extends { name: string; mandatoryFields?: string[] }
>(
	steps: S[],
	topicIds: readonly number[] | undefined
): S[] => {
	if ((topicIds?.length ?? 0) > 1) return steps;
	if (!steps.some((step) => step.name === MAIN_TOPIC_STEP)) return steps;
	return steps.flatMap((step) => {
		if (step.name === MAIN_TOPIC_STEP) return [];
		if (step.name === TOPIC_STEP)
			return [{ ...step, mandatoryFields: ['mainTopic'] }];
		return [step];
	});
};
