import type { AgencyDataInterface } from '../globalState/interfaces';

export const CENTRE_LEGAL_BLOCK_KEY = 'counselling.legalTexts.blocked';

/**
 * ORISO-Frontend#3068: a centre takes new counselling only once it published
 * its own privacy policy, imprint and consent text. The server decides and
 * refuses; an answer without the flags (older server) blocks nothing here.
 */
export const isCentreLegallyBlocked = (
	agency?: Pick<
		AgencyDataInterface,
		'legalTextsMissing' | 'legallyBlockedTopicIds'
	> | null,
	topicId?: number | null
): boolean =>
	agency?.legalTextsMissing === true ||
	(topicId != null &&
		agency?.legallyBlockedTopicIds?.includes(topicId) === true);
