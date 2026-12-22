import type { AgencyDataInterface } from '../globalState/interfaces';
import type { NotificationDefaultType } from '../globalState/provider/NotificationsProvider';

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

/** The notice for advice seekers, on the surface the AVV refusal uses. */
export const getCentreLegalBlockNotification = (
	translate: (key: string) => string
): NotificationDefaultType => ({
	id: CENTRE_LEGAL_BLOCK_KEY,
	notificationType: 'error',
	title: translate(`${CENTRE_LEGAL_BLOCK_KEY}.title`),
	text: translate(`${CENTRE_LEGAL_BLOCK_KEY}.text`),
	closeable: true,
	announce: 'alert'
});
