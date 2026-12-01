import { isTourAvailable } from '../components/productTour/tourEngine';
import type {
	TourResolveContext,
	TourStep
} from '../components/productTour/types';

/**
 * The tenant flags the practice circle's call needs (the practice circle is
 * a video circle). The circle tour shows its call steps only when they hold,
 * and the start opens the practice call stage only then too: without them
 * the tour ends at Done with no stage and no camera or microphone asked for.
 */
export const CIRCLE_CALL_WHEN: TourStep['when'] = [
	{ flag: 'featureCallsEnabled' },
	{ flag: 'featureVideoCallsEnabled' },
	{ flag: 'featureVideoCallsGroupChatsEnabled' }
];

/** True when the practice circle may open its call stage for these flags. */
export const practiceCircleCallAllowed = (
	flags: TourResolveContext['flags']
): boolean => isTourAvailable({ when: CIRCLE_CALL_WHEN }, { flags });
