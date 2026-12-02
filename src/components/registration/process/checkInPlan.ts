import { isKeptAnswer, type JourneyStep } from '../../journey/journeyModel';

/** The screen a check-in step becomes in the registration. */
export type CheckInBlock =
	| 'platform'
	| 'topicChoice'
	| 'postcode'
	| 'agency'
	| 'ageYears'
	| 'state'
	| 'gender'
	| 'topics'
	| 'language'
	| 'question'
	| 'panel';

export interface CheckInEntry {
	name: string;
	block: CheckInBlock;
	journeyStep?: JourneyStep;
}

export const TOPIC_STEP = 'topic-selection';
export const POSTCODE_STEP = 'zipcode';
export const AGENCY_STEP = 'agency-selection';
export const ACCOUNT_STEP = 'account-data';

const ACCOUNT_CORES = new Set(['username', 'consent', 'email']);

const ADDON_BLOCKS: Partial<
	Record<NonNullable<JourneyStep['addon']>, [CheckInBlock, string]>
> = {
	age: ['ageYears', 'age'],
	state: ['state', 'state'],
	gender: ['gender', 'gender'],
	topics: ['topics', 'topics'],
	language: ['language', 'language']
};

export const journeyStepName = (step: JourneyStep) => `journey-${step.id}`;

const entryFor = (
	step: JourneyStep,
	present: Set<string>,
	ticksTopicsBefore: boolean
): CheckInEntry | undefined => {
	const centreFixed = !present.has(AGENCY_STEP);
	if (step.kind === 'core') {
		switch (step.core) {
			case 'topic':
				if (!present.has(TOPIC_STEP)) return undefined;
				return ticksTopicsBefore
					? {
							name: TOPIC_STEP,
							block: 'topicChoice',
							journeyStep: step
						}
					: {
							name: TOPIC_STEP,
							block: 'platform',
							journeyStep: step
						};
			case 'postcode':
				// A preselected centre is not matched: a postcode asked only for matching goes.
				return centreFixed && !isKeptAnswer(step)
					? undefined
					: {
							name: POSTCODE_STEP,
							block: 'postcode',
							journeyStep: step
						};
			case 'agency':
				return centreFixed
					? undefined
					: { name: AGENCY_STEP, block: 'agency', journeyStep: step };
			default:
				return undefined;
		}
	}
	if (step.kind === 'addon') {
		const block = step.addon && ADDON_BLOCKS[step.addon];
		return block
			? { name: block[1], block: block[0], journeyStep: step }
			: undefined;
	}
	if (step.kind === 'question' || step.kind === 'rating') {
		return {
			name: journeyStepName(step),
			block: 'question',
			journeyStep: step
		};
	}
	if (step.kind === 'panel') {
		return {
			name: journeyStepName(step),
			block: 'panel',
			journeyStep: step
		};
	}
	return undefined;
};

/**
 * The registration's screens for the check-in of a journey (ADR-040), in the journey's order.
 * `platformSteps` names the steps the registration would show without a journey, after a link
 * took away what it preselects: a step it lacks is not asked. Username, consent and e-mail are
 * one screen, and it comes last, since its button registers.
 */
export const checkInPlan = (
	departure: readonly JourneyStep[],
	platformSteps: readonly string[]
): CheckInEntry[] => {
	const present = new Set(platformSteps);
	const plan: CheckInEntry[] = [];
	const names = new Set<string>();
	let ticksTopics = false;
	departure.forEach((step) => {
		if (step.kind === 'core' && ACCOUNT_CORES.has(step.core ?? '')) return;
		const entry = entryFor(step, present, ticksTopics);
		if (step.kind === 'addon' && step.addon === 'topics')
			ticksTopics = true;
		if (!entry || names.has(entry.name)) return;
		names.add(entry.name);
		plan.push(entry);
	});
	const add = (entry: CheckInEntry, first = false) => {
		if (names.has(entry.name)) return;
		names.add(entry.name);
		if (first) plan.unshift(entry);
		else plan.push(entry);
	};
	if (
		present.has(TOPIC_STEP) &&
		!departure.some((step) => step.core === 'topic')
	) {
		add({ name: TOPIC_STEP, block: 'platform' }, true);
	}
	if (present.has(AGENCY_STEP)) add({ name: AGENCY_STEP, block: 'agency' });
	['age', 'state'].forEach((name) => {
		if (present.has(name)) add({ name, block: 'platform' });
	});
	add({ name: ACCOUNT_STEP, block: 'platform' });
	return plan;
};
