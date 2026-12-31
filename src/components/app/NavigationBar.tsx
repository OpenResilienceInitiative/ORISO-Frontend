import { useDirectLinksAllowed } from '../directLinks/useDirectLinksAllowed';
import * as React from 'react';
import { createPortal } from 'react-dom';
import {
	PropsWithChildren,
	useCallback,
	useContext,
	useEffect,
	useId,
	useRef,
	useState
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
	NavGlobeIcon,
	NavGlobeIconHover,
	NavGlobeIconFilled
} from './navigationSidebarIcons';
import { ReactComponent as NavDoorOpenIcon } from '../../resources/img/icons/navigation/door_open_400.svg';
import { ReactComponent as NavDoorOpenIconFilled } from '../../resources/img/icons/navigation/door_open_filled.svg';
import {
	UserDataContext,
	hasUserAuthority,
	AUTHORITIES,
	ConsultingTypesContext,
	SessionsDataContext,
	SET_SESSIONS,
	TenantContext,
	LocaleContext,
	NotificationsContext
} from '../../globalState';
import { mobileListView } from './navigationHandler';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import './mobileNavigation.scss';
import { BuildIdentityLabel } from './BuildIdentity';
import { PlatformLegalLinks } from '../legalLinks/PlatformLegalLinks';
import {
	displayEntryInMobileBar,
	mobileBarItems,
	moreSubtitleKey,
	smartMoreAction
} from './mobileNavigationItems';
import { ReactComponent as LogoutIconOutline } from '../../resources/img/icons/logout_outline.svg';
import { ReactComponent as LogoutIconFilled } from '../../resources/img/icons/logout_filled.svg';
import clsx from 'clsx';
import { apiGetAskerSessionList } from '../../api';
import { useTranslation } from 'react-i18next';
import { LocaleSwitch } from '../localeSwitch/LocaleSwitch';
import { userHasBudibaseTools } from '../../api/apiGetTools';
import { browserNotificationsSettings } from '../../utils/notificationHelpers';
import useIsFirstVisit from '../../utils/useIsFirstVisit';
import { useResponsive } from '../../hooks/useResponsive';
import { navTourTarget } from '../productTour/tourCatalogue';
import {
	MENUPLACEMENT_RIGHT,
	MENUPLACEMENT_TOP
} from '../select/SelectDropdown';
import {
	useLiveChatAvailable,
	useLiveChatAvailabilityHeartbeat,
	useLiveChatViaSidebar
} from '../../utils/liveChatToggle';
import { useNotifStatusViaSidebar } from '../../utils/notificationStatusToggle';
import { useDisplayViaSidebar } from '../../features/personal-display/displayViaSidebar';
import { useLanguageViaSidebar } from '../../features/personal-display/languageViaSidebar';
import {
	shouldForgetRailMore,
	useRailExtrasOverflow
} from './railExtrasOverflow';
import { useNotificationSettings } from '../../hooks/useNotificationSettings';
import { ReactComponent as NotifStatusOnIcon } from '../../resources/img/icons/notification_bell.svg';
import { ReactComponent as NotifStatusOffIcon } from '../../resources/img/icons/bell-off.svg';
import {
	LiveChatToggleActiveIcon,
	LiveChatToggleInactiveIcon
} from './LiveChatToggleIcons';
import { resolveLiveChatRailTarget } from './liveChatRailTarget';
import {
	usePracticeLiveChatAvailability,
	useWatchOnlyLiveChatTour
} from '../../practice/practiceLiveChatAvailability';
import { usePracticeActive } from '../../practice/usePracticeActive';
import {
	LIVE_CHAT_AVAILABILITY_LOSS_TEXT_KEYS,
	useLiveChatAvailabilityLossNotice
} from './useLiveChatAvailabilityLossNotice';
import { useLiveChatDpaRestrictionNotice } from './useLiveChatDpaRestrictionNotice';
import { useCentreLegalBlockNotice } from './useCentreLegalBlockNotice';
import { LiveChatLeaveDialog } from '../session/LiveChatLeaveDialog';
import { useOpenEnquiryCount } from './useOpenEnquiryCount';
import { useOpenProposalCount } from './useOpenProposalCount';
import {
	ENQUIRY_LIST_PATH,
	NEW_ENQUIRY_NOTICE_ID,
	NOTIFICATION_TYPE_NEW_ENQUIRY
} from '../notifications/NewEnquiryNotice';

export interface NavigationBarProps {
	/**
	 * The "Anzeige" entry (text size, scheme, contrast). Shown only while the
	 * profile pins it into the rail ("Anzeige in der Menüleiste",
	 * `displayViaSidebar`, on by default; FE#1134).
	 */
	displayEntry?: React.ReactNode;
	onLogout: any;
	routerConfig: any;
}

/** "Meine Termine": its count is the move proposals waiting (FE#1050). */
const CALENDAR_PATH = '/booking/events';
const REGEX_DASH = /\//g;
const stripLocalePrefix = (label: string) => label.replace(/^\([^)]+\)\s*/, '');
const hyphenateRailLabel = (label: string, breakAfter: number) => {
	if (/\s/.test(label)) {
		return label.replace(/\s+/, '\n');
	}
	if (label.length <= breakAfter + 3) {
		return label;
	}
	return `${label.slice(0, breakAfter)}-\n${label.slice(breakAfter)}`;
};
const getFigmaRailLabel = (to: string, label: string) => {
	const compactLabel = stripLocalePrefix(label.trim());
	const railBreaks: Record<string, number> = {
		'/sessions/consultant/sessionPreview': 5,
		'/sessions/consultant/sessionView': 6,
		'/notifications': 4
	};

	if (to === '/profile') {
		return compactLabel.replace(/\s+/, '\n');
	}

	const breakAfter = railBreaks[to];
	return breakAfter
		? hyphenateRailLabel(compactLabel, breakAfter)
		: compactLabel;
};

