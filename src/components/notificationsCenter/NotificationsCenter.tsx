import { useMatrixRoomVersion } from '../../hooks/useMatrixRoomVersion';
import { NavActivityIcon } from '../app/navigationSidebarIcons';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { useNavigate } from 'react-router-dom';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import { ReactComponent as OpenInNewIcon } from '../../resources/img/icons/open-in-new-tab.svg';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import MarkChatUnreadOutlinedIcon from '@mui/icons-material/MarkChatUnreadOutlined';
import { Menu, MenuItem } from '@mui/material';
import {
	ADDON_NOTIFICATION_EVENT_TYPE,
	getEventDescriptor,
	getEventIcon,
	requiresExactActionPath
} from './eventDescriptors';
import {
	resolveAddonNotificationActions,
	resolveEndedCallConversationPath,
	resolveNotificationActionPath,
	resolveStatusPageAction
} from './notificationActionTarget';
import { useActiveListItem } from '../../hooks/useActiveListItem';
import {
	filterTimelineItems,
	getFamiliesInFeed,
	selectFamilyFeedSource,
	TIMELINE_KIND_ORDER,
	TimelineFamilyFilter,
	TimelineKindId,
	timelineKindOf
} from './timelineFilter';
import { useDisplayFilter } from '../../hooks/useDisplayFilter';
import {
	DisplayFilterButton,
	DisplayFilterDialog,
	DisplayFilterKindOption,
	FilterChip,
	FilterChipRow,
	isDisplayFilterCustomised,
	reconcileActiveKind,
	orderChipKinds,
	resolveChipPresentation,
	kindsUnderOther,
	useDisplayFilterEmailColumn,
	useDisplayFilterLabels,
	visiblePillKinds
} from '../displayFilter';
import {
	applyTimelineFilter,
	isTimelineKindPartiallyHidden,
	timelineChipUnreadByKind
} from '../../utils/displayFilter/timeline';
import {
	TIMELINE_KIND_ICONS,
	timelineKindLabel
} from '../displayFilter/kindOptions';
import {
	NotificationsContext,
	NOTIFICATION_TYPE_ERROR,
	NOTIFICATION_TYPE_INFO,
	SessionsDataContext,
	UserDataContext,
	AUTHORITIES,
	hasUserAuthority,
	useTenant
} from '../../globalState';
import { guestLinkCallIsVideo } from '../call/callFeatureGates';
import { useResponsive } from '../../hooks/useResponsive';
import { useTranslation } from 'react-i18next';
import {
	TimelineConsentActions,
	type TimelineConsentDecisions
} from './TimelineConsentActions';
import { ResizableHandle } from '../sessionsList/ResizableHandle';
import { SessionRailPill } from '../sessionsList/SessionRailPill';
import { directLinkLabelKey } from '../session/directLinkOrigin';
import { getSessionRailMarks } from '../sessionsList/sessionRailState';
import { STAGE_LAYOUT } from '../chatStage/stageLayout';
import {
	loadTimelineListWidth,
	normalizeTimelineListWidth,
	saveTimelineListWidth,
	TIMELINE_MAX_WIDTH
} from './timelineListWidth';
import { ReactComponent as LoadOlderIcon } from '../../resources/img/icons/arrow-down.svg';
import { ListSearchField } from '../listSearchField/ListSearchField';
import { JumpIcon, MenuVerticalIcon } from '../../resources/img/icons';
import { MatrixActivityPreviewHydrator } from './MatrixActivityPreviewHydrator';
import { ReactComponent as ImageMessageIcon } from '../../resources/img/icons/file-image.svg';
import { ReactComponent as FileMessageIcon } from '../../resources/img/icons/file-doc.svg';
import { ReactComponent as AudioMessageIcon } from '../../resources/img/icons/notification_audio.svg';
import { ReactComponent as VideoMessageIcon } from '../../resources/img/icons/video-call.svg';
import type { MatrixActivityPreviewKind } from '../../utils/matrixActivityPreview';
import { ConversationPreview } from './ConversationPreview';
import { ActivityEventBar } from './ActivityEventBar';
import {
	activityEventCaseHandoverRequestId,
	isMessageActivityEvent,
	leadsToCalendar,
	showsConversationPreview,
	activityEventRoomId,
	activityEventSessionId,
	describeActivityEvent,
	shouldMarkActivityEventReadOnOpen
} from './activityEvent';
import { useTimelineConversation } from './useTimelineConversation';
import { useTimelineFeed } from './useTimelineFeed';
import { MarkAllReadButton } from './MarkAllReadButton';
import { useActivityTimeline } from './useActivityTimeline';
import { useActivityPreviewHydration } from './useActivityPreviewHydration';
import { useAppointmentStarts } from './useAppointmentStarts';
import { isTimelineDraftId, toNonEmbeddedPath } from './timelineDrafts';
import { localizedText } from '../../addons/addonLink';
import {
	appTitle,
	findAddonApp,
	useAddonRegistry
} from '../../addons/addonRegistry';
import { isDirectLinkCallRoom } from '../directLinkEntry/directLinkEntryFlow';
import { callManager } from '../../services/CallManager';
import { startRoomCall } from '../call/startRoomCall';
import { enterKnockCall } from './knockCallAction';
import { directLinkCallName } from '../call/callRoomName';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import {
	formatAbsoluteTime,
	formatClockParts,
	formatRelativeTime
} from './timelineTime';
import { ActivityTimelineEmptyState } from './ActivityTimelineEmptyState';
import { EmptyState } from '../emptyState/EmptyState';
import { NOTIFICATION_SETTINGS_PATH } from '../profile/notificationSettingsPath';
import '../sessionsList/sessionsList.styles';
import './notificationsCenter.styles';
import { useMinuteClock } from '../../hooks/useMinuteClock';

/**
 * Keep paging (#1377 §5.1): a loaded page can be entirely hidden, so the
 * list requests older pages until this many visible rows exist or the
 * server has no more.
 */
const MIN_VISIBLE_TIMELINE_ROWS = 10;

const TIMELINE_DISPLAY_FILTER_DIALOG_ID = 'timeline-display-filter-dialog';

const MESSAGE_PREVIEW_ICONS: Partial<
	Record<
		MatrixActivityPreviewKind,
		React.ComponentType<React.SVGProps<SVGSVGElement>>
	>
> = {
	image: ImageMessageIcon,
	file: FileMessageIcon,
	audio: AudioMessageIcon,
	video: VideoMessageIcon
};

// The branch's own `formatRelativeTime` is gone on purpose: #845 replaced the
// hardcoded English strings ('now', 'Xm ago') with locale-aware formatting in
// `timelineTime.ts`, which is imported above.

// #876: a planned maintenance notice links out to the public status page
// instead of an in-app origin, so it never falls back to the sessions list.
const openStatusPage = (url: string) => {
	window.open(url, '_blank', 'noopener,noreferrer');
};

type JoinOutcome = Awaited<ReturnType<typeof callManager.joinExistingCall>>;

/**
 * Entries whose action goes in rather than opening a chat: a group chat that
 * opened, and a knock on a direct-link call (FE#1952: the click joins the
 * call, so "Chat öffnen" would promise the wrong thing).
 */
const joinsOnOpen = (eventType?: string | null): boolean =>
	eventType === 'group_chat.opened' || eventType === 'call.knock.requested';

const isJoinCallEntry = (item: NotificationFeedItem): boolean =>
	getEventDescriptor(item.eventType).resolveActionTarget(item.params || {})
		.kind === 'join';

/**
 * #2226: whether pressing the entry's action really joins its call. The
 * click (joinNotificationCall) and the label ("Beitreten" vs "Chat öffnen")
 * use this one guard, so the label never promises the wrong thing.
 */
