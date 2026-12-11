import { AUTHORITIES, hasUserAuthority } from '../../globalState';
import type { UserDataInterface } from '../../globalState/interfaces';

/**
 * Whether a person on the user side has the Activity Timeline. Frank (11 Dec,
 * #2934): advice seekers have none, neither registered (ASKER_DEFAULT) nor
 * as anonymous live-chat guests (ANONYMOUS_DEFAULT). One rule for the rail
 * item and the route, so a typed URL cannot open what the menu hides.
 */
export const hasActivityTimeline = (
	userData?: UserDataInterface | null
): boolean =>
	!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
	!hasUserAuthority(AUTHORITIES.ANONYMOUS_DEFAULT, userData);
