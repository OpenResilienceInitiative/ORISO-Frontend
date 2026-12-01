import * as React from 'react';
import { useCallback, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Headline } from '../../headline/Headline';
import { Text } from '../../text/Text';
import { Switch } from '../../Switch';
import { NotificationDenied } from '../BrowserNotifications/NotificationDenied';
import { useNotificationSettings } from '../../../hooks/useNotificationSettings';
import { DoNotDisturbControl } from './DoNotDisturbControl';
import { DisplayFilterProfileSection } from './DisplayFilterProfileSection';
import { NotificationConfigView } from './NotificationConfigDialog';
import { notificationRoleFor } from './notificationRole';
import { ToneControls } from './ToneControls';
import { familyLabelKey } from '../../notificationsCenter/eventDescriptors/registry';
import {
	NotificationArea,
	setKindField
} from '../../../utils/notificationSettings/notificationConfig';
import { previewNotificationSound } from '../../../utils/notificationSettings/soundPlayback';
import { useNotifStatusViaSidebar } from '../../../utils/notificationStatusToggle';
import {
	PERMISSION_GRANTED,
	hasPermissions,
	isSupported,
	requestNotificationPermissionSafe
} from '../../../utils/notificationHelpers';
import { UserDataContext } from '../../../globalState/context/UserDataContext';
import { useTenant } from '../../../globalState/provider/TenantProvider';
import { useAppConfig } from '../../../hooks/useAppConfig';
import { hasEmailSettingsPanel } from '../EmailNotifications/emailNotificationAccess';
import './notificationSettingsPanel.styles.scss';
import {
	effectiveBrowserNotificationsEnabled,
	recordBrowserNotificationsChoice
} from '../../../utils/notificationSettings/browserMasterSwitch';

/**
 * WP-06 Slice 6b — cross-device notification settings panel.
 *
 * UI over the Slice 6a transport (`useNotificationSettings`): everything here
 * syncs through Matrix account data to every device/browser of the user —
 * except "silence this device", which is deliberately device-scoped
 * (MSC3890 pattern). Structure modeled on Element Web's notification settings
 * (master toggle → per-device → privacy/sound → per-family), reimplemented
 * on ORISO primitives (Switch, Headline, Text).
 */