export const NavigationBar = ({
	displayEntry: displayEntryProp,
	onLogout,
	routerConfig
}: NavigationBarProps) => {
	const { t: translate } = useTranslation();
	const isFirstVisit = useIsFirstVisit();
	const { userData } = useContext(UserDataContext);
	const { consultingTypes } = useContext(ConsultingTypesContext);
	const { sessions, dispatch } = useContext(SessionsDataContext);
	const { selectableLocales, locale: activeLocale } =
		useContext(LocaleContext);
	const { fromL } = useResponsive();
	const [hasTools, setHasTools] = useState<boolean>(false);
	const [moreOpen, setMoreOpen] = useState(false);
	const [moreTarget, setMoreTarget] = useState<HTMLElement | null>(null);
	const moreId = useId();
	// Desktop rail, too short for everything: the optional account items
	// move into a "Mehr" menu; "Anzeige" and "Abmelden" stay (Frank,
	// 2026-12-04).
	const railRef = useRef<HTMLDivElement>(null);
	const [railMoreOpen, setRailMoreOpen] = useState(false);
	const [railMoreTarget, setRailMoreTarget] = useState<HTMLElement | null>(
		null
	);
	const railMoreId = useId();

	useEffect(() => {
		if (fromL) setMoreOpen(false);
	}, [fromL]);

	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	const realLiveChatAvailability = useLiveChatAvailable(isConsultant);
	const [realLiveChatAvailable, , { lostReason: realLiveChatLostReason }] =
		realLiveChatAvailability;
	// FE#2545: while practising, the rail toggle shows and flips a
	// practice-only state. The heartbeat and the notices below keep the real
	// state, so a counsellor who is really available stays so.
	const practising = usePracticeActive();
	const watchOnlyLiveChatTour = useWatchOnlyLiveChatTour();
	const [
		liveChatAvailable,
		setLiveChatAvailable,
		{
			loading: liveChatLoading,
			pending: liveChatPending,
			error: liveChatError,
			lostReason: liveChatLostReason
		}
	] = usePracticeLiveChatAvailability(realLiveChatAvailability);
	const [liveChatViaSidebar] = useLiveChatViaSidebar();
	// FE#1134: the "Anzeige" item is pinned by default; unpinned, it stays
	// reachable in My Profile → Einstellungen → Anzeige.
	const [displayViaSidebar] = useDisplayViaSidebar();
	const displayEntry = displayViaSidebar ? displayEntryProp : undefined;
	// "Sprache in der Menüleiste": pinned by default, like "Anzeige".
	const [languageViaSidebar] = useLanguageViaSidebar();
	const showLanguageNav = selectableLocales.length > 1 && languageViaSidebar;
	// #576: optional global notification-status button in the rail — flips the
	// account-wide mute (the one switch that overrides everything). Placement
	// is opt-in from the settings page, like the Live Chat rail toggle.
	const [notifStatusViaSidebar] = useNotifStatusViaSidebar();
	const { settings: notifSettings, updateSettings: updateNotifSettings } =
		useNotificationSettings();
	const notifMuted = notifSettings.globalMute;
	const directLinksAllowed = useDirectLinksAllowed(isConsultant);
	useLiveChatAvailabilityHeartbeat(isConsultant, realLiveChatAvailable);
	// #1485: the one heartbeat owner is also the one that says why it stopped.
	useLiveChatAvailabilityLossNotice(realLiveChatLostReason);
	// #1704: live, but the provider's agreement turns advice seekers away.
	useLiveChatDpaRestrictionNotice(isConsultant && realLiveChatAvailable);
	// #3068: centres hidden until they publish their own legal texts.
	useCentreLegalBlockNotice(isConsultant, userData?.agencies);
	const { tenant } = useContext(TenantContext);

	const ref_menu = useRef<any[]>([]);
	const ref_local = useRef<any>(null);
	const ref_logout = useRef<any>(null);
	const ref_select = useRef<any>(null);

	const handleLogout = useCallback(() => {
		onLogout();
	}, [onLogout]);

	const location = useLocation();
	const navigate = useNavigate();

	/**
	 * Rail Live Chat toggle (only shown when the consultant opted into
	 * "control from the menu bar" in My-Profile). Flips availability; on
	 * turning ON we push to the anonymous enquiry queue with the filter active,
	 * matching the original 1.0 behaviour. The rail icon stays visible in both
	 * states — only its active/inactive styling changes.
	 */
	const handleLiveChatToggle = useCallback(async () => {
		const nextActive = !liveChatAvailable;
		try {
			await setLiveChatAvailable(nextActive);
			// Frank 2026-09-16 (Variante 1): with a live chat already open the
			// button leads back into that conversation, not the empty queue.
			// In practice the app-level sessions are the real ones: never
			// lead into a real live chat, always to the (practice) queue.
			const target = resolveLiveChatRailTarget({
				nextActive,
				sessions: practising ? [] : sessions
			});
			if (target) {
				setMoreOpen(false);
				setRailMoreOpen(false);
				navigate(target);
			}
		} catch {
			// The hook retains the acknowledged state and exposes a localized error.
		}
	}, [
		liveChatAvailable,
		navigate,
		practising,
		sessions,
		setLiveChatAvailable
	]);

	const figmaConsultantNav = true;
	/**
	 * Live Chat rail toggle: only when the consultant opted into "Live Chat
	 * über Menü Leiste aktivieren" in My Profile (profile preference
	 * `liveChatViaSidebar`). Same rule on every breakpoint — the earlier
	 * "always on mobile" exception was dropped by the product owner; without
	 * the preference, availability is switched in My Profile.
	 */
	const showLiveChatNav = isConsultant && liveChatViaSidebar;
	const hasRailExtras =
		notifStatusViaSidebar || showLiveChatNav || showLanguageNav;
	// Practice tours point at the rail's Live-Chat toggle (FE#2545): while
	// practising, the optional items stay in the rail.
	const { collapsed: extrasCollapsed, remeasuring: railExtrasRemeasuring } =
		useRailExtrasOverflow(
			railRef,
			fromL && hasRailExtras && !practising,
			[
				notifStatusViaSidebar,
				showLiveChatNav,
				showLanguageNav,
				Boolean(displayEntry),
				routerConfig?.navigation?.length ?? 0
			].join()
		);
	// A breakpoint change or a taller rail removes "Mehr": forget that it was
	// open, so it does not reopen by itself when the extras collapse again.
	// Not while the extras only came back to be measured (another pin): then
	// an open "Mehr" opens again once they are back in it.
	// (State adjusted during render, not in an effect: no extra paint.)
	const [railExtrasBefore, setRailExtrasBefore] = useState({
		collapsed: extrasCollapsed,
		remeasuring: railExtrasRemeasuring
	});
	if (
		railExtrasBefore.collapsed !== extrasCollapsed ||
		railExtrasBefore.remeasuring !== railExtrasRemeasuring
	) {
		const railExtrasNow = {
			collapsed: extrasCollapsed,
			remeasuring: railExtrasRemeasuring
		};
		if (shouldForgetRailMore(railExtrasBefore, railExtrasNow)) {
			setRailMoreOpen(false);
		}
		setRailExtrasBefore(railExtrasNow);
	}
	// The language item is drawn as a rail item only while it sits in the
	// desktop rail; in a "Mehr" menu it is a row, on every breakpoint.
	const languageAsRailItem = fromL && !extrasCollapsed;
	const languageInRail = showLanguageNav && languageAsRailItem;
	const languageMenuPlacement = fromL
		? MENUPLACEMENT_RIGHT
		: MENUPLACEMENT_TOP;
	const [animateNavIcon, setAnimateNavIcon] = useState(false);
	const [hoveredNavItem, setHoveredNavItem] = useState<string | null>(null);
	const [isLanguageSelected, setIsLanguageSelected] = useState(false);
	const [isLogoutSelected, setIsLogoutSelected] = useState(false);
	const isLanguageHovered = hoveredNavItem === '__language__';
	const isLogoutHovered = hoveredNavItem === '__logout__';

	useEffect(() => {
		if (!isConsultant) {
			apiGetAskerSessionList().then((sessionsData) => {
				dispatch({
					type: SET_SESSIONS,
					ready: true,
					sessions: sessionsData.sessions
				});
			});
		}
	}, [dispatch, isConsultant]);

	useEffect(() => {
		if (tenant?.settings?.featureToolsEnabled && !isConsultant) {
			userHasBudibaseTools(userData.userId).then((resp) =>
				setHasTools(resp)
			);
		}
	}, [tenant, userData, isConsultant]);

	const animateNavIconTimeoutRef = useRef(null);
	useEffect(() => {
		if (animateNavIconTimeoutRef.current) {
			return;
		}

		if (isFirstVisit && !browserNotificationsSettings().visited) {
			setAnimateNavIcon(true);
		}

		animateNavIconTimeoutRef.current = setTimeout(() => {
			setAnimateNavIcon(false);
			animateNavIconTimeoutRef.current = null;
		}, 1000);
	}, [isFirstVisit]);
	// A timer left running past unmount sets state on a torn-down tree.
	useEffect(
		() => () => {
			clearTimeout(animateNavIconTimeoutRef.current);
			animateNavIconTimeoutRef.current = null;
		},
		[]
	);

	// #1377 spec §6.3: the Zeitstrahl badge counts VISIBLE unread only (the
	// server total minus hidden unread rows on loaded pages, an upper bound);
	// the tooltip says so while hidden unread rows exist in the loaded feed.
	const notificationsContext = useContext(NotificationsContext);
	const visibleUnreadCount = notificationsContext?.visibleUnreadCount ?? 0;
	const hiddenUnreadInLoadedPages =
		notificationsContext?.hiddenUnreadInLoadedPages ?? 0;
	// FE#1435: open enquiries on "Anfragen", visible from every section.
	const openEnquiryCount = useOpenEnquiryCount(isConsultant);
	// FE#1050: move proposals waiting for an answer, on "Meine Termine".
	const openProposalCount = useOpenProposalCount(
		isConsultant &&
			(routerConfig?.navigation ?? []).some(
				(item: { to?: string }) => item?.to === CALENDAR_PATH
			)
	);
	const removeNotificationRef = useRef(
		notificationsContext?.removeNotification
	);
	removeNotificationRef.current = notificationsContext?.removeNotification;
	const previousEnquiryCount = useRef<number | null>(null);
	useEffect(() => {
		// The last open enquiry was taken: the new-enquiry pop-up has nothing
		// left to offer. Only on that drop, never on a stale 0 that a new
		// enquiry's pop-up meets before the count has reloaded.
		const previous = previousEnquiryCount.current;
		previousEnquiryCount.current = openEnquiryCount;
		if (openEnquiryCount === 0 && previous !== null && previous > 0)
			removeNotificationRef.current?.(
				NEW_ENQUIRY_NOTICE_ID,
				NOTIFICATION_TYPE_NEW_ENQUIRY
			);
	}, [openEnquiryCount]);
	const pathsToShowUnreadMessageNotification = {
		'/profile':
			isFirstVisit && !browserNotificationsSettings().visited ? 1 : 0,
		'/notifications': visibleUnreadCount,
		[ENQUIRY_LIST_PATH]: openEnquiryCount ?? 0,
		[CALENDAR_PATH]: openProposalCount ?? 0
	};
	/** What the count on an item says, read out with the item's name. */
	const countKey = (to: string) =>
		to === ENQUIRY_LIST_PATH
			? 'sessionList.rail.openEnquiries'
			: to === CALENDAR_PATH
				? 'calendar.proposal.navCount'
				: 'sessionList.rail.unreadCount';
	const unreadNavTitle = (to: string): string | undefined =>
		to === '/notifications' && hiddenUnreadInLoadedPages > 0
			? translate('notifications.displayFilter.badgeHiddenHint', {
					count: hiddenUnreadInLoadedPages
				})
			: undefined;

	const pathToClassNameInWalkThrough = React.useCallback((to: string) => {
		const value = to.replace(REGEX_DASH, '-').toLowerCase().slice(1);
		return value ? `walkthrough-${value}` : '';
	}, []);

	const handleSelection = (index) => {
		if (document.activeElement === ref_logout.current) {
			handleLogout();
		} else if (document.activeElement === ref_local.current) {
			ref_select.current.focus();
		} else {
			ref_menu.current[index].click();
		}
	};

	const handleArrowUp = (index) => {
		if (index === 0) {
			ref_logout.current.focus();
			ref_logout.current.setAttribute('tabindex', '0');
			ref_menu.current[index].setAttribute('tabindex', '-1');
		} else if (document.activeElement === ref_logout.current) {
			if (languageInRail) {
				ref_local.current.focus();
				ref_local.current.setAttribute('tabindex', '0');
				ref_logout.current.setAttribute('tabindex', '-1');
			} else {
				ref_menu.current[ref_menu.current.length - 1].focus();
				ref_menu.current[ref_menu.current.length - 1].setAttribute(
					'tabindex',
					'0'
				);
				ref_logout.current.setAttribute('tabindex', '-1');
			}
		} else if (document.activeElement === ref_local.current) {
			ref_menu.current[ref_menu.current.length - 1].focus();
			ref_menu.current[ref_menu.current.length - 1].setAttribute(
				'tabindex',
				'0'
			);
			ref_local.current.setAttribute('tabindex', '-1');
		} else if (
			document.activeElement !==
			document.getElementById('react-select-2-input')
		) {
			ref_menu.current[index - 1].focus();
			ref_menu.current[index - 1].setAttribute('tabindex', '0');
			ref_menu.current[index].setAttribute('tabindex', '-1');
		}
	};

	const handleArrowDown = (index) => {
		if (index === ref_menu.current.length - 1) {
			if (languageInRail) {
				ref_local.current.focus();
				ref_local.current.setAttribute('tabindex', '0');
				ref_menu.current[index].setAttribute('tabindex', '-1');
			} else {
				ref_logout.current.focus();
				ref_logout.current.setAttribute('tabindex', '0');
				ref_menu.current[index].setAttribute('tabindex', '-1');
			}
		} else if (document.activeElement === ref_local.current) {
			ref_logout.current.focus();
			ref_logout.current.setAttribute('tabindex', '0');
			ref_local.current.setAttribute('tabindex', '-1');
		} else if (document.activeElement === ref_logout.current) {
			ref_menu.current[0].focus();
			ref_menu.current[0].setAttribute('tabindex', '0');
			ref_logout.current.setAttribute('tabindex', '-1');
		} else if (
			document.activeElement !==
			document.getElementById('react-select-2-input')
		) {
			ref_menu.current[index + 1].focus();
			ref_menu.current[index + 1].setAttribute('tabindex', '0');
			ref_menu.current[index].setAttribute('tabindex', '-1');
		}
	};

	const handleKeyDownMenu = (e, index) => {
		switch (e.key) {
			case 'Enter':
			case ' ':
				handleSelection(index);
				break;
			case 'ArrowUp':
				handleArrowUp(index);
				break;
			case 'ArrowDown':
				handleArrowDown(index);
				break;
		}
	};

	const isVisibleNavigationItem = (item: any) =>
		(!item.requiresDirectInvite || directLinksAllowed) &&
		(!item.condition ||
			item.condition(userData, consultingTypes, sessions, hasTools));
	const items = sessions
		? routerConfig.navigation.filter(isVisibleNavigationItem)
		: [];
	const primaryItems = fromL ? items : mobileBarItems(items, isConsultant);
	// #2744: what waits for the person, offered at the foot of "Mehr".
	const moreAction = fromL
		? null
		: smartMoreAction({
				isConsultant,
				openEnquiries: openEnquiryCount ?? 0,
				openProposals: openProposalCount ?? 0,
				newActivity: visibleUnreadCount,
				hasActivityTimeline: items.some(
					(item) => item.to === '/notifications'
				),
				pathname: location.pathname
			});
	const moreActive = items.some(
		(item) =>
			!primaryItems.includes(item) && location.pathname.includes(item.to)
	);

	// The menu closes by itself once its items are back in the rail.
	const railMenuOpen = extrasCollapsed && railMoreOpen;

	return (
		<div
			className={clsx(
				'navigation__wrapper',
				displayEntry && 'navigation__wrapper--personalDisplay',
				figmaConsultantNav && 'navigation__wrapper--figma-consultant'
			)}
		>
			{/* Asks what happens to a running live chat when the counsellor
			    leaves the conversations. */}
			{isConsultant && <LiveChatLeaveDialog />}
			{/* One tab stop, arrow keys move between the items: the toolbar role
			    tells assistive technology so (#1338). */}
			<div
				className={
					fromL
						? 'navigation__itemContainer'
						: 'navigation__mobileBar'
				}
				role={fromL ? 'toolbar' : 'navigation'}
				aria-label={
					fromL ? undefined : translate('navigation.mobileMenu')
				}
				aria-orientation={fromL ? 'vertical' : undefined}
				ref={railRef}
			>
				<NavGroup className="navigation__item__top">
					{sessions &&
						routerConfig.navigation
							.filter(isVisibleNavigationItem)
							.map((item, index) => {
								const Icon = item?.icon;
								const IconHover = item?.iconHover;
								const IconFilled = item?.iconFilled;
								const dualIcon = Boolean(IconFilled);
								const useFigmaSlot =
									figmaConsultantNav && item.navSlot;
								const isActive =
									location.pathname.indexOf(item.to) !== -1;
								const isHovered = hoveredNavItem === item.to;
								const addonBadge = Math.max(
									0,
									Number(item.badge) || 0
								);
								const messageCount = Object.keys(
									pathsToShowUnreadMessageNotification
								).includes(item.to)
									? Number(
											pathsToShowUnreadMessageNotification[
												item.to
											] || 0
										)
									: 0;
								// Unread messages win over an add-on badge on the same item.
								const showsAddonBadge =
									messageCount === 0 && addonBadge > 0;
								const unreadCount = showsAddonBadge
									? addonBadge
									: messageCount;
								const showUnreadNav = unreadCount > 0;
								const label =
									item.title ??
									translate(
										!fromL && item.titleKeys.mobile
											? item.titleKeys.mobile
											: item.titleKeys.large
									);
								const unreadLabel = showUnreadNav
									? translate(
											showsAddonBadge
												? 'addons.badge'
												: countKey(item.to),
											{
												count: unreadCount
											}
										)
									: '';
								// The Link's aria-label is its whole accessible
								// name, so the count has to be part of it.
								const unreadTitle =
									showUnreadNav && !showsAddonBadge
										? unreadNavTitle(item.to)
										: undefined;
								const linkLabel = showUnreadNav
									? [label, unreadLabel, unreadTitle]
											.filter(Boolean)
											.join(', ')
									: label;
								// Desktop rail may hyphenate/wrap; mobile bottom bar
								// must stay single-line to avoid overlapping neighbors.
								const visibleLabel = useFigmaSlot
									? fromL
										? getFigmaRailLabel(item.to, label)
										: stripLocalePrefix(label.trim())
									: label;
								const isChatNav =
									item.to ===
										'/sessions/consultant/sessionView' ||
									item.to === '/sessions/user/view';
								const FigmaStateIcon = isActive
									? IconFilled || Icon
									: isHovered
										? IconHover || Icon
										: Icon;
								const iconBlock = useFigmaSlot ? (
									FigmaStateIcon ? (
										<FigmaStateIcon
											title={label}
											aria-label={label}
											className={clsx(
												'navigation__icon__single',
												isChatNav &&
													'navigation__icon__single--chat-figma',
												item.to === '/profile' &&
													'navigation__icon__single--profile-figma',
												item.to === '/notifications' &&
													'navigation__icon__single--activity-figma'
											)}
										/>
									) : null
								) : dualIcon ? (
									<>
										{Icon && (
											<Icon
												title={label}
												aria-label={label}
												className="navigation__icon__outline"
											/>
										)}
										{IconFilled && (
											<IconFilled
												title={label}
												aria-label={label}
												className="navigation__icon__filled"
											/>
										)}
									</>
								) : (
									Icon && (
										<Icon
											title={label}
											aria-label={label}
											className={clsx(
												'navigation__icon__single',
												useFigmaSlot &&
													isChatNav &&
													'navigation__icon__single--chat-figma',
												item.to === '/profile' &&
													useFigmaSlot &&
													'navigation__icon__single--profile-figma',
												item.to === '/notifications' &&
													useFigmaSlot &&
													'navigation__icon__single--activity-figma'
											)}
										/>
									)
								);
								const renderLink = (inMore = false) => (
									<Link
										className={clsx(
											'navigation__item',
											pathToClassNameInWalkThrough(
												item.to
											),
											isActive &&
												'navigation__item--active',
											animateNavIcon &&
												Object.keys(
													pathsToShowUnreadMessageNotification
												).includes(item.to) &&
												'navigation__item__count--active',
											useFigmaSlot &&
												`navigation__item--nav-${item.navSlot}`
										)}
										to={item.to}
										aria-label={linkLabel}
										aria-current={
											isActive ? 'page' : undefined
										}
										onClick={(event) => {
											if (
												event.button !== 0 ||
												event.metaKey ||
												event.ctrlKey ||
												event.shiftKey ||
												event.altKey
											)
												return;
											mobileListView();
											setMoreOpen(false);
										}}
										data-tour-target={
											inMore
												? undefined
												: navTourTarget(item.to)
										}
										onMouseEnter={() =>
											setHoveredNavItem(item.to)
										}
										onMouseLeave={() =>
											setHoveredNavItem(null)
										}
										onFocus={() =>
											setHoveredNavItem(item.to)
										}
										onBlur={() => setHoveredNavItem(null)}
										onKeyDown={(e) =>
											fromL && handleKeyDownMenu(e, index)
										}
										ref={(el) => {
											if (!fromL) return;
											if (el) {
												ref_menu.current[index] = el;
											} else {
												// Items can disappear (add-on apps); keep no stale entries at the end.
												ref_menu.current.length =
													Math.min(
														ref_menu.current.length,
														index
													);
											}
										}}
										tabIndex={
											!fromL || index === 0 ? 0 : -1
										}
									>
										{useFigmaSlot ? (
											<div
												className={clsx(
													'navigation__icon-slot',
													`navigation__icon-slot--${item.navSlot}`,
													isActive &&
														'navigation__icon-slot--active'
												)}
											>
												<div className="navigation__icon-slot__inner">
													{iconBlock}
												</div>
												{showUnreadNav && (
													<NavigationUnreadIndicator
														animate={animateNavIcon}
														count={unreadCount}
														variant="figma"
														title={unreadTitle}
													/>
												)}
											</div>
										) : (
											<div className="navigation__icon__background">
												{iconBlock}
											</div>
										)}
										{(() => {
											const title = (
												<span
													className={clsx(
														'navigation__title',
														figmaConsultantNav &&
															'navigation__title--figma'
													)}
												>
													{visibleLabel}
												</span>
											);
											const subtitleKey =
												inMore &&
												moreSubtitleKey(item.to);
											// #2744: "Mehr" rows read title + one short line.
											return subtitleKey ? (
												<span className="navigationMoreDialog__text">
													{title}
													<span className="navigationMoreDialog__subtitle">
														{translate(subtitleKey)}
													</span>
												</span>
											) : (
												title
											);
										})()}
										{!useFigmaSlot && showUnreadNav && (
											<NavigationUnreadIndicator
												animate={animateNavIcon}
												count={unreadCount}
												variant="default"
												title={unreadTitle}
											/>
										)}
									</Link>
								);
								const showInBar = primaryItems.includes(item);
								const showInMore =
									!showInBar ||
									(isConsultant &&
										(item.to === ENQUIRY_LIST_PATH ||
											isChatNav));
								return (
									<React.Fragment key={item.to}>
										{showInBar && renderLink()}
										{moreTarget &&
											showInMore &&
											createPortal(
												renderLink(true),
												moreTarget,
												item.to
											)}
									</React.Fragment>
								);
							})}
				</NavGroup>
				{/* #2744: counsellors find "Anzeige" under "Mehr", above the account actions. */}
				{!fromL &&
					!displayEntryInMobileBar(isConsultant) &&
					displayEntry &&
					moreTarget &&
					createPortal(
						<div className="navigationMoreDialog__display">
							{displayEntry}
						</div>,
						moreTarget,
						'display'
					)}
				<NavGroup
					target={fromL ? undefined : moreTarget}
					className={clsx('navigation__item__bottom', {
						'navigation__item__bottom--consultant':
							hasUserAuthority(
								AUTHORITIES.CONSULTANT_DEFAULT,
								userData
							)
					})}
				>
					{/* Abmelden is always the lowest item, "Anzeige" right above it.
					    Above them the optional items, each switched in My
					    Profile (Frank, 2026-12-04); in a short desktop rail
					    they move into "Mehr". */}
					<NavGroup
						className="navigation__item__extras"
						target={extrasCollapsed ? railMoreTarget : undefined}
					>
						{notifStatusViaSidebar && (
							<button
								type="button"
								className={clsx(
									'navigation__item',
									'navigation__item--notifStatus',
									notifMuted && 'navigation__item--muted'
								)}
								tabIndex={0}
								role="switch"
								aria-checked={!notifMuted}
								aria-label={translate(
									notifMuted
										? 'profile.notifications.config.statusButton.muted'
										: 'profile.notifications.config.statusButton.active'
								)}
								title={translate(
									notifMuted
										? 'profile.notifications.config.statusButton.muted'
										: 'profile.notifications.config.statusButton.active'
								)}
								onClick={() =>
									updateNotifSettings({
										globalMute: !notifMuted
									})
								}
								data-cy="nav-notif-status"
							>
								<div className="navigation__icon-slot">
									<div className="navigation__icon-slot__inner">
										{notifMuted ? (
											<NotifStatusOffIcon
												className="navigation__notifStatusIcon navigation__notifStatusIcon--muted"
												aria-hidden
											/>
										) : (
											<NotifStatusOnIcon
												className="navigation__notifStatusIcon"
												aria-hidden
											/>
										)}
									</div>
								</div>
							</button>
						)}
						{showLiveChatNav && (
							<button
								type="button"
								className={clsx(
									'navigation__item',
									'navigation__item--nav-live',
									'navigation__item--liveChatToggle',
									liveChatAvailable &&
										'navigation__item--active'
								)}
								tabIndex={0}
								role="switch"
								data-tour-target="livechat-availability-toggle"
								aria-checked={liveChatAvailable}
								aria-label={translate(
									liveChatAvailable
										? 'navigation.liveChatToggleActive'
										: 'navigation.liveChatToggleInactive'
								)}
								aria-busy={liveChatPending}
								disabled={
									watchOnlyLiveChatTour ||
									liveChatLoading ||
									liveChatPending
								}
								title={
									liveChatLostReason
										? translate(
												LIVE_CHAT_AVAILABILITY_LOSS_TEXT_KEYS[
													liveChatLostReason
												]
											)
										: liveChatError
											? translate(
													'error.statusCodes.500.description'
												)
											: undefined
								}
								onClick={handleLiveChatToggle}
							>
								<div
									className={clsx(
										'navigation__icon-slot',
										'navigation__icon-slot--live',
										liveChatAvailable &&
											'navigation__icon-slot--active'
									)}
									// The practice live-chat tour's anchor: the
									// control the counsellor uses (FE#2545).
									data-tour-target="livechat-availability-control"
								>
									<div className="navigation__icon-slot__inner">
										{liveChatAvailable ? (
											<LiveChatToggleActiveIcon
												className="navigation__liveChatToggleIcon navigation__liveChatToggleIcon--active"
												aria-hidden
											/>
										) : (
											<LiveChatToggleInactiveIcon
												className="navigation__liveChatToggleIcon"
												aria-hidden
											/>
										)}
									</div>
								</div>
								<span className="navigation__title navigation__title--figma">
									{translate('navigation.liveChat')}
								</span>
							</button>
						)}
						{showLanguageNav && (
							<div
								className={clsx(
									'navigation__item',
									'navigation__item__language',
									figmaConsultantNav &&
										'navigation__item--nav-language'
								)}
								tabIndex={-1}
								ref={(el) => {
									ref_local.current = el;
								}}
								onKeyDown={(e) =>
									languageAsRailItem &&
									handleKeyDownMenu(e, null)
								}
								onMouseEnter={() =>
									setHoveredNavItem('__language__')
								}
								onMouseLeave={() => setHoveredNavItem(null)}
								onFocus={() => {
									setHoveredNavItem('__language__');
								}}
								onBlur={() => {
									setHoveredNavItem(null);
								}}
								id="local-switch-wrapper"
							>
								{figmaConsultantNav ? (
									<div
										className={clsx(
											languageAsRailItem
												? 'navigation__icon-slot navigation__icon-slot--row navigation__icon-slot--language'
												: 'navigationMoreDialog__language',
											languageAsRailItem &&
												isLanguageSelected &&
												'navigation__icon-slot--active'
										)}
									>
										<div
											className={
												languageAsRailItem
													? 'navigation__icon-slot__inner'
													: undefined
											}
										>
											<LocaleSwitch
												showIcon={true}
												iconOnly={languageAsRailItem}
												updateUserData
												vertical={languageAsRailItem}
												iconSize={24}
												label={stripLocalePrefix(
													translate(
														[
															activeLocale,
															activeLocale
														],
														{ ns: 'languages' }
													)
												)}
												menuPlacement={
													languageMenuPlacement
												}
												color="currentColor"
												colorHover="currentColor"
												selectRef={(el) =>
													(ref_select.current = el)
												}
												isInsideMenu={
													languageAsRailItem
												}
												inlineMenu={!languageAsRailItem}
												onMenuOpen={() =>
													setIsLanguageSelected(true)
												}
												onMenuClose={() =>
													setIsLanguageSelected(false)
												}
												leadingIconOverride={
													isLanguageSelected ? (
														<NavGlobeIconFilled className="navigation__globe-svg" />
													) : isLanguageHovered ? (
														<NavGlobeIconHover className="navigation__globe-svg" />
													) : (
														<NavGlobeIcon className="navigation__globe-svg" />
													)
												}
											/>
										</div>
									</div>
								) : (
									<LocaleSwitch
										showIcon={true}
										iconOnly={true}
										updateUserData
										vertical
										iconSize={24}
										label={translate('navigation.language')}
										menuPlacement={languageMenuPlacement}
										selectRef={(el) =>
											(ref_select.current = el)
										}
										isInsideMenu={languageAsRailItem}
									/>
								)}
								{figmaConsultantNav && languageAsRailItem && (
									<span className="navigation__title navigation__title--figma">
										{stripLocalePrefix(
											translate(
												[activeLocale, activeLocale],
												{
													ns: 'languages'
												}
											)
										)}
									</span>
								)}
							</div>
						)}
					</NavGroup>
					{extrasCollapsed && (
						<button
							type="button"
							className="navigation__item navigation__railMore"
							aria-haspopup="dialog"
							aria-expanded={railMenuOpen}
							aria-controls={
								railMenuOpen ? railMoreId : undefined
							}
							onClick={() => setRailMoreOpen(true)}
						>
							<div className="navigation__icon-slot navigation__icon-slot--more">
								<div className="navigation__icon-slot__inner">
									<MoreHorizIcon aria-hidden />
								</div>
							</div>
							<span className="navigation__title navigation__title--figma">
								{translate('navigation.railMore')}
							</span>
						</button>
					)}
					{fromL && displayEntry}
					<div
						onClick={handleLogout}
						className={clsx(
							'navigation__item',
							figmaConsultantNav && 'navigation__item--nav-logout'
						)}
						role="button"
						tabIndex={fromL ? -1 : 0}
						ref={(el) => {
							ref_logout.current = el;
						}}
						onKeyDown={(e) => {
							if (fromL) {
								handleKeyDownMenu(e, null);
							} else if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								handleLogout();
							}
						}}
						onMouseEnter={() => setHoveredNavItem('__logout__')}
						onMouseLeave={() => setHoveredNavItem(null)}
						onFocus={() => {
							setHoveredNavItem('__logout__');
							setIsLogoutSelected(true);
						}}
						onBlur={() => {
							setHoveredNavItem(null);
							setIsLogoutSelected(false);
						}}
					>
						{figmaConsultantNav ? (
							<>
								<div
									className={clsx(
										'navigation__icon-slot',
										'navigation__icon-slot--logout',
										isLogoutHovered &&
											'navigation__icon-slot--active'
									)}
								>
									<div className="navigation__icon-slot__inner">
										{isLogoutSelected ? (
											<NavDoorOpenIconFilled
												className="navigation__icon__single"
												aria-label={translate(
													'app.logout'
												)}
											/>
										) : isLogoutHovered ? (
											<NavDoorOpenIcon
												className="navigation__icon__single"
												aria-label={translate(
													'app.logout'
												)}
											/>
										) : (
											<NavDoorOpenIcon
												className="navigation__icon__single"
												aria-label={translate(
													'app.logout'
												)}
											/>
										)}
									</div>
								</div>
								<span className="navigation__title navigation__title--figma">
									{translate('app.logout')}
								</span>
							</>
						) : (
							<>
								<LogoutIconOutline
									className="navigation__icon__outline"
									title={translate('app.logout')}
									aria-label={translate('app.logout')}
								/>
								<LogoutIconFilled
									className="navigation__icon__filled"
									title={translate('app.logout')}
									aria-label={translate('app.logout')}
								/>
								<span className="navigation__title">
									{translate('app.logout')}
								</span>
							</>
						)}
					</div>
					{/* Always in view after login on a wide screen, at the foot
					    of "Mehr" on a phone: screenshots name the build
					    (ORISO-Frontend#3023). Plain text, never a nav target. */}
					<BuildIdentityLabel
						className="navigation__buildIdentity"
						testId="navigation-build-identity"
					/>
				</NavGroup>
				{!fromL &&
					displayEntryInMobileBar(isConsultant) &&
					displayEntry}
				{!fromL && (
					<button
						type="button"
						className="navigation__mobileMore"
						aria-haspopup="dialog"
						aria-expanded={moreOpen}
						data-active={moreActive}
						aria-controls={moreOpen ? moreId : undefined}
						onClick={() => setMoreOpen(true)}
					>
						<span className="navigation__mobileMoreIcon">
							<MoreHorizIcon />
						</span>
						<span>{translate('navigation.mobileMore')}</span>
					</button>
				)}
			</div>
			{fromL && extrasCollapsed && (
				<M3Dialog
					id={railMoreId}
					open={railMenuOpen}
					title={translate('navigation.railMore')}
					closeLabel={translate('app.close')}
					onClose={() => setRailMoreOpen(false)}
					width={360}
					className="navigationMoreDialog navigationRailMoreDialog"
					showDivider={false}
				>
					<nav
						ref={setRailMoreTarget}
						className="navigationMoreDialog__items"
						aria-label={translate('navigation.railMoreMenu')}
					/>
				</M3Dialog>
			)}
			{!fromL && (
				<M3Dialog
					id={moreId}
					open={moreOpen}
					title={translate('navigation.mobileMore')}
					closeLabel={translate('app.close')}
					onClose={() => setMoreOpen(false)}
					className="appNavigationSheet navigationMoreDialog"
					motion="bottom-sheet"
					showDivider={false}
				>
					<nav
						ref={setMoreTarget}
						className="navigationMoreDialog__items"
						aria-label={translate('navigation.mobileMenu')}
					/>
					{/* The phone has no footer: privacy and imprint live
					    here, reachable from every view (#3117). */}
					<PlatformLegalLinks />
					{moreAction && (
						<Link
							className="navigationMoreDialog__cta"
							to={moreAction.to}
							onClick={() => {
								mobileListView();
								setMoreOpen(false);
							}}
						>
							<span>{translate(moreAction.labelKey)}</span>
							<span className="navigationMoreDialog__ctaCount">
								{moreAction.count > 99
									? '99+'
									: moreAction.count}
							</span>
						</Link>
					)}
				</M3Dialog>
			)}
		</div>
	);
};

