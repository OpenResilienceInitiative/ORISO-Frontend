import { useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgencyDataInterface } from '../../globalState/interfaces';
import {
	NOTIFICATION_TYPE_WARNING,
	NotificationDefaultType,
	NotificationsContext
} from '../../globalState/provider/NotificationsProvider';

const NOTICE_ID = 'centreLegalTextsBlocked';

/**
 * Tells a counsellor which of their centres receive no new advice seekers
 * because the centre's own legal texts are not published
 * (ORISO-Frontend#3068). A centre with only some topics blocked counts too.
 */
export const useCentreLegalBlockNotice = (
	isConsultant: boolean,
	agencies?: AgencyDataInterface[] | null
): void => {
	const { t: translate } = useTranslation();
	// Null outside the provider (Storybook shells render NavigationBar bare).
	const setNotifications = useContext(NotificationsContext)?.setNotifications;
	const namesOf = (partly: boolean) =>
		(isConsultant ? (agencies ?? []) : [])
			.filter((agency) =>
				partly
					? !agency.legalTextsMissing &&
						agency.legallyBlockedTopicIds?.length > 0
					: agency.legalTextsMissing === true
			)
			.map(({ name }) => name)
			.join(', ');
	const blocked = namesOf(false);
	const partlyBlocked = namesOf(true);

	useEffect(() => {
		const isNotice = (item: NotificationDefaultType) =>
			item.id === NOTICE_ID;
		if (!blocked && !partlyBlocked) {
			setNotifications?.((list: NotificationDefaultType[]) =>
				list.some(isNotice)
					? list.filter((item) => !isNotice(item))
					: list
			);
			return;
		}
		const notice: NotificationDefaultType = {
			id: NOTICE_ID,
			notificationType: NOTIFICATION_TYPE_WARNING,
			closeable: true,
			title: translate('counselling.legalTexts.counsellor.title'),
			text: [
				blocked &&
					translate('counselling.legalTexts.counsellor.text', {
						centres: blocked
					}),
				partlyBlocked &&
					translate('counselling.legalTexts.counsellor.partlyText', {
						centres: partlyBlocked
					})
			]
				.filter(Boolean)
				.join(' ')
		};
		setNotifications?.((list: NotificationDefaultType[]) =>
			list.some(isNotice)
				? list.map((item) => (isNotice(item) ? notice : item))
				: [...list, notice]
		);
	}, [blocked, partlyBlocked, translate, setNotifications]);
};
