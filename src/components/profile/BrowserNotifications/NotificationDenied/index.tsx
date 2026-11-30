import React from 'react';
import { useTranslation } from 'react-i18next';
import Button from '@mui/material/Button';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import styles from './styles.module.scss';

export interface NotificationDeniedProps {
	/**
	 * #2558: read the browser permission again after the person changed it
	 * in the browser. Without it the notice offers only the steps.
	 */
	onRecheck?: () => void;
}

/**
 * The browser blocks notifications for this site. Only the browser can lift
 * that, so the notice says where (#2558, Frank: "mehr Hinweis"): the steps in
 * the address bar, then a check without reloading the page.
 */
export const NotificationDenied = ({ onRecheck }: NotificationDeniedProps) => {
	const { t } = useTranslation();

	return (
		<div
			className={styles.container}
			data-testid="browser-notifications-denied"
		>
			<p className={styles.title}>
				{t('profile.browserNotifications.denied.title')}
			</p>
			<p className={styles.text}>
				{t('profile.browserNotifications.denied.intro')}
			</p>
			<ol className={styles.steps}>
				<li>{t('profile.browserNotifications.denied.step1')}</li>
				<li>{t('profile.browserNotifications.denied.step2')}</li>
				<li>{t('profile.browserNotifications.denied.step3')}</li>
			</ol>
			{onRecheck && (
				<Button
					variant="text"
					startIcon={<RefreshOutlinedIcon />}
					onClick={onRecheck}
					className={styles.recheck}
					sx={{ textTransform: 'none', fontWeight: 600 }}
				>
					{t('profile.browserNotifications.denied.recheck')}
				</Button>
			)}
		</div>
	);
};