const canJoinNotificationCall = (
	item: NotificationFeedItem,
	topologyReady: boolean
): boolean => {
	const params = item.params || {};
	return (
		isJoinCallEntry(item) &&
		typeof params.callId === 'string' &&
		Boolean(params.callId.trim()) &&
		typeof params.roomRef === 'string' &&
		Boolean(params.roomRef.trim()) &&
		typeof params.callRoomId === 'string' &&
		Boolean(params.callRoomId.trim()) &&
		(params.callType === 'audio' || params.callType === 'video') &&
		// An empty session list would store a group call as one-to-one.
		topologyReady &&
		// FE#1893: a direct-link call knocks from its card in the conversation.
		!isDirectLinkCallRoom(params.roomRef)
	);
};

/**
 * Call cards join their existing authorized binding. A card that cannot join
 * here (incomplete, or group topology not loaded yet) opens its conversation.
 */
const joinNotificationCall = (
	item: NotificationFeedItem,
	topologyReady: boolean,
	isGroup: (roomRef: string) => boolean,
	onOutcome: (outcome: JoinOutcome) => void,
	onCannotJoin: () => void,
	onStart: (callId: string) => void
): boolean => {
	const params = item.params || {};
	if (!isJoinCallEntry(item)) {
		return false;
	}
	if (!canJoinNotificationCall(item, topologyReady)) {
		onCannotJoin();
		return true;
	}
	onStart(params.callId);
	// The feed carries no call topology: the conversation the call belongs to decides.
	callManager
		.joinExistingCall(
			{
				callId: params.callId,
				roomRef: params.roomRef,
				callRoomId: params.callRoomId,
				callType: params.callType,
				state: 'running',
				participants: []
			},
			isGroup(params.roomRef)
		)
		.then(onOutcome, () => onOutcome('unavailable'));
	return true;
};

/** "Meine Termine": where an appointment without a conversation leads. */
const CALENDAR_PATH = '/booking/events';

