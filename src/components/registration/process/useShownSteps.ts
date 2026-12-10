import { useMemo, useRef } from 'react';
import type { RegistrationStep } from '../registrationSteps';
import { shownSteps, type CheckInData } from './stepConditions';
import { withMainTopicAsked } from './checkInSteps';

/**
 * The steps whose condition holds for `data`. The list keeps its identity while the same steps
 * stay shown: the registration re-renders on every key stroke, and a new list each time would
 * rerun everything that depends on it.
 */
export const useShownSteps = (
	steps: RegistrationStep[] | undefined,
	data: CheckInData
): RegistrationStep[] => {
	const previous = useRef<RegistrationStep[]>([]);
	const shown = withMainTopicAsked(
		shownSteps(steps ?? [], data),
		data.topicIds
	);
	const key = shown
		.map(({ name, members }) =>
			members ? `${name}(${members.map((m) => m.name).join(',')})` : name
		)
		.join('|');
	return useMemo(() => {
		const same =
			previous.current.length === shown.length &&
			previous.current.every((step, index) => step === shown[index]);
		if (!same) previous.current = shown;
		return previous.current;
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names the shown steps; `steps` brings new components
	}, [key, steps]);
};

/** Where an address of a step no longer shown leads: the next step that is. */
export const nextShownStepName = (
	allSteps: readonly { name: string }[] | undefined,
	shown: readonly { name: string }[],
	name: string | undefined
) => {
	const order = (allSteps ?? []).map((step) => step.name);
	const at = name ? order.indexOf(name) : -1;
	if (at < 0) return undefined;
	const shownNames = new Set(shown.map((step) => step.name));
	return order.slice(at + 1).find((candidate) => shownNames.has(candidate));
};

/**
 * Where a step the list no longer has leads, once a journey replaced the platform's steps (the
 * topic loads it): on after the last step the person saw that is still there.
 */
export const successorOfVisited = (
	shown: readonly { name: string }[],
	visited: readonly string[]
) => {
	const names = shown.map((step) => step.name);
	const last = [...visited].reverse().find((name) => names.includes(name));
	return last === undefined ? undefined : names[names.indexOf(last) + 1];
};
