import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	browserNotificationsSettings,
	saveBrowserNotificationsSettings
} from '../../../utils/notificationHelpers';
import { Headline } from '../../headline/Headline';
import { Switch } from '../../Switch';
import { Text } from '../../text/Text';
import { NotificationDenied } from './NotificationDenied';
import styles from './styles.module.scss';
import useIsFirstVisit from '../../../utils/useIsFirstVisit';
import {
	AUTHORITIES,
	hasUserAuthority,
	UserDataContext
} from '../../../globalState';
import { effectiveBrowserNotificationsEnabled } from '../../../utils/notificationSettings/browserMasterSwitch';

export interface BrowserNotificationProps {
	/**
	 * #2558: shown as the "In diesem Browser" part of the counsellor's
	 * notifications card: that card carries the heading and tour anchor.
	 */
	embedded?: boolean;
}

export const BrowserNotification = ({
	embedded = false
}: BrowserNotificationProps = {}) => {
	const isFirstVisit = useIsFirstVisit();
	const [localBrowserSettings, setNotificationsSettings] = useState(
		browserNotificationsSettings()
	);
	const isEnabled = effectiveBrowserNotificationsEnabled(
		localBrowserSettings.enabled
	);
	const { t } = useTranslation();
	// Enquiry rows and "your counselees" copy only apply to counsellors.
	const { userData } = useContext(UserDataContext);
	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	const [checked, setChecked] = useState(isEnabled);
	/* #2558: read again after the person allowed it in the browser. */
	const [permission, setPermission] = useState(Notification.permission);

	useEffect(() => {
		setTimeout(() => {
			saveBrowserNotificationsSettings({ visited: true });
		}, 5000);
	}, []);

	const onChange = useCallback((value) => {
		if (Notification.permission === 'granted') {
			saveBrowserNotificationsSettings({ enabled: value });
			setNotificationsSettings(browserNotificationsSettings());
			setChecked(value);
		} else if (Notification.permission !== 'denied') {
			Notification.requestPermission().then((permission) => {
				saveBrowserNotificationsSettings({ enabled: true });
				setPermission(permission);
				setChecked(permission === 'granted');
			});
		}
	}, []);

	const onChangeSetting = useCallback((key, value) => {
		setNotificationsSettings((prev) => ({ ...prev, [key]: value }));
		saveBrowserNotificationsSettings({ [key]: value });
	}, []);

	return (
		<div
			className="notifications__content"
			data-tour-target={embedded ? undefined : 'settings-notifications'}
		>
			{!embedded && (
				<div className="profile__content__title">
					<div className={styles.badgeTitleContainer}>
						<Headline
							text={t('profile.browserNotifications.title')}
							semanticLevel="5"
						/>
						{isFirstVisit &&
							!browserNotificationsSettings().visited && (
								<span className={styles.badge} />
							)}
					</div>
					<Text
						text={t('profile.browserNotifications.description')}
						type="standard"
						className="tertiary"
					/>
				</div>
			)}

			{permission === 'denied' ? (
				<NotificationDenied
					onRecheck={() => {
						/* #2558: once the browser allows it again, the switch
						   shows what will actually be delivered. */
						const nextSettings = browserNotificationsSettings();
						setPermission(Notification.permission);
						setNotificationsSettings(nextSettings);
						setChecked(
							effectiveBrowserNotificationsEnabled(
								nextSettings.enabled
							)
						);
					}}
				/>
			) : (
				<Switch
					titleKey="profile.browserNotifications.toggle"
					checked={!!checked}
					onChange={onChange}
				/>
			)}

			{checked && (
				<>
					<hr />
					{isConsultant && (
						<Switch
							titleKey="profile.browserNotifications.initialEnquiry.title"
							checked={
								localBrowserSettings.initialEnquiry !== false
							}
							onChange={(checked) =>
								onChangeSetting('initialEnquiry', checked)
							}
						/>
					)}
					<Switch
						titleKey="profile.browserNotifications.newMessage.title"
						descriptionKey={
							isConsultant
								? 'profile.browserNotifications.newMessage.description'
								: undefined
						}
						checked={localBrowserSettings.newMessage !== false}
						onChange={(checked) =>
							onChangeSetting('newMessage', checked)
						}
					/>
				</>
			)}
		</div>
	);
};