export const NotificationsCenter = () => {
	const { t: translate, i18n } = useTranslation();
	// The cards' "vor 2 Min." is computed while rendering; the feed keeps its
	// identity between polls (#2860), so the clock re-renders it.
	useMinuteClock(true);
	const navigate = useNavigate();
	// WP-06 Slice 0b: the route-derived global selection is the single source of
	// truth for the active list item. The timeline keeps its own in-page
	// (master-detail) selection, but defers to the active conversation when one
	// is open, so it can never disagree with the conversation/request lists.
	const { selection: activeSelection } = useActiveListItem();
	// The split view starts where Conversations splits (900 px), not at 1200
	// px: in between the timeline acted like a phone (Frank, 2026-11-16).
	const { untilM: isSinglePane, fromL: isSplitView } = useResponsive();
	const { userData } = useContext(UserDataContext);
	const sessionsContext = useContext(SessionsDataContext);
	const tenantSettings = useTenant()?.settings;
	const sessions = sessionsContext?.sessions;
	const {
		notificationFeed: serverFeed,
		hasUnreadNotifications,
		markNotificationAsRead: markServerNotificationAsRead,
		markAllNotificationsAsRead,
		isMarkingAllRead = false,
		isClearingFeed = false,
		refreshNotificationFeed,
		loadOlderNotifications,
		hasOlderNotifications,
		isLoadingOlderNotifications,
		olderNotificationsError,
		addNotification
	} = useContext(NotificationsContext);
	// #1535: unsent drafts join the list here only, not the provider feed.
	const { feed: notificationFeed, markRead: markNotificationAsRead } =
		useTimelineFeed(serverFeed, markServerNotificationAsRead);
	// #1377 slice 3: the user's display filter for this list (spec §4/§5.1).
	const {
		effective: timelineFilter,
		override: timelineOverride,
		canWrite: canEditDisplayFilter,
		readOnly: displayFilterReadOnly,
		setSection: setTimelineOverride,
		resetSection: resetTimelineOverride
	} = useDisplayFilter('timeline');
	const displayFilterLabels = useDisplayFilterLabels('timeline');
	const displayFilterEmail = useDisplayFilterEmailColumn('timeline');
	const [displayFilterOpen, setDisplayFilterOpen] = useState(false);
	// The feed is reduced ONCE; chips and list both read `visibleFeed` so a
	// hidden kind leaves both in the same render (AC2).
	const visibleFeed = useMemo(
		() => applyTimelineFilter(notificationFeed, timelineFilter),
		[notificationFeed, timelineFilter]
	);
	// WP-06 Slice 1: timeline family filter chip + search. `null` = no chip
	// active = show everything (the former "All" chip duplicated this default
	// and is gone). Chips toggle and always compose on top of the search query.
	const [activeFamily, setActiveFamily] =
		useState<TimelineFamilyFilter>(null);
	const [unreadOnly, setUnreadOnly] = useState(false);
	const [mentionsOnly, setMentionsOnly] = useState(false);
	const [searchQuery, setSearchQuery] = useState('');
	// #924: decrypted card previews, behind the case-handover gate.
	const {
		sources: messagePreviewSources,
		onPreviewChange: handlePreviewChange,
		visiblePreview
	} = useActivityPreviewHydration(notificationFeed);
	// ORISO-UserService#1874: appointment times are not in the plaintext feed;
	// the cards that need one load it through the appointment endpoint.
	const appointmentStart = useAppointmentStarts(notificationFeed);
	const pendingConsentDecisions = useRef<TimelineConsentDecisions>(new Map());
	const [cardMenuAnchor, setCardMenuAnchor] = useState<HTMLElement | null>(
		null
	);
	const listScrollRef = useRef<HTMLDivElement | null>(null);
	const listAnchorRef = useRef<{ id: string; top: number } | null>(null);
	const anchorFrameRef = useRef<number | null>(null);
	const captureListAnchor = useCallback(() => {
		const list = listScrollRef.current;
		if (!list || list.scrollTop <= 0) {
			listAnchorRef.current = null;
			return;
		}
		const listTop = list.getBoundingClientRect().top;
		const firstVisible = Array.from(
			list.querySelectorAll<HTMLElement>('[data-notification-id]')
		).find((row) => row.getBoundingClientRect().bottom > listTop);
		listAnchorRef.current = firstVisible
			? {
					id: firstVisible.dataset.notificationId || '',
					top: firstVisible.getBoundingClientRect().top
				}
			: null;
	}, []);
	const scheduleCaptureListAnchor = useCallback(() => {
		if (anchorFrameRef.current !== null) return;
		anchorFrameRef.current = window.requestAnimationFrame(() => {
			anchorFrameRef.current = null;
			captureListAnchor();
		});
	}, [captureListAnchor]);

	useEffect(() => {
		const list = listScrollRef.current;
		if (!list) return;
		list.addEventListener('scroll', scheduleCaptureListAnchor, {
			passive: true
		});
		captureListAnchor();
		return () => {
			list.removeEventListener('scroll', scheduleCaptureListAnchor);
			if (anchorFrameRef.current !== null) {
				window.cancelAnimationFrame(anchorFrameRef.current);
				anchorFrameRef.current = null;
			}
		};
	}, [captureListAnchor, scheduleCaptureListAnchor]);

	// Preserve the first visible card when a live refresh prepends new events.
	// Appending an older page naturally keeps the same anchor position.
	//
	// `visiblePreview` belongs in the dependencies as much as the feed
	// does: a card above the viewport growing from one line to two on
	// decryption shifts the list by exactly as much as a prepended event would.
	useLayoutEffect(() => {
		const list = listScrollRef.current;
		if (!list) return;
		const rows = Array.from(
			list.querySelectorAll<HTMLElement>('[data-notification-id]')
		);
		const previousAnchor = listAnchorRef.current;
		if (previousAnchor) {
			const anchoredRow = rows.find(
				(row) => row.dataset.notificationId === previousAnchor.id
			);
			if (anchoredRow) {
				list.scrollTop +=
					anchoredRow.getBoundingClientRect().top -
					previousAnchor.top;
			}
		}

		captureListAnchor();
	}, [captureListAnchor, notificationFeed, visiblePreview]);

	// Timeline redesign: resizable list column, same interaction pattern as the
	// conversation page (SessionsListWrapper + ResizableHandle).
	const [listWidth, setListWidth] = useState(loadTimelineListWidth);
	const isIconRail = isSplitView && listWidth === STAGE_LAYOUT.RAIL_WIDTH;
	// Which pane the counsellor works in (Figma 7582:27615 vs 7576:22889):
	// the list keeps the selected card primary; a click into the preview
	// moves the focus ring there and tones the card down to the accent.
	const [focusedPane, setFocusedPane] = useState<'list' | 'detail'>('list');
	const railMarkLabels = {
		thread: translate('chatStage.switcher.kind.thread'),
		supervision: translate('sessionList.toolbar.chips.supervision'),
		mail: translate('sessionList.toolbar.chips.nearby'),
		videoCall: translate(directLinkLabelKey('VIDEO')),
		audioCall: translate(directLinkLabelKey('AUDIO')),
		directLink: translate(directLinkLabelKey('CHAT')),
		appointment: translate('sessionList.timeline.upcoming'),
		unread: translate('sessionList.toolbar.chips.unread')
	};
	const handleListResize = useCallback((width: number) => {
		const next = normalizeTimelineListWidth(width);
		setListWidth(next);
		saveTimelineListWidth(next);
	}, []);

	// Kinds actually present in the feed, in canonical order — the RAW feed,
	// not the display-filtered one: a dedicated family chip must stay offered
	// even when every instance of that kind is individually hidden from
	// "Alle" by the profile's per-event-type filter (#594).
	const familiesInFeed = useMemo(
		() => getFamiliesInFeed(notificationFeed),
		[notificationFeed]
	);
	// The dialog rows: every kind, "Termine" only once such an event exists
	// (§5.1), with the unread count per kind for the pill badges and the
	// profile's partial hiding for the mixed checkbox. A badge counts the rows
	// its chip opens — the kind's raw rows (#594) — not the "Alle" view.
	const timelineKinds = useMemo<DisplayFilterKindOption[]>(() => {
		const unread = timelineChipUnreadByKind(
			notificationFeed,
			timelineFilter
		);
		const presentKinds = new Set(getFamiliesInFeed(notificationFeed));
		return TIMELINE_KIND_ORDER.filter(
			(kind) => kind !== 'appointments' || presentKinds.has(kind)
		).map((kind) => ({
			id: kind,
			label: timelineKindLabel(translate, kind),
			icon: TIMELINE_KIND_ICONS[kind],
			chipLabel:
				kind === 'other'
					? translate('notifications.displayFilter.otherChip')
					: undefined,
			unreadCount: unread[kind] ?? 0,
			partial: isTimelineKindPartiallyHidden(timelineFilter, kind)
		}));
	}, [notificationFeed, timelineFilter, translate]);
	const chipPresentation = resolveChipPresentation(timelineFilter);
	const pillKinds = useMemo(
		() =>
			orderChipKinds(
				visiblePillKinds(timelineFilter, timelineKinds, activeFamily),
				{ autoSort: chipPresentation.autoSort }
			),
		[activeFamily, chipPresentation.autoSort, timelineFilter, timelineKinds]
	);
	const displayFilterCustomised = isDisplayFilterCustomised(
		timelineFilter,
		timelineKinds
	);
	// Rows the list can actually show before search/unread narrowing: with a
	// dedicated family chip that is the family's raw rows, not the display-filtered
	// feed (#594), otherwise hidden event types would keep triggering paging.
	const pagingRowCount = useMemo(
		() =>
			filterTimelineItems(
				selectFamilyFeedSource(
					visibleFeed,
					notificationFeed,
					activeFamily
				),
				{
					family: activeFamily,
					query: '',
					unreadOnly: false,
					bundledUnderOther: kindsUnderOther(
						timelineFilter,
						timelineKinds
					)
				},
				() => ''
			).length,
		[
			activeFamily,
			notificationFeed,
			timelineFilter,
			timelineKinds,
			visibleFeed
		]
	);
	// A page can be entirely hidden: keep paging until enough is visible.
	useEffect(() => {
		if (
			pagingRowCount >= MIN_VISIBLE_TIMELINE_ROWS ||
			notificationFeed.length === 0 ||
			!hasOlderNotifications ||
			isLoadingOlderNotifications ||
			olderNotificationsError
		) {
			return;
		}
		void loadOlderNotifications();
	}, [
		hasOlderNotifications,
		isLoadingOlderNotifications,
		loadOlderNotifications,
		notificationFeed.length,
		olderNotificationsError,
		pagingRowCount
	]);
	// #1200: "Mark all as read" is only actionable while something is unread.
	// The provider's counter is the server-backed total, so unread activity on
	// pages that are not loaded yet still enables the action. With the display
	// filter (#1377 slice 7) that total leaves hidden kinds out, while ✓✓
	// still clears everything server-side (spec §6.1): unread rows the filter
	// hides on the loaded pages keep the action enabled.
	const hasUnreadActivity =
		hasUnreadNotifications || notificationFeed.some((row) => !row.readAt);
	// §5.1: an active family whose pill the effective filter took (a profile
	// change or another device) must not keep narrowing the feed with no
	// chip left to clear it. Same reconciliation as the sessions lists.
	useEffect(() => {
		setActiveFamily((current) =>
			current && current !== 'all'
				? (reconcileActiveKind(
						timelineFilter,
						current
					) as TimelineFamilyFilter)
				: current
		);
	}, [timelineFilter]);

	// WP-06 Slice 1: client-side filter (family chip + search). Search matches
	// the client-rendered strings only — ADR-AT-01 forbids server full-text.
	// The profile display filter narrows Alle. Dedicated family chips read
	// the raw feed while retaining Dev's Other bundling and localized search.
	const filteredFeed = useMemo(() => {
		const sourceFeed = selectFamilyFeedSource(
			visibleFeed,
			notificationFeed,
			activeFamily
		);
		return filterTimelineItems(
			sourceFeed,
			{
				family: activeFamily,
				query: searchQuery,
				unreadOnly,
				mentionsOnly,
				bundledUnderOther: kindsUnderOther(
					timelineFilter,
					timelineKinds
				)
			},
			(item) => {
				const { title, text } = describeActivityEvent(
					item,
					translate,
					i18n.language,
					appointmentStart(item)
				);
				return `${title} ${visiblePreview(item.id)?.text || text}`;
			}
		);
	}, [
		notificationFeed,
		visibleFeed,
		activeFamily,
		timelineFilter,
		timelineKinds,
		searchQuery,
		unreadOnly,
		mentionsOnly,
		translate,
		i18n.language,
		visiblePreview,
		appointmentStart
	]);

	// #1888: selection, #845 auto-read and "next unread" in one hook.
	const {
		selectedId: activeNotificationId,
		selectedEvent: selectedNotification,
		select: selectNotification,
		nextUnreadId,
		conversationShown: showEmbeddedChat,
		toggleConversation
	} = useActivityTimeline({
		feed: filteredFeed,
		routeSelection: activeSelection,
		isPhone: isSinglePane,
		unreadOnly,
		markRead: markNotificationAsRead
	});

	// Clear the active family filter when that family is no longer in the feed
	// (no selection means "show everything" — there is no "All" chip).
	useEffect(() => {
		if (
			activeFamily &&
			activeFamily !== 'all' &&
			!familiesInFeed.includes(activeFamily)
		) {
			setActiveFamily(null);
		}
	}, [familiesInFeed, activeFamily]);

	// Preview-first (design feedback 2026-07-12): a chat event shows its
	// conversation right away; the text detail is one toggle away via the card
	// menu (useActivityTimeline). E2EE note: the preview is the user's own
	// session view rendered in the same client — decryption stays client-side
	// (same boundary as ADR-AT-01).
	// #2226: call and appointment cards that name their room show their
	// conversation too, under a compact bar with the Join action.
	// Whether the room is joined is read from the Matrix client; a replaced
	// client learns it only after its first sync, so render again then.
	useMatrixRoomVersion(
		selectedNotification ? activityEventRoomId(selectedNotification) : null
	);
	const canShowChatPreview = Boolean(
		selectedNotification && showsConversationPreview(selectedNotification)
	);
	const showEventBar = Boolean(
		selectedNotification && !isMessageActivityEvent(selectedNotification)
	);
	// Frank, 2026-11-17: an appointment shows its conversation when it has
	// one, with "Zum Kalender" beside "Chat öffnen"; without a conversation
	// its one way out is the calendar ("Meine Termine").
	const selectedIsAppointment = Boolean(
		selectedNotification &&
			timelineKindOf(selectedNotification) === 'appointments'
	);
	// #2275 review: the calendar decision rests on whether the entry names a
	// conversation, not on whether the preview can show it.
	const opensCalendar = Boolean(
		selectedNotification && leadsToCalendar(selectedNotification)
	);

	const selectedDisplay = useMemo(
		() =>
			selectedNotification
				? describeActivityEvent(
						selectedNotification,
						translate,
						i18n.language,
						appointmentStart(selectedNotification)
					)
				: null,
		[selectedNotification, translate, i18n.language, appointmentStart]
	);
	const {
		linksToStatusPage: selectedLinksToStatusPage,
		url: selectedStatusPageUrl
	} = useMemo(
		() => resolveStatusPageAction(selectedNotification),
		[selectedNotification]
	);
	const { addons: availableAddons } = useAddonRegistry();
	// Without buttons of its own, an add-on notification opens its app: "Dokumentation öffnen".
	const addonOpenLabel = (item: NotificationFeedItem) => {
		const { addon, appId } = item.params ?? {};
		const found =
			addon && appId
				? findAddonApp(availableAddons, addon, appId)
				: undefined;
		return found
			? translate('notifications.center.openAddonApp', {
					title: appTitle(found.app, i18n.language)
				})
			: translate('notifications.center.openAddon');
	};
	const isAddonNotification = (item: NotificationFeedItem | null) =>
		item?.eventType === ADDON_NOTIFICATION_EVENT_TYPE;
	// #2226: "Beitreten" exactly when the action joins a call.
	const joinsFromAction = (item: NotificationFeedItem) =>
		joinsOnOpen(item.eventType) ||
		canJoinNotificationCall(item, Boolean(sessionsContext?.ready));
	const selectedOpenLabel = selectedLinksToStatusPage
		? translate('notifications.center.openStatusPage')
		: opensCalendar
			? translate('notifications.center.openCalendar')
			: selectedNotification && isAddonNotification(selectedNotification)
				? addonOpenLabel(selectedNotification)
				: selectedNotification?.actionLabel ||
					translate(
						selectedNotification &&
							joinsFromAction(selectedNotification)
							? 'notifications.center.join'
							: 'notifications.center.open'
					);
	const selectedSessionNumericId = useMemo(
		() =>
			selectedNotification
				? activityEventSessionId(selectedNotification)
				: null,
		[selectedNotification]
	);
	const selectedCaseHandoverRequestNumericId = useMemo(
		() =>
			selectedNotification
				? activityEventCaseHandoverRequestId(selectedNotification)
				: null,
		[selectedNotification]
	);
	const showConsentDetail =
		!isSinglePane &&
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		Boolean(userData?.userId) &&
		selectedNotification?.eventType === 'case.handover.consent.requested' &&
		selectedSessionNumericId !== null &&
		selectedCaseHandoverRequestNumericId !== null;
	const getDefaultSessionsPath = useCallback(
		() =>
			hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
				? '/sessions/consultant/sessionView'
				: '/sessions/user/view',
		[userData]
	);
	// #846: request-origin events (request.new, waiting_room.client.joined)
	// live in the consultant's enquiry list, not the sessions list.
	const getDefaultRequestsPath = useCallback(
		() =>
			hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
				? '/sessions/consultant/sessionPreview'
				: '/sessions/user/view',
		[userData]
	);
	const addonActionsOf = (item: NotificationFeedItem | null) =>
		resolveAddonNotificationActions(item, getDefaultSessionsPath());
	const selectedAddonActions = addonActionsOf(selectedNotification);
	const getNotificationActionPath = useCallback(
		(item: (typeof notificationFeed)[number]) =>
			toNonEmbeddedPath(
				resolveNotificationActionPath(
					item,
					getDefaultSessionsPath(),
					getDefaultRequestsPath()
				)
			),
		[getDefaultSessionsPath, getDefaultRequestsPath]
	);
	const activityConversationPath = (
		item: (typeof notificationFeed)[number]
	) =>
		getNotificationActionPath(item) ||
		(requiresExactActionPath(item.eventType)
			? null
			: getDefaultSessionsPath());
	const canOpenSelected = selectedLinksToStatusPage
		? selectedStatusPageUrl !== null
		: opensCalendar ||
			Boolean(
				selectedNotification &&
					activityConversationPath(selectedNotification)
			);
	const openActivityConversation = (
		item: (typeof notificationFeed)[number]
	) => {
		const path = activityConversationPath(item);
		if (path) navigate(path);
	};
	const isGroupCallRoom = (roomRef: string) =>
		Boolean(
			sessions?.some(
				(listItem) => listItem.chat?.matrixRoomId === roomRef
			)
		);
	// A call card opens its conversation, never a guessed default list.
	const openConversation = (
		item: NotificationFeedItem,
		fallbackText = translate('videoCall.timeline.endedElsewhere')
	) => {
		const path = toNonEmbeddedPath(
			resolveEndedCallConversationPath(item, getDefaultSessionsPath())
		);
		if (path) {
			navigate(path);
			return;
		}
		addNotification({
			notificationType: NOTIFICATION_TYPE_INFO,
			title: translate('notification.info'),
			text: fallbackText,
			closeable: true,
			timeout: 10000
		});
	};
	// A second click on a call that is still joining is not a busy line.
	const joiningCallId = useRef<string | null>(null);
	const joinCall = (item: NotificationFeedItem) => {
		const callId = item.params?.callId;
		if (callId && joiningCallId.current === callId) return true;
		return joinNotificationCall(
			item,
			Boolean(sessionsContext?.ready),
			isGroupCallRoom,
			(outcome) => {
				if (joiningCallId.current === callId)
					joiningCallId.current = null;
				if (outcome === 'joined') return;
				if (outcome === 'ended') {
					openConversation(item);
					return;
				}
				addNotification({
					notificationType: NOTIFICATION_TYPE_ERROR,
					title: translate('notification.error'),
					text: translate('videoCall.timeline.joinFailed'),
					closeable: true,
					announce: 'alert',
					timeout: 10000
				});
			},
			() =>
				openConversation(
					item,
					translate('videoCall.timeline.joinFailed')
				),
			(startedCallId) => {
				joiningCallId.current = startedCallId;
			}
		);
	};

	// FE#1952: "Beitreten" on a knock takes the counsellor into the call of
	// its conversation, and the conversation opens with it. Only the explicit
	// join action calls this (#2226, Dev 2026-12-03): a press on the card
	// itself previews and never asks for camera or microphone.
	// Only `false` for every entry that is no knock.
	const openKnock = (item: NotificationFeedItem): boolean => {
		const target = getEventDescriptor(item.eventType).resolveActionTarget(
			item.params || {}
		);
		if (target.kind !== 'callRoom') return false;
		const entered = enterKnockCall(target, {
			start: startRoomCall,
			currentCall: () => callManager.getCurrentCall(),
			// #2790: a knock call is a 1:1 call; video only where allowed.
			videoAllowed: guestLinkCallIsVideo(true, tenantSettings),
			// #2170: the call is called what the direct link was called.
			roomNameFor: (roomId) =>
				directLinkCallName(
					sessions?.find(
						(listItem) => listItem.session?.matrixRoomId === roomId
					)?.session
				)
		});
		if (!entered && target.roomId) {
			// In a call elsewhere: "Beitreten" opens the conversation only, so
			// say why the call did not start.
			addNotification({
				notificationType: NOTIFICATION_TYPE_INFO,
				title: translate('notification.info'),
				text: translate('videoCall.timeline.joinFailed'),
				closeable: true,
				timeout: 10000
			});
		}
		navigate(getNotificationActionPath(item) || getDefaultSessionsPath());
		return true;
	};

	// #2226: open the conversation an entry belongs to without joining. A
	// join-kind call card has no path of its own, so it resolves its
	// conversation like an ended call does instead of the list root.
	const openConversationOnly = (item: NotificationFeedItem) => {
		if (leadsToCalendar(item)) {
			navigate(CALENDAR_PATH);
			return;
		}
		if (isJoinCallEntry(item)) {
			openConversation(item, translate('videoCall.timeline.joinFailed'));
			return;
		}
		openActivityConversation(item);
	};

	const markOpenedNotificationRead = (item: NotificationFeedItem) => {
		if (shouldMarkActivityEventReadOnOpen(item)) {
			markNotificationAsRead(item.id);
		}
	};

	// A card (and "Next notification") opens; it never starts a call (camera,
	// microphone) behind the counsellor's back. Joining is "Beitreten".
	const openNotification = (item: (typeof notificationFeed)[number]) => {
		markOpenedNotificationRead(item);
		const statusPage = resolveStatusPageAction(item);
		if (isSinglePane && statusPage.linksToStatusPage) {
			if (statusPage.url) {
				openStatusPage(statusPage.url);
			}
			return;
		}
		// An add-on's own buttons have no default among them: on a phone the
		// tap shows them on the card instead of opening anything.
		if (isSinglePane && addonActionsOf(item).length > 0) {
			selectNotification(item.id);
			return;
		}
		if (isSinglePane) {
			// #2226 (Frank, 2026-11-12): a tap on a phone opens the
			// conversation, like selecting the card on a desktop; it never
			// starts a call. Joining happens in the conversation itself.
			openConversationOnly(item);
			return;
		}
		selectNotification(item.id);
	};

	const handleOpenAction = () => {
		if (!selectedNotification) return;
		markOpenedNotificationRead(selectedNotification);
		if (selectedLinksToStatusPage) {
			if (selectedStatusPageUrl) {
				openStatusPage(selectedStatusPageUrl);
			}
			return;
		}
		if (leadsToCalendar(selectedNotification)) {
			navigate(CALENDAR_PATH);
			return;
		}
		if (nextUnreadId) {
			selectNotification(nextUnreadId);
		}
		if (openKnock(selectedNotification)) return;
		if (joinCall(selectedNotification)) return;
		openActivityConversation(selectedNotification);
	};

	// Only navigates; the add-on reads the params when its app opens.
	const handleAddonAction = (path: string) => {
		if (!selectedNotification) return;
		markOpenedNotificationRead(selectedNotification);
		if (nextUnreadId) {
			selectNotification(nextUnreadId);
		}
		navigate(toNonEmbeddedPath(path) ?? path);
	};

	const renderAddonActions = (className: string) =>
		selectedAddonActions.map((action, index) => (
			<button
				key={`${index}:${action.path}`}
				type="button"
				className={`${className}${index > 0 ? ` ${className}--secondary` : ''}`}
				data-cy="activity-addon-action"
				onClick={() => handleAddonAction(action.path)}
			>
				{localizedText(action.label, i18n.language)}
			</button>
		));

	const handleOpenCalendar = () => {
		if (!selectedNotification) return;
		markNotificationAsRead(selectedNotification.id);
		navigate(CALENDAR_PATH);
	};

	// #2226: "Open the conversation to reply" in the preview opens the chat
	// only. It never knocks or joins; the event bar's button does that.
	const handleOpenConversation = () => {
		if (!selectedNotification) return;
		markOpenedNotificationRead(selectedNotification);
		if (nextUnreadId) {
			selectNotification(nextUnreadId);
		}
		openConversationOnly(selectedNotification);
	};

	const handleNextNotification = () => {
		if (nextUnreadId) {
			const nextItem = filteredFeed.find(
				(item) => item.id === nextUnreadId
			);
			if (nextItem) {
				openNotification(nextItem);
			}
		}
	};

	const SelectedIcon = selectedDisplay
		? getEventIcon(selectedDisplay.descriptor.icon)
		: null;
	// #847 / #1824: the conversation behind the selected card, rendered from
	// the app's own Matrix client (no embeddedNotifications iframe, whose
	// session view registered an active view and suppressed the Timeline's
	// own message events), with D1 and D2 (useTimelineConversation).
	const conversation = useTimelineConversation({
		event: showEmbeddedChat ? selectedNotification : null,

		feed: notificationFeed,
		unreadOnly,
		markRead: markNotificationAsRead
	});
	// #2226 (review): a call or appointment entry whose conversation the
	// preview would hide (room not joined, group not started, curtained)
	// keeps its detail view — the entry's text and "Next notification" —
	// instead of a blank read-only notice. Message entries keep the notice.
	// #2924: `conversation.preview` is held per card while a refresh re-runs
	// the lookups, so a settled detail view does not drop into the
	// conversation pane and back.
	const callEntryPreviewHidden = Boolean(
		showEventBar && conversation.preview?.hidesContentSettled
	);
	const showConversationPane = showEmbeddedChat && !callEntryPreviewHidden;
	// 2026-11-16: a hidden conversation says why, instead of a bare card. The
	// case of someone else ("sessionUnknown") cannot be opened either: "Open
	// chat" led to a not-found view, so the entry offers no Open there.
	const hiddenReason = callEntryPreviewHidden
		? (conversation.preview?.capabilities.readOnlyReason ?? null)
		: null;
	const hiddenConversationHint = !hiddenReason
		? null
		: hiddenReason === 'curtained'
			? 'notifications.center.preview.curtained'
			: hiddenReason === 'notJoined'
				? 'notifications.center.preview.hiddenNotJoined'
				: 'notifications.center.preview.hiddenNotYours';
	const canOpenShown = canOpenSelected && hiddenReason !== 'sessionUnknown';
	// FE#2545: the newest entry besides the shown one and the drafts, where
	// the Zeitstrahl practice tour opens a second conversation.
	const otherEntryId =
		filteredFeed.find(
			(item) =>
				item.id !== activeNotificationId && !isTimelineDraftId(item.id)
		)?.id ?? null;

	if (notificationFeed.length === 0) {
		if (isSinglePane) {
			return (
				<div
					className="notificationsCenter notificationsCenter--empty"
					data-tour-target="timeline-page"
				>
					<ActivityTimelineEmptyState />
				</div>
			);
		}
		// Desktop: the same two panes as Conversations, with the white
		// divider that only an empty page shows (Frank, 2026-11-16).
		return (
			<div
				className="notificationsCenter notificationsCenter--emptySplit"
				data-tour-target="timeline-page"
			>
				<div
					className="notificationsCenter__listColumn"
					style={{ width: `${listWidth}px` }}
				>
					{!isIconRail && (
						<ActivityTimelineEmptyState variant="conversation-history" />
					)}
					<ResizableHandle
						currentWidth={listWidth}
						onResize={handleListResize}
						minWidth={STAGE_LAYOUT.RAIL_WIDTH}
						ariaLabel={translate('notifications.center.title')}
						maxWidth={TIMELINE_MAX_WIDTH}
					/>
				</div>
				<div className="notificationsCenter__detail notificationsCenter__detail--empty">
					<EmptyState
						className="notificationsCenter__emptyDetailState"
						headline={translate('session.emptyAllCaughtUp')}
						variant="conversation-nothing-to-do"
					/>
				</div>
			</div>
		);
	}

	return (
		<div
			className={`notificationsCenter ${
				focusedPane === 'detail'
					? 'notificationsCenter--detailFocused'
					: ''
			}`}
			data-tour-target="timeline-page"
		>
			{messagePreviewSources.map((source) => (
				<MatrixActivityPreviewHydrator
					key={source.activityEventId}
					{...source}
					onPreviewChange={handlePreviewChange}
				/>
			))}
			<div
				className={`notificationsCenter__listColumn ${isIconRail ? 'notificationsCenter__listColumn--rail' : ''}`}
				style={{ width: isSplitView ? `${listWidth}px` : undefined }}
				onPointerDownCapture={() => setFocusedPane('list')}
				onFocusCapture={() => setFocusedPane('list')}
			>
				<div
					className="sessionsListToolbar notificationsCenter__toolbar"
					hidden={isIconRail}
					// No anchor while the icon rail hides the toolbar: the
					// tour would point at an invisible element.
					data-tour-target={
						isIconRail ? undefined : 'timeline-filters'
					}
				>
					<ListSearchField
						leading={
							<DisplayFilterButton
								label={displayFilterLabels.buttonLabel}
								customised={displayFilterCustomised}
								customisedLabel={
									displayFilterLabels.buttonCustomisedLabel
								}
								open={displayFilterOpen}
								controlsId={TIMELINE_DISPLAY_FILTER_DIALOG_ID}
								onClick={() => setDisplayFilterOpen(true)}
								compact
								data-cy="timeline-display-filter"
							/>
						}
						value={searchQuery}
						onChange={setSearchQuery}
						placeholder={translate(
							'notifications.center.searchPlaceholder'
						)}
						clearLabel={translate(
							'sessionList.toolbar.search.clear'
						)}
						menuLabel={translate(
							'sessionList.toolbar.search.toggle'
						)}
					/>
					{notificationFeed.length > 0 && (
						<FilterChipRow
							label={translate('notifications.center.title')}
							// "Nur Text" draws the small, dense filter boxes of
							// Gespräche, not full-size pills (Frank, 2026-11-17).
							className={
								chipPresentation.view === 'text'
									? 'filterChipRow--dense'
									: undefined
							}
						>
							{pillKinds.map((kind) => (
								<FilterChip
									key={kind.id}
									label={kind.label}
									icon={kind.icon!}
									assetIcon
									view={chipPresentation.view}
									count={kind.unreadCount}
									active={activeFamily === kind.id}
									onClick={() =>
										setActiveFamily((current) =>
											current === kind.id
												? null
												: (kind.id as TimelineKindId)
										)
									}
									data-cy={`timeline-chip-${kind.id}`}
									// The Zeitstrahl practice tour (FE#2545).
									tourTarget={
										kind.id === 'drafts'
											? 'timeline-chip-drafts'
											: undefined
									}
								/>
							))}
							<button
								type="button"
								aria-pressed={unreadOnly}
								className={[
									'sessionsListToolbar__chip',
									unreadOnly &&
										'sessionsListToolbar__chip--active',
									!unreadOnly &&
										chipPresentation.view === 'icons' &&
										'sessionsListToolbar__chip--iconOnly',
									chipPresentation.view === 'text' &&
										'sessionsListToolbar__chip--text',
									chipPresentation.view === 'labels' &&
										'sessionsListToolbar__chip--labelled'
								]
									.filter(Boolean)
									.join(' ')}
								onClick={() => setUnreadOnly((value) => !value)}
								title={translate(
									'notifications.center.unreadFilter'
								)}
								aria-label={translate(
									'notifications.center.unreadFilter'
								)}
							>
								{chipPresentation.view !== 'text' && (
									<MarkChatUnreadOutlinedIcon className="sessionsListToolbar__chipIconSvg" />
								)}
								<span
									className="sessionsListToolbar__chipLabel"
									aria-hidden={
										!unreadOnly &&
										chipPresentation.view === 'icons'
									}
								>
									{translate(
										'notifications.center.unreadFilter'
									)}
								</span>
							</button>
							{/* "@": only the entries that mention me (Frank,
							    2026-11-17). */}
							<button
								type="button"
								aria-pressed={mentionsOnly}
								className={[
									'sessionsListToolbar__chip',
									mentionsOnly &&
										'sessionsListToolbar__chip--active',
									!mentionsOnly &&
										chipPresentation.view === 'icons' &&
										'sessionsListToolbar__chip--iconOnly',
									chipPresentation.view === 'text' &&
										'sessionsListToolbar__chip--text',
									chipPresentation.view === 'labels' &&
										'sessionsListToolbar__chip--labelled'
								]
									.filter(Boolean)
									.join(' ')}
								onClick={() =>
									setMentionsOnly((value) => !value)
								}
								title={translate(
									'notifications.center.mentionsFilter'
								)}
								aria-label={translate(
									'notifications.center.mentionsFilter'
								)}
								data-cy="timeline-chip-mentions"
							>
								{chipPresentation.view !== 'text' && (
									<AlternateEmailIcon className="sessionsListToolbar__chipIconSvg" />
								)}
								<span
									className="sessionsListToolbar__chipLabel"
									aria-hidden={
										!mentionsOnly &&
										chipPresentation.view === 'icons'
									}
								>
									{translate(
										'notifications.center.mentionsFilter'
									)}
								</span>
							</button>
							<MarkAllReadButton
								hasUnread={hasUnreadActivity}
								busy={isMarkingAllRead || isClearingFeed}
								onClick={markAllNotificationsAsRead}
								label={translate(
									'notifications.center.markAllRead'
								)}
								tourTarget={
									isIconRail
										? undefined
										: 'timeline-mark-all-read'
								}
							/>
						</FilterChipRow>
					)}
				</div>
				<DisplayFilterDialog
					icon={
						<NavActivityIcon className="displayFilterDialog__heroIcon" />
					}
					id={TIMELINE_DISPLAY_FILTER_DIALOG_ID}
					open={displayFilterOpen}
					fullScreen={isSinglePane}
					onClose={() => setDisplayFilterOpen(false)}
					kinds={timelineKinds}
					email={displayFilterEmail}
					value={timelineFilter}
					canReset={timelineOverride !== null}
					canWrite={canEditDisplayFilter}
					readOnly={displayFilterReadOnly}
					onChange={(next) => {
						setTimelineOverride(next);
						setActiveFamily(
							(current) =>
								reconcileActiveKind(
									next,
									current
								) as TimelineFamilyFilter
						);
					}}
					onReset={() => {
						resetTimelineOverride();
						setActiveFamily(null);
					}}
					onOpenProfile={() => {
						setDisplayFilterOpen(false);
						navigate(NOTIFICATION_SETTINGS_PATH);
					}}
					labels={displayFilterLabels.dialogLabels}
				/>
				<div
					className={`notificationsCenter__list ${isIconRail ? 'sessionRailList' : ''}`}
					ref={listScrollRef}
				>
					{filteredFeed.length === 0 ? (
						<div className="notificationsCenter__empty">
							{translate('notifications.center.noResults')}
						</div>
					) : (
						filteredFeed.map((item, index) => {
							const isActive = activeNotificationId === item.id;
							// Same grouped-list contract as the conversation
							// sidebar: neighbours of the active card round the
							// corners facing it (--beforeActive/--afterActive).
							const activeIndex = filteredFeed.findIndex(
								(feedItem) =>
									feedItem.id === activeNotificationId
							);
							const isBeforeActive =
								activeIndex !== -1 && index === activeIndex - 1;
							const isAfterActive =
								activeIndex !== -1 && index === activeIndex + 1;
							const { descriptor, title, text } =
								describeActivityEvent(
									item,
									translate,
									i18n.language,
									appointmentStart(item)
								);
							const hydratedPreview = visiblePreview(item.id);
							const visibleText = hydratedPreview?.text || text;
							const Icon = hydratedPreview?.kind
								? MESSAGE_PREVIEW_ICONS[hydratedPreview.kind] ||
									getEventIcon(descriptor.icon)
								: getEventIcon(descriptor.icon);
							if (isIconRail) {
								return (
									<div
										key={item.id}
										data-notification-id={item.id}
									>
										<SessionRailPill
											name={title}
											avatar={
												<span className="notificationsCenter__railIcon">
													<Icon />
												</span>
											}
											marks={getSessionRailMarks({
												unread: !item.readAt
											})}
											markLabels={railMarkLabels}
											tooltips={{
												pill: {
													title,
													body: visibleText,
													meta: formatRelativeTime(
														item.createdAt,
														i18n.language
													)
												}
											}}
											active={isActive}
											aria-current={
												isActive ? 'true' : undefined
											}
											onClick={() =>
												openNotification(item)
											}
											data-cy="timeline-rail-pill"
										/>
									</div>
								);
							}
							return (
								<div
									key={item.id}
									data-notification-id={item.id}
									className={`notificationsCenter__listRow ${
										isActive
											? 'notificationsCenter__listRow--active'
											: ''
									} ${
										isActive &&
										canOpenShown &&
										selectedAddonActions.length === 0
											? 'notificationsCenter__listRow--withExpander'
											: ''
									} ${
										isActive &&
										selectedAddonActions.length > 0
											? 'notificationsCenter__listRow--withActions'
											: ''
									} ${
										isBeforeActive
											? 'notificationsCenter__listRow--beforeActive'
											: ''
									} ${
										isAfterActive
											? 'notificationsCenter__listRow--afterActive'
											: ''
									} ${
										index === filteredFeed.length - 1
											? 'notificationsCenter__listRow--last'
											: ''
									}`}
								>
									<button
										type="button"
										className={`notificationsCenter__card ${
											isActive
												? 'notificationsCenter__card--active'
												: ''
										}`}
										// FE#2545: the practice tour opens
										// another entry, then the draft.
										data-tour-target={
											isTimelineDraftId(item.id)
												? 'timeline-draft-entry'
												: item.id === otherEntryId
													? 'timeline-entry'
													: undefined
										}
										onClick={() => openNotification(item)}
									>
										<span className="notificationsCenter__cardIconColumn">
											{/* ADR-023: the row is the button; its icon is decoration. */}
											<span
												className="notificationsCenter__cardIcon"
												aria-hidden="true"
											>
												<Icon />
											</span>
											<span className="notificationsCenter__cardConnector" />
										</span>
										<span className="notificationsCenter__cardContent">
											<span className="notificationsCenter__cardTitleRow">
												<span className="notificationsCenter__cardTitle">
													{title}
												</span>
											</span>
											<span className="notificationsCenter__cardBodyRow">
												<span className="notificationsCenter__cardText">
													{visibleText}
												</span>
												{!isActive && (
													<span className="notificationsCenter__cardTime">
														{formatRelativeTime(
															item.createdAt,
															i18n.language
														)}
													</span>
												)}
											</span>
											{isActive && (
												<span className="notificationsCenter__cardTime notificationsCenter__cardTime--footer">
													{formatRelativeTime(
														item.createdAt,
														i18n.language
													)}
												</span>
											)}
										</span>
										{!item.readAt && (
											<span className="notificationsCenter__cardUnread" />
										)}
									</button>
									{isActive && (
										<span
											className="notificationsCenter__cardMenu"
											onClick={(event) =>
												event.stopPropagation()
											}
											onKeyDown={(event) =>
												event.stopPropagation()
											}
											role="presentation"
										>
											<button
												type="button"
												className="notificationsCenter__cardMenuButton"
												aria-label={translate(
													'notifications.center.cardMenu'
												)}
												onClick={(event) =>
													setCardMenuAnchor(
														event.currentTarget
													)
												}
											>
												<MenuVerticalIcon />
											</button>
										</span>
									)}
									{/* Design feedback 2026-07-12: the side pill on the
									    active card navigates straight into the event's
									    origin (Figma arrow affordance) — it no longer
									    toggles the preview, which is open by default
									    for chat events. */}
									{isActive &&
										selectedAddonActions.length > 0 && (
											<div className="notificationsCenter__cardActions">
												{renderAddonActions(
													'notificationsCenter__cardAction'
												)}
											</div>
										)}
									{isActive &&
										canOpenShown &&
										selectedAddonActions.length === 0 && (
											<button
												type="button"
												className="notificationsCenter__expander"
												aria-label={
													selectedLinksToStatusPage
														? `${selectedOpenLabel} ${translate('notifications.center.opensInNewTab')}`
														: isAddonNotification(
																	item
															  )
															? addonOpenLabel(
																	item
																)
															: item.actionLabel ||
																translate(
																	joinsFromAction(
																		item
																	)
																		? 'notifications.center.join'
																		: 'notifications.center.open'
																)
												}
												onClick={handleOpenAction}
											>
												<JumpIcon
													aria-hidden="true"
													data-icon="jump"
												/>
											</button>
										)}
								</div>
							);
						})
					)}
					{notificationFeed.length > 0 &&
						(hasOlderNotifications || olderNotificationsError) && (
							<div className="notificationsCenter__pagination">
								{olderNotificationsError ? (
									<>
										<span
											role="alert"
											className={
												isIconRail
													? 'notificationsCenter__visuallyHidden'
													: undefined
											}
										>
											{translate(
												'notifications.center.olderError'
											)}
										</span>
										<button
											type="button"
											disabled={
												isLoadingOlderNotifications
											}
											aria-label={translate(
												'notifications.center.retryOlder'
											)}
											title={translate(
												'notifications.center.retryOlder'
											)}
											onClick={() =>
												void loadOlderNotifications()
											}
										>
											{isIconRail ? (
												<LoadOlderIcon aria-hidden="true" />
											) : (
												translate(
													'notifications.center.retryOlder'
												)
											)}
										</button>
									</>
								) : hasOlderNotifications ? (
									<button
										type="button"
										disabled={isLoadingOlderNotifications}
										aria-label={translate(
											isLoadingOlderNotifications
												? 'notifications.center.loadingOlder'
												: 'notifications.center.loadOlder'
										)}
										title={translate(
											'notifications.center.loadOlder'
										)}
										onClick={() =>
											void loadOlderNotifications()
										}
									>
										{isIconRail ? (
											<LoadOlderIcon aria-hidden="true" />
										) : (
											translate(
												isLoadingOlderNotifications
													? 'notifications.center.loadingOlder'
													: 'notifications.center.loadOlder'
											)
										)}
									</button>
								) : null}
							</div>
						)}
				</div>
				<Menu
					anchorEl={cardMenuAnchor}
					open={Boolean(cardMenuAnchor)}
					onClose={() => setCardMenuAnchor(null)}
					anchorOrigin={{
						vertical: 'bottom',
						horizontal: 'right'
					}}
					transformOrigin={{ vertical: 'top', horizontal: 'right' }}
				>
					{canOpenShown && (
						<MenuItem
							onClick={() => {
								setCardMenuAnchor(null);
								handleOpenAction();
							}}
						>
							{selectedOpenLabel}
						</MenuItem>
					)}
					{canShowChatPreview && !callEntryPreviewHidden && (
						<MenuItem
							onClick={() => {
								toggleConversation();
								setCardMenuAnchor(null);
							}}
						>
							{translate(
								showEmbeddedChat
									? 'notifications.center.showDetails'
									: 'notifications.center.showPreview'
							)}
						</MenuItem>
					)}
					<MenuItem
						onClick={() => {
							if (selectedNotification) {
								markNotificationAsRead(selectedNotification.id);
							}
							setCardMenuAnchor(null);
						}}
					>
						{translate('notifications.center.markRead')}
					</MenuItem>
					<MenuItem
						disabled={isMarkingAllRead || isClearingFeed}
						aria-busy={isMarkingAllRead || isClearingFeed}
						onClick={() => {
							markAllNotificationsAsRead();
							setCardMenuAnchor(null);
						}}
					>
						{translate('notifications.center.markAllRead')}
					</MenuItem>
				</Menu>
				{isSplitView && (
					<ResizableHandle
						currentWidth={listWidth}
						onResize={handleListResize}
						scrollTargetRef={listScrollRef}
						minWidth={STAGE_LAYOUT.RAIL_WIDTH}
						ariaLabel={translate('notifications.center.title')}
						maxWidth={TIMELINE_MAX_WIDTH}
					/>
				)}
			</div>
			<div
				className="notificationsCenter__detail"
				onPointerDownCapture={() => setFocusedPane('detail')}
				onFocusCapture={() => setFocusedPane('detail')}
			>
				<div
					className={`notificationsCenter__detailCard ${
						showConversationPane
							? 'notificationsCenter__detailCard--embedded'
							: ''
					}`}
				>
					{!selectedNotification ? (
						<div className="notificationsCenter__emptyDetail">
							{translate('notifications.center.emptyDetail')}
						</div>
					) : showConversationPane ? (
						<>
							{showEventBar && (
								<ActivityEventBar
									icon={SelectedIcon}
									title={selectedDisplay?.title ?? ''}
									time={formatAbsoluteTime(
										selectedNotification.createdAt,
										i18n.language
									)}
									actionLabel={
										canOpenSelected
											? selectedOpenLabel
											: null
									}
									onAction={handleOpenAction}
									secondaryLabel={
										selectedIsAppointment && !opensCalendar
											? translate(
													'notifications.center.openCalendar'
												)
											: null
									}
									secondaryIcon={
										<CalendarMonthOutlinedIcon aria-hidden="true" />
									}
									onSecondary={handleOpenCalendar}
								/>
							)}
							<ConversationPreview
								roomId={conversation.roomId}
								threadRootId={
									conversation.preview?.threadRootId
								}
								access={conversation.preview ?? undefined}
								latchKey={conversation.latchKey}
								openedThreadRootId={
									conversation.openedThreadRootId
								}
								onShownThreadChange={
									conversation.setOpenedThreadRootId
								}
								conversationPath={
									selectedNotification
										? // #2226: a joinable call has no open
											// path; its drafts belong to the
											// conversation, not to Activity.
											(getNotificationActionPath(
												selectedNotification
											) ??
											toNonEmbeddedPath(
												resolveEndedCallConversationPath(
													selectedNotification,
													getDefaultSessionsPath()
												)
											))
										: null
								}
								onConversationRead={
									conversation.onConversationRead
								}
								onOpenConversation={handleOpenConversation}
							/>
						</>
					) : (
						<div className="notificationsCenter__detailBody">
							<div className="notificationsCenter__detailHeader">
								{SelectedIcon && (
									<span className="notificationsCenter__detailIcon">
										<SelectedIcon />
									</span>
								)}
								<h2 className="notificationsCenter__detailTitle">
									{selectedDisplay?.title}
								</h2>
							</div>
							<p className="notificationsCenter__detailText">
								{selectedDisplay?.text}
							</p>
							{/* #845: the pane never showed WHEN the event
							    happened; waiting-room events phrase it as
							    "waiting since" so the queue age is obvious. */}
							<p className="notificationsCenter__detailTimestamp">
								{selectedNotification?.eventType ===
								'waiting_room.client.joined'
									? translate(
											'notifications.center.waitingSince',
											{
												...formatClockParts(
													selectedNotification.createdAt,
													i18n.language
												)
											}
										)
									: formatAbsoluteTime(
											selectedNotification.createdAt,
											i18n.language
										)}
							</p>
							{hiddenConversationHint && (
								<p
									className="notificationsCenter__detailHint"
									data-cy="activity-conversation-hidden"
								>
									{translate(hiddenConversationHint)}
								</p>
							)}
							{showConsentDetail && (
								<TimelineConsentActions
									key={JSON.stringify([
										userData.userId,
										selectedNotification.id,
										selectedSessionNumericId,
										selectedCaseHandoverRequestNumericId
									])}
									accountId={userData.userId}
									sessionId={selectedSessionNumericId}
									requestId={
										selectedCaseHandoverRequestNumericId
									}
									pendingDecisions={
										pendingConsentDecisions.current
									}
									onConfirmed={() => {
										markNotificationAsRead(
											selectedNotification.id
										);
										refreshNotificationFeed();
									}}
								/>
							)}
							<div className="notificationsCenter__detailActions">
								{selectedLinksToStatusPage ? (
									selectedStatusPageUrl && (
										<a
											className="notificationsCenter__openButton"
											href={selectedStatusPageUrl}
											target="_blank"
											rel="noopener noreferrer"
											onClick={() =>
												markNotificationAsRead(
													selectedNotification.id
												)
											}
										>
											<OpenInNewIcon aria-hidden="true" />
											{selectedOpenLabel}
											<span className="sr-only">
												{' '}
												{translate(
													'notifications.center.opensInNewTab'
												)}
											</span>
										</a>
									)
								) : (
									<>
										{/* #2275 review: an appointment
										    whose conversation stays hidden
										    keeps its way to the calendar,
										    even where Open is withheld
										    (sessionUnknown). */}
										{selectedIsAppointment &&
											!opensCalendar && (
												<button
													type="button"
													className="notificationsCenter__openButton notificationsCenter__openButton--secondary"
													data-cy="activity-detail-calendar"
													onClick={handleOpenCalendar}
												>
													<CalendarMonthOutlinedIcon aria-hidden="true" />
													{translate(
														'notifications.center.openCalendar'
													)}
												</button>
											)}
										{selectedAddonActions.length > 0
											? renderAddonActions(
													'notificationsCenter__openButton'
												)
											: canOpenShown && (
													<button
														type="button"
														className="notificationsCenter__openButton"
														data-tour-target="timeline-open-action"
														onClick={
															handleOpenAction
														}
													>
														{opensCalendar ? (
															<CalendarMonthOutlinedIcon />
														) : (
															<JumpIcon
																aria-hidden="true"
																data-icon="jump"
															/>
														)}
														{selectedOpenLabel}
													</button>
												)}
									</>
								)}
								<button
									type="button"
									className="notificationsCenter__nextButton"
									onClick={handleNextNotification}
									disabled={!nextUnreadId}
								>
									{translate('notifications.center.next')}
								</button>
							</div>
						</div>
					)}
				</div>
			</div>
		</div>
	);
};
