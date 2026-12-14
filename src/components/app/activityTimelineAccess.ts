import { AUTHORITIES, hasUserAuthority } from '../../globalState';
import type { UserDataInterface } from '../../globalState/interfaces';

/**
 * Whether a person has the Activity Timeline. Frank (11 Dec, #2934): advice
 * seekers have none, neither registered (ASKER_DEFAULT) nor as anonymous
 * live-chat guests (ANONYMOUS_DEFAULT). The rule fails closed: only
 * counsellors have it, so an account with missing or unknown authorities
 * gets no timeline either. One rule for the rail item and the route, so a
 * typed URL cannot open what the menu hides.
 */
export const hasActivityTimeline = (
	userData?: UserDataInterface | null
): boolean => !!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData);
