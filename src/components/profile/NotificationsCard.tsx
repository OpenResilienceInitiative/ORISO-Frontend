import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import Button from '@mui/material/Button';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { ConsultantNotifications } from './ConsultantNotifications';
import { BrowserNotification } from './BrowserNotifications';
import { isSupported as isBrowserNotificationSupported } from '../../utils/notificationHelpers';
import { DISPLAY_FILTER_OPEN_PARAM } from '../displayFilter/displayFilterDeepLink';
import './notificationsCard.styles.scss';

/** Where each list keeps its own sound, view and filter (the list's panel). */
export const LIST_SETTINGS_LINKS = [
	{
		labelKey: 'profile.notificationsCard.lists.enquiries',
		to: `/sessions/consultant/sessionPreview?${DISPLAY_FILTER_OPEN_PARAM}`
	},
	{
		labelKey: 'profile.notificationsCard.lists.sessions',
		to: `/sessions/consultant/sessionView?${DISPLAY_FILTER_OPEN_PARAM}`
	}
] as const;

/**
 * ORISO-Frontend#2558 (Frank): one notifications card for counsellors
 * instead of two. One heading, then clearly separated parts: e-mail, this
 * browser, and the way to the panels in Anfragen and Gespräche where sound,
 * view and filter per list are set.
 */
export const NotificationsCard = () => {
	const { t } = useTranslation();
	return (
		<div
			className="notificationsCard"
			data-tour-target="settings-notifications"
			data-testid="notifications-card"
		>
			<div className="profile__content__title">
				<Headline
					text={t('profile.notificationsCard.title')}
					semanticLevel="5"
				/>
				<Text
					text={t('profile.notificationsCard.description')}
					type="standard"
					className="tertiary"
				/>
			</div>

			<section
				className="notificationsCard__part"
				aria-labelledby="notifications-card-email"
			>
				<h3
					id="notifications-card-email"
					className="notificationsCard__partTitle"
				>
					{t('profile.notificationsCard.email.title')}
				</h3>
				<p className="notificationsCard__partText">
					{t('profile.notificationsCard.email.description')}
				</p>
				<ConsultantNotifications embedded />
			</section>

			{isBrowserNotificationSupported() && (
				<section
					className="notificationsCard__part"
					aria-labelledby="notifications-card-browser"
				>
					<h3
						id="notifications-card-browser"
						className="notificationsCard__partTitle"
					>
						{t('profile.notificationsCard.browser.title')}
					</h3>
					<p className="notificationsCard__partText">
						{t('profile.notificationsCard.browser.description')}
					</p>
					<BrowserNotification embedded />
				</section>
			)}

			<section
				className="notificationsCard__part"
				aria-labelledby="notifications-card-lists"
			>
				<h3
					id="notifications-card-lists"
					className="notificationsCard__partTitle"
				>
					{t('profile.notificationsCard.lists.title')}
				</h3>
				<p className="notificationsCard__partText">
					{t('profile.notificationsCard.lists.description')}
				</p>
				<div className="notificationsCard__links">
					{LIST_SETTINGS_LINKS.map((link) => (
						<Button
							key={link.to}
							component={RouterLink}
							to={link.to}
							variant="text"
							endIcon={<ChevronRightIcon />}
							className="notificationsCard__link"
						>
							{t(link.labelKey)}
						</Button>
					))}
				</div>
			</section>
		</div>
	);
};
