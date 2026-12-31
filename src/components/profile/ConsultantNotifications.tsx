import * as React from 'react';
import { useContext } from 'react';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { Switch } from '../Switch';
import { UserDataContext } from '../../globalState';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../hooks/useAppConfig';

export interface ConsultantNotificationsProps {
	/** #2558: the "Per E-Mail" part of the notifications card, no own heading. */
	embedded?: boolean;
}

export const ConsultantNotifications = ({
	embedded = false
}: ConsultantNotificationsProps = {}) => {
	const settings = useAppConfig();
	const { t: translate } = useTranslation();

	const { userData, reloadUserData } = useContext(UserDataContext);

	const toggleSwitch = (types) => {
		const emailToggles = [...(userData?.emailToggles ?? [])].map(
			(toggle) => ({
				...toggle,
				state: types.includes(toggle.name)
					? !toggle.state
					: toggle.state
			})
		);

		apiPatchUserData({
			emailToggles
		})
			.then(reloadUserData)
			.catch((error) => {
				// Not reported: the failure is ignored here.
			});
	};

	return (
		<div className="notifications__content">
			{!embedded && (
				<div className="profile__content__title">
					<Headline
						text={translate('profile.notifications.title')}
						semanticLevel="5"
					/>
					<Text
						text={translate('profile.notifications.subtitle')}
						type="standard"
						className="tertiary"
					/>
				</div>
			)}
			{settings.emails.notifications.map((notification, index) => (
				<div className="flex" key={index}>
					<Switch
						className="mr--1"
						onChange={() => toggleSwitch(notification.types)}
						checked={
							userData.emailToggles.find(
								(toggle) =>
									toggle.name === notification.types[0]
							)?.state ?? false
						}
						aria-label={translate(notification.label)}
					/>
					<Text
						text={translate(notification.label)}
						type="standard"
					/>
				</div>
			))}
		</div>
	);
};