export const NotificationSettingsPanel = () => {
	const { t } = useTranslation();
	const { settings, deviceSilenced, updateSettings, setDeviceSilenced } =
		useNotificationSettings();
	const { userData } = useContext(UserDataContext);
	const notificationRole = notificationRoleFor(userData);
	/* UserService#1662: a temporary account gets no browser pop-ups and no
	   e-mail until it is kept (the server refuses both). */
	const temporary = Boolean(userData?.temporaryAccount);
	const appConfig = useAppConfig();
	const tenant = useTenant();

	// Browser permission handling mirrors the legacy panel: enabling asks for
	// permission first; a hard "denied" shows the recovery hint instead.
	const [activeArea, setActiveArea] = useState<NotificationArea>('requests');
	const [notifStatusViaSidebar, setNotifStatusViaSidebar] =
		useNotifStatusViaSidebar();
	const [permission, setPermission] = useState<NotificationPermission>(
		isSupported() ? Notification.permission : 'denied'
	);

	const onBrowserToggle = useCallback(
		(enabled: boolean) => {
			recordBrowserNotificationsChoice(enabled);
			if (!enabled) {
				updateSettings({ browserNotifications: { enabled: false } });
				return;
			}
			if (hasPermissions(PERMISSION_GRANTED)) {
				updateSettings({ browserNotifications: { enabled: true } });
				return;
			}
			// Safe wrapper: resolves in promise AND legacy-callback browsers
			// (old Safari) and never throws.
			requestNotificationPermissionSafe().then((result) => {
				setPermission(result);
				updateSettings({
					browserNotifications: {
						enabled: result === PERMISSION_GRANTED
					}
				});
			});
		},
		[updateSettings]
	);

	return (
		<div
			className="notifications__content"
			data-tour-target="settings-notifications"
		>
			<div className="profile__content__title">
				<Headline
					text={t('profile.notificationSettings.title')}
					semanticLevel="5"
				/>
				<Text
					text={t('profile.notificationSettings.description')}
					type="standard"
					className="tertiary"
				/>
			</div>
			<DoNotDisturbControl
				dndUntil={settings.dndUntil}
				onChange={(dndUntil) => updateSettings({ dndUntil })}
			/>

			<Switch
				tourTarget="settings-mute"
				titleKey="profile.notificationSettings.globalMute"
				checked={settings.globalMute}
				onChange={(checked) => updateSettings({ globalMute: checked })}
			/>
			<Switch
				titleKey="profile.notificationSettings.deviceSilence.title"
				descriptionKey="profile.notificationSettings.deviceSilence.description"
				checked={deviceSilenced}
				onChange={setDeviceSilenced}
			/>
			{/* Opt-in: global status button in the navigation rail (like the
			    Live Chat rail toggle) — flips the account-wide mute. */}
			<Switch
				titleKey="profile.notifications.config.statusButton.sidebarToggle"
				descriptionKey="profile.notifications.config.statusButton.sidebarToggleDescription"
				checked={notifStatusViaSidebar}
				onChange={setNotifStatusViaSidebar}
			/>

			<hr />

			{!temporary && (
				<>
					{permission === 'denied' ? (
						<NotificationDenied
							onRecheck={() =>
								isSupported() &&
								setPermission(Notification.permission)
							}
						/>
					) : (
						<Switch
							tourTarget="settings-browser"
							titleKey="profile.notificationSettings.browser.title"
							descriptionKey="profile.notificationSettings.browser.description"
							checked={effectiveBrowserNotificationsEnabled(
								settings.browserNotifications.enabled
							)}
							onChange={onBrowserToggle}
						/>
					)}
					<Switch
						titleKey="profile.notificationSettings.preview.title"
						descriptionKey="profile.notificationSettings.preview.description"
						checked={
							settings.browserNotifications.showMessagePreview
						}
						onChange={(checked) =>
							updateSettings({
								browserNotifications: {
									showMessagePreview: checked
								}
							})
						}
					/>
					<hr />
				</>
			)}

			{/* Harmonised model (2026-07-22): the config tabs live INLINE here
			    and replace the old flat per-family toggle list. Changes save
			    immediately, like every other switch on this page. The dialog
			    wrapper stays as the quick access from a conversation's menu. */}
			<NotificationConfigView
				config={settings.notificationConfig}
				activeArea={activeArea}
				onAreaChange={setActiveArea}
				onChange={(area, kind, field, value) =>
					updateSettings({
						notificationConfig: setKindField(
							settings.notificationConfig,
							area,
							kind,
							field,
							value as never
						)
					})
				}
				onPreview={previewNotificationSound}
				role={notificationRole}
				// #1979: no link to an e-mail panel the permissions hide.
				showEmailLink={
					!temporary &&
					hasEmailSettingsPanel(
						appConfig,
						tenant?.settings,
						notificationRole === 'consultant'
					)
				}
			/>

			<hr />

			{/* #1377 slice 6: per-list display-filter defaults + #593 per-event-type view. */}
			<DisplayFilterProfileSection />

			<hr />

			{/* System notifications stay a single global switch, outside the
			    tabs; it gates banner and tone, the tone is picked beside it. */}
			<Switch
				titleKey={familyLabelKey('system')}
				checked={settings.families.system}
				onChange={(checked) =>
					updateSettings({ families: { system: checked } })
				}
			/>
			<div
				className="notifConfig__row"
				data-cy="notif-system-tone"
				data-tour-target="settings-system-tone"
			>
				<span className="notifConfig__label" aria-hidden="true">
					{t('profile.notifications.config.systemTone')}
				</span>
				<ToneControls
					sound={settings.systemTone.sound}
					volume={settings.systemTone.volume}
					label={t('profile.notifications.config.systemTone')}
					disabled={!settings.families.system}
					cySuffix="system"
					onSoundChange={(sound) =>
						updateSettings({ systemTone: { sound } })
					}
					onVolumeChange={(volume) =>
						updateSettings({ systemTone: { volume } })
					}
					onPreview={previewNotificationSound}
				/>
			</div>
		</div>
	);
};