const NavGroup = ({
	children,
	className,
	target
}: PropsWithChildren<{ className: string; target?: HTMLElement | null }>) => {
	const group = <div className={className}>{children}</div>;
	if (target === undefined) return group;
	return target ? createPortal(group, target) : null;
};

const NavigationUnreadIndicator = ({
	animate,
	count,
	variant = 'default',
	title
}: {
	animate: boolean;
	count: number;
	variant?: 'default' | 'figma';
	/** Optional hint (e.g. "up to N hidden", #1377 §6.3). */
	title?: string;
}) => {
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		// After first render wait for initial animation
		const timeout = setTimeout(() => {
			setVisible(true);
		}, 1000);
		return () => clearTimeout(timeout);
	}, []);

	const display = count > 99 ? '99+' : String(count);
	const isFigma = variant === 'figma';

	return (
		<span
			className={clsx(
				'navigation__item__count',
				!visible && 'navigation__item__count--initial',
				visible && animate && 'navigation__item__count--reanimate',
				count > 9 && 'navigation__item__count--double',
				isFigma && 'navigation__item__count--figma'
			)}
			aria-hidden="true"
			title={title}
		>
			{isFigma ? (
				<span className="navigation__item__count__sup">{display}</span>
			) : (
				display
			)}
		</span>
	);
};
