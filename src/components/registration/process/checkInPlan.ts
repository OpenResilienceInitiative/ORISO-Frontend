import {
	isKeptAnswer,
	type Journey,
	type JourneyStep
} from '../../journey/journeyModel';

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
	| 'panel'
	| 'screen';

export interface CheckInEntry {
	name: string;
	block: CheckInBlock;
	journeyStep?: JourneyStep;
	/** A `screen` only: the steps shown together on it, in order. */
	members?: CheckInEntry[];
}

export const TOPIC_STEP = 'topic-selection';
/** The main topic out of the ticked ones, when the registration ticks several topics first. */
export const MAIN_TOPIC_STEP = 'main-topic';
export const POSTCODE_STEP = 'zipcode';
export const AGENCY_STEP = 'agency-selection';
export const ACCOUNT_STEP = 'account-data';

const ACCOUNT_CORES = new Set(['username', 'consent', 'email']);

/** The check-in's `email` core: the account page then asks for an e-mail address (ADR-040). */
export const journeyEmailStep = (journey?: Journey | null) =>
	journey?.phases.departure?.find(
		(step) => step.kind === 'core' && step.core === 'email'
	);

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

const LINKABLE_ADDONS = new Set([
	'age',
	'gender',
	'language',
	'state',
	'topics'
]);

/** Whether a step may share a screen with its neighbours (ADR-040). */
export const isLinkable = (step?: JourneyStep) =>
	step?.kind === 'question' ||
	(step?.kind === 'addon' && LINKABLE_ADDONS.has(step.addon ?? '')) ||
	(step?.kind === 'core' && step.core === 'postcode');

const joinsPrevious = (step: JourneyStep, previous?: JourneyStep) =>
	step.withPrevious === true && isLinkable(step) && isLinkable(previous);

/** One screen per run of linked entries; a run of one stays a plain entry. */
const joinRuns = (
	entries: { entry: CheckInEntry; run: number }[]
): CheckInEntry[] => {
	const screens: CheckInEntry[][] = [];
	entries.forEach(({ entry, run }, index) => {
		if (index > 0 && entries[index - 1].run === run) {
			screens[screens.length - 1].push(entry);
		} else {
			screens.push([entry]);
		}
	});
	return screens.map((members) =>
		members.length === 1
			? members[0]
			: { name: members[0].name, block: 'screen', members }
	);
};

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
 * one screen, and it comes last, since its button registers. Steps linked by `withPrevious` share
 * one screen, named after its first step. When the topic screen ticks several topics
 * (`multipleTopics`), the add-on "Weitere Themen" is not asked again.
 */
export const checkInPlan = (
	departure: readonly JourneyStep[],
	platformSteps: readonly string[],
	{ multipleTopics = false }: { multipleTopics?: boolean } = {}
): CheckInEntry[] => {
	const present = new Set(platformSteps);
	const entries: { entry: CheckInEntry; run: number }[] = [];
	const names = new Set<string>();
	let ticksTopics = false;
	let run = 0;
	departure.forEach((step, index) => {
		if (!joinsPrevious(step, departure[index - 1])) run += 1;
		if (step.kind === 'core' && ACCOUNT_CORES.has(step.core ?? '')) return;
		if (multipleTopics && step.kind === 'addon' && step.addon === 'topics')
			return;
		const entry = entryFor(step, present, ticksTopics);
		if (step.kind === 'addon' && step.addon === 'topics')
			ticksTopics = true;
		if (!entry || names.has(entry.name)) return;
		names.add(entry.name);
		entries.push({ entry, run });
	});
	const plan = joinRuns(entries);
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
