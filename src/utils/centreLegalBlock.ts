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
		'legalTextsMissing' | 'legallyBlockedTopicIds' | 'topicIds'
	> | null,
	/** Not known yet: blocked when none of the centre's topics is released. */
	topicId?: number | null
): boolean => {
	if (!agency) return false;
	if (agency.legalTextsMissing === true) return true;
	const blocked = agency.legallyBlockedTopicIds ?? [];
	if (topicId != null) return blocked.includes(topicId);
	return (
		agency.topicIds?.length > 0 &&
		agency.topicIds.every((id) => blocked.includes(id))
	);
};

/** The centre as a registration may offer it: with its released topics only. */
export const withReleasedTopics = (
	agency: AgencyDataInterface
): AgencyDataInterface =>
	agency.legallyBlockedTopicIds?.length > 0
		? {
				...agency,
				topicIds: agency.topicIds?.filter(
					(id) => !agency.legallyBlockedTopicIds.includes(id)
				)
			}
		: agency;
