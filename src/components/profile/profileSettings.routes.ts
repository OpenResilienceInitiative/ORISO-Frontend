import { SecurityPrivacySettings } from './SecurityPrivacySettings';
import { PersonalDisplayProfile } from '../../features/personal-display/PersonalDisplayEntry';
import { DisplayViaSidebarSetting } from '../../features/personal-display/DisplayViaSidebarSetting';
import { MenuEffectsSettings } from '../../features/menu-effects/MenuEffectsSettings';
import { TimelineSettings } from '../timelineSettings/TimelineSettings';
import { hasUserAuthority, AUTHORITIES } from '../../globalState';
import { AppConfigInterface } from '../../globalState/interfaces';
import { TenantDataSettingsInterface } from '../../globalState/interfaces/TenantDataInterface';
import {
	COLUMN_LEFT,
	COLUMN_RIGHT,
	SingleComponentType,
	TabGroups
} from '../../utils/tabsHelper';
// import { MagicLinksLoginFeature } from './MagicLinksLoginFeature';
import { NotificationsCard } from './NotificationsCard';
import { EmailNotification } from './EmailNotifications';
import { NotificationSettingsPanel } from './NotificationSettings';
import { Locale } from './Locale';
import { KeyboardShortcutsSettings } from '../../features/keyboard-shortcuts/components/KeyboardShortcutsSettings';
import { ReactComponent as NotificationBellIcon } from '../../resources/img/icons/notification_bell.svg';
import { ReactComponent as LanguageIcon } from '../../resources/img/icons/language_outline.svg';
import KeyboardOutlinedIcon from '@mui/icons-material/KeyboardOutlined';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import AnimationOutlinedIcon from '@mui/icons-material/AnimationOutlined';
import { ReactComponent as CalendarIcon } from '../../resources/img/icons/calendar_outline.svg';
import { ReactComponent as VideoIcon } from '../../resources/img/icons/modality-video.svg';
import { CallDeviceSettings } from './CallDeviceSettings';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import { FavouriteDefaultsSettings } from './FavouriteDefaultsSettings';
import { BrowserNotification } from './BrowserNotifications';
import { isSupported as isBrowserNotificationSupported } from '../../utils/notificationHelpers';
import { usesNewNotifications } from '../../utils/newNotificationsToggle';
import { askerHasEmailSettings } from './EmailNotifications/emailNotificationAccess';

export const profileRoutesSettings = (
	selectableLocales: string[],
	settings: AppConfigInterface,
	/** Effective tenant permissions (#1979); absent = server defaults. */
	tenantSettings?: Partial<TenantDataSettingsInterface> | null,
	personalDisplayAvailable = false
): (TabGroups | SingleComponentType)[] => [
	{
		title: 'profile.routes.settings.security.title',
		url: '/sicherheit',
		elements: [
			{
				// #2558 (Frank): one tile in the masonry columns, so the
				// cards below fill the space beside it.
				component: SecurityPrivacySettings,
				tourTarget: 'profile-security',
				boxed: false,
				order: 1
			}
		]
	},
	{
		title: 'profile.routes.notifications.title',
		url: '/email',
		elements: [
			{
				// #1979: advice seekers only where the Admin permissions allow
				// e-mail; the counsellor panel is not governed by them.
				// UserService#1662: a temporary account has no e-mail until kept.
				condition: (userData) =>
					!userData?.temporaryAccount &&
					(hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
						? usesNewNotifications(settings)
						: askerHasEmailSettings(settings, tenantSettings)),
				component: EmailNotification,
				tourTarget: 'profile-notifications',
				column: COLUMN_LEFT,
				order: 1
			},
			{
				condition: () => usesNewNotifications(settings),
				component: NotificationSettingsPanel,
				tourTarget: 'profile-notifications',
				column: COLUMN_RIGHT,
				order: 1
			},
			{
				condition: (userData) =>
					hasUserAuthority(
						AUTHORITIES.CONSULTANT_DEFAULT,
						userData
					) && !usesNewNotifications(settings),
				// #2558 (Frank): one card with e-mail, this browser and the
				// way to the list panels, instead of two separate cards.
				component: NotificationsCard,
				tourTarget: 'profile-notifications',
				icon: NotificationBellIcon,
				column: COLUMN_RIGHT,
				order: 4
			},
			// Legacy per-browser pop-up switch; the cross-device panel owns
			// this screen once enableNewNotifications is on (#1551).
			{
				condition: (userData) =>
					!userData?.temporaryAccount &&
					!usesNewNotifications(settings) &&
					!hasUserAuthority(
						AUTHORITIES.CONSULTANT_DEFAULT,
						userData
					) &&
					!!isBrowserNotificationSupported(),
				component: BrowserNotification,
				tourTarget: 'profile-notifications',
				icon: NotificationsActiveOutlinedIcon,
				column: COLUMN_LEFT,
				order: 4
			}
		]
	},
	// #2597 *4 (Frank, 2026-11-30): "Meine Direkteinladungen" left the
	// profile; the links live in "Meine Termine" under "Links ohne Termin".
	// #2558 E1: favourite defaults per area, stored on the account.
	{
		title: 'profile.routes.favourites',
		url: '/standards',
		elements: [
			{
				condition: (userData) =>
					hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData),
				component: FavouriteDefaultsSettings,
				icon: TuneOutlinedIcon,
				order: 2
			}
		]
	},
	{
		title: 'profile.routes.display',
		url: '/anzeige',
		elements: [
			{
				// FE#1134: askers too, so unpinning the rail item never
				// leaves them without the display settings.
				condition: () => personalDisplayAvailable,
				component: PersonalDisplayProfile,
				column: COLUMN_LEFT,
				order: 1
			},
			{
				// "Anzeige in der Menüleiste" (FE#1134), both roles.
				condition: () => personalDisplayAvailable,
				component: DisplayViaSidebarSetting,
				icon: PushPinOutlinedIcon,
				column: COLUMN_LEFT,
				order: 2
			},
			{
				component: MenuEffectsSettings,
				tourTarget: 'profile-display',
				icon: AnimationOutlinedIcon,
				column: COLUMN_RIGHT,
				order: 2
			},
			{
				component: TimelineSettings,
				icon: CalendarIcon,
				column: COLUMN_RIGHT,
				order: 3
			},
			{
				condition: () => selectableLocales.length > 1,
				component: Locale,
				icon: LanguageIcon,
				column: COLUMN_RIGHT,
				order: 5
			}
		]
	},
	// #2558 D1: camera, microphone, speaker and blur for calls; saved in
	// this browser only. After "Anzeige", before the shortcuts.
	{
		title: 'profile.routes.settings.callDevices',
		url: '/geraete',
		elements: [
			{
				condition: (userData) =>
					hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData),
				component: CallDeviceSettings,
				icon: VideoIcon,
				column: COLUMN_RIGHT,
				order: 5.5
			}
		]
	},
	{
		title: 'profile.routes.settings.keyboardShortcuts',
		url: '/tastatur',
		elements: [
			{
				component: KeyboardShortcutsSettings,
				tourTarget: 'profile-shortcuts',
				icon: KeyboardOutlinedIcon,
				column: COLUMN_RIGHT,
				order: 6
			}
		]
	}
];
