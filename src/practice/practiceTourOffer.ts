import { isTourAvailable } from '../components/productTour/tourEngine';
import type { TourDefinition } from '../components/productTour/types';
import { isPracticeTourAvailable } from './practiceTours';
import { PRACTICE_SUPERVISION_TOUR_ID } from './practiceTourIds';

/**
 * The practice supervision case is a one-on-one chat. Its actions are not
 * available when the tenant disables supervision in one-on-one chats.
 */
const ONE_ON_ONE_SUPERVISION = {
	flag: 'featureSupervisionOneOnOneChatsEnabled'
};

/**
 * Whether this tenant is offered the practice flow at all. Unset tenant flags
 * count as on (`!== false`, the app-wide convention); `flags` is the tenant's
 * settings, read reactively by the caller. A flow that is not offered is
 * hidden, not greyed out: the counsellor could do nothing about it.
 */
export const isPracticeTourOffered = (
	tour: Pick<TourDefinition, 'id' | 'when'>,
	flags?: Record<string, unknown>
): boolean =>
	isPracticeTourAvailable(tour, flags) &&
	(tour.id !== PRACTICE_SUPERVISION_TOUR_ID ||
		isTourAvailable({ when: ONE_ON_ONE_SUPERVISION }, { flags }));
