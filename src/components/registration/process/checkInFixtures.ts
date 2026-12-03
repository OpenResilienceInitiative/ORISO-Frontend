import type {
	JourneyQuestion,
	JourneyStep,
	StepCondition
} from '../../journey/journeyModel';

export const question = (
	id: string,
	overrides: Partial<JourneyQuestion> = {}
): JourneyQuestion => ({
	id,
	type: 'single',
	required: true,
	label: { de: id },
	options: [
		{ id: `${id}-a`, label: { de: 'A' } },
		{ id: `${id}-b`, label: { de: 'B' } }
	],
	version: 1,
	...overrides
});

export const questionStep = (
	id: string,
	questions: JourneyQuestion[],
	when?: StepCondition
): JourneyStep => ({
	id,
	kind: 'question',
	title: { de: id },
	description: {},
	questions,
	when
});

export const core = (
	id: string,
	coreId: NonNullable<JourneyStep['core']>,
	overrides: Partial<JourneyStep> = {}
): JourneyStep => ({
	id,
	kind: 'core',
	core: coreId,
	title: {},
	description: {},
	...overrides
});

export const addon = (
	id: string,
	addonId: NonNullable<JourneyStep['addon']>,
	overrides: Partial<JourneyStep> = {}
): JourneyStep => ({
	id,
	kind: 'addon',
	addon: addonId,
	title: { de: id },
	description: {},
	...overrides
});
