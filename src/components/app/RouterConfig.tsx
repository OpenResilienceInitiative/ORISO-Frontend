import { isDesktop } from 'react-device-detect';
import { SessionsListWrapper } from '../sessionsList/SessionsListWrapper';
import {
	SESSION_LIST_TYPES,
	SESSION_TYPE_ARCHIVED,
	SESSION_TYPE_ENQUIRY,
	SESSION_TYPE_GROUP,
	SESSION_TYPE_SESSION
} from '../session/sessionHelpers';
import { AskerInfo } from '../askerInfo/AskerInfo';
import { DirectLinksMoved } from '../directLinks/DirectLinksMoved';
import { Profile } from '../profile/Profile';
import { SessionViewEmpty } from '../session/SessionViewEmpty';
import { CreateConversationView } from '../conversationCreate/CreateConversationView';
import { GroupChatInfo } from '../groupChat/GroupChatInfo';
import { DeletedAskerSessionView } from '../deletedAskerSession/DeletedAskerSessionView';
import { DELETED_ASKER_ROUTE } from '../sessionsList/deletedAskerPath';
import {
	ASKER_GROUP_CHAT_ROUTE,
	CONSULTANT_GROUP_CHAT_ROUTE
} from '../groupChat/consultantGroupChatPath';
import { AUTHORITIES, hasUserAuthority } from '../../globalState';
import { AppConfigInterface } from '../../globalState/interfaces';
import { ReactComponent as OverviewIconOutline } from '../../resources/img/icons/overview_outline.svg';
import { ReactComponent as OverviewIconFilled } from '../../resources/img/icons/overview_filled.svg';
import { ReactComponent as ToolsIconOutline } from '../../resources/img/icons/tools_outline.svg';
import { ReactComponent as ToolsIconFilled } from '../../resources/img/icons/tools_filled.svg';
import { ReactComponent as CalendarIconOutline } from '../../resources/img/icons/calendar_outline.svg';
import { ReactComponent as CalendarIconFilled } from '../../resources/img/icons/calendar_filled.svg';
// "My profile" is a single person for every role — asker and counsellor alike.
// The rail previously used an inlined `supervised_user_circle` glyph (an adult
// with a supervised child), which reads as a parent/child relationship and is
// wrong for a counsellor profile (#981). These are the design-system assets
// that all sibling rail items already use.
import { ReactComponent as ProfileIconOutline } from '../../resources/img/icons/profil_outline.svg';
import { ReactComponent as ProfileIconFilled } from '../../resources/img/icons/profil_filled.svg';
import { ReactComponent as NavCounsellorRequestIcon } from '../../resources/img/icons/navigation/counsellor_request_400.svg';
import { ReactComponent as NavCounsellorRequestIconFilled } from '../../resources/img/icons/navigation/counsellor_request_filled.svg';
import { ASKER_SESSION_DETAIL_PATH, CREATE_CHAT_PATH } from './routePaths';
import {
	NavChatsIcon,
	NavChatsIconHover,
	NavChatsIconFilled,
	NavActivityIcon,
	NavActivityIconHover,
	NavActivityIconFilled
} from './navigationSidebarIcons';
import { ToolsList } from '../tools/ToolsList';
import { OverviewPage } from '../../containers/overview/overview';
import { NotificationsCenter } from '../notificationsCenter/NotificationsCenter';
import { DraftsCenter } from '../draftsCenter/DraftsCenter';
import { lazyWithReload } from '../../utils/chunkLoadRecovery';
import {
	loadCalendarPage,
	loadGroupEntryRoom,
	loadSessionView,
	loadWriteEnquiry
} from './appChunks';

const GroupEntryRoom = lazyWithReload(loadGroupEntryRoom);
const SessionView = lazyWithReload(loadSessionView);
const WriteEnquiry = lazyWithReload(loadWriteEnquiry);
const CalendarPageWired = lazyWithReload(loadCalendarPage);

/**
 * "Meine Termine" is the calendar of ADR-032 (FE#1050): every counsellor has
 * one, an advice seeker once a counsellor is assigned. It no longer depends
 * on the cal.com flag `appointmentFeatureEnabled`.
 */
const showAppointmentsMenuItem = (userData, hasAssignedConsultant) =>
	hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
	(hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		hasAssignedConsultant);

const showToolsMenuItem = (userData, consultingTypes, sessionsData, hasTools) =>
	hasTools;

const appointmentRoutes = [
	{
		path: '/booking/events',
		exact: false,
		component: CalendarPageWired
	}
];

const toolsRoutes = [
	{
		path: '/tools',
		component: ToolsList
	}
];

const overviewRoute = (settings: AppConfigInterface) => ({
	condition: () => settings.useOverviewPage && isDesktop,
	to: '/overview',
	icon: OverviewIconOutline,
	iconFilled: OverviewIconFilled,
	navSlot: 'row' as const,
	titleKeys: {
		large: 'navigation.overview'
	}
});

/* Without the app shell: the group's waiting room stands on the same stage
   the person registered on (Frank, 2026-09-04). It is the client's room:
   `usePendingGroupChatJoin` sends a counsellor who follows a `?gcid=` link to
   the group in her own session view instead (#1499). The route stays in the
   counsellor config only so an old link reaching it can forward her there. */
const groupEntryPlainRoutes = [
	{
		path: '/groups/:chatId/entry',
		component: GroupEntryRoom
	}
];

export const RouterConfigUser = (
	_settings: AppConfigInterface,
	hasAssignedConsultant: boolean
): any => {
	return {
		plainRoutes: groupEntryPlainRoutes,
		navigation: [
			{
				to: '/sessions/user/view',
				icon: NavChatsIcon,
				iconHover: NavChatsIconHover,
				iconFilled: NavChatsIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.consultant.enquiries',
					small: 'navigation.consultant.enquiries',
					// #2744: on the phone the chat icon reads "Gespräch", as
					// for counsellors.
					mobile: 'navigation.consultant.sessions.nav'
				}
			},
			{
				condition: (userData) => {
					return !hasUserAuthority(
						AUTHORITIES.ASKER_DEFAULT,
						userData
					);
				},
				to: '/notifications',
				icon: NavActivityIcon,
				iconHover: NavActivityIconHover,
				iconFilled: NavActivityIconFilled,
				navSlot: 'tile' as const,
				titleKeys: {
					large: 'navigation.activity'
				}
			},
			{
				condition: (userData) =>
					showAppointmentsMenuItem(userData, hasAssignedConsultant),
				to: '/booking/events',
				icon: CalendarIconOutline,
				iconFilled: CalendarIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.booking.events',
					// #2744: the phone bar keeps every label whole.
					mobile: 'navigation.booking.eventsShort'
				}
			},
			{
				// Invite guests used to mint Anonymous-<ts> handles; this item
				// was hidden for that prefix. Guests now get animal User-IDs,
				// so the rail item is always shown. Do not restore a username
				// prefix check — anonymity is an authority, not a label.
				to: '/profile',
				icon: ProfileIconOutline,
				iconHover: ProfileIconOutline,
				iconFilled: ProfileIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.myProfile'
				}
			},
			{
				condition: showToolsMenuItem,
				to: '/tools',
				icon: ToolsIconOutline,
				iconFilled: ToolsIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.tools'
				}
			}
		],
		listRoutes: [
			{
				path: '/sessions/user/view/write/:sessionId?',
				component: SessionsListWrapper,
				exact: false,
				sessionTypes: [
					SESSION_TYPE_SESSION,
					SESSION_TYPE_ARCHIVED,
					SESSION_TYPE_GROUP,
					SESSION_TYPE_ENQUIRY
				]
			},
			{
				path: '/sessions/user/view/:groupId?/:sessionId?',
				component: SessionsListWrapper,
				exact: false,
				sessionTypes: [
					SESSION_TYPE_SESSION,
					SESSION_TYPE_ARCHIVED,
					SESSION_TYPE_GROUP,
					SESSION_TYPE_ENQUIRY
				]
			}
		],
		detailRoutes: [
			{
				path: '/sessions/user/view/write/:sessionId?',
				component: WriteEnquiry,
				type: SESSION_LIST_TYPES.ENQUIRY
			},
			// Sessions that have no group id yet (enquiry not started)
			{
				path: ASKER_SESSION_DETAIL_PATH,
				component: SessionView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			{
				path: ASKER_GROUP_CHAT_ROUTE,
				component: SessionView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			// Sessions addressed by their Matrix group id
			{
				path: '/sessions/user/view/:groupId/:sessionId',
				component: SessionView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			{
				path: '/sessions/user/view/',
				component: SessionViewEmpty,
				type: SESSION_LIST_TYPES.MY_SESSION
			}
		],
		dialogRoutes: [
			{
				path: '/sessions/user/view/:groupId/:sessionId/groupChatInfo',
				component: GroupChatInfo,
				type: SESSION_LIST_TYPES.MY_SESSION
			}
		],
		profileRoutes: [
			{
				// Frank (11 Dec, #2934): advice seekers have no activity feed.
				// Without the route a typed URL falls to the catch-all, which
				// opens their chats.
				condition: (userData) =>
					!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData),
				path: '/notifications',
				exact: true,
				component: NotificationsCenter
			},
			{
				path: '/drafts',
				exact: true,
				component: DraftsCenter
			},
			{
				path: '/profile',
				exact: false,
				component: Profile
			}
		],
		appointmentRoutes,
		toolsRoutes
	};
};

export const RouterConfigConsultant = (settings: AppConfigInterface): any => {
	return {
		plainRoutes: groupEntryPlainRoutes,
		navigation: [
			overviewRoute(settings),
			{
				to: '/sessions/consultant/sessionPreview',
				icon: NavCounsellorRequestIcon,
				iconHover: NavCounsellorRequestIcon,
				iconFilled: NavCounsellorRequestIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.consultant.enquiries'
				}
			},
			{
				to: '/sessions/consultant/sessionView',
				icon: NavChatsIcon,
				iconHover: NavChatsIconHover,
				iconFilled: NavChatsIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.consultant.sessions.nav',
					small: 'navigation.consultant.sessions.small'
				}
			},
			{
				to: '/notifications',
				icon: NavActivityIcon,
				iconHover: NavActivityIconHover,
				iconFilled: NavActivityIconFilled,
				navSlot: 'tile' as const,
				titleKeys: {
					large: 'navigation.activity'
				}
			},
			// Frank 2026-11-25: "Meine Termine" sits directly below "Zeitstrahl".
			// Drafts moved into the individual sections — it is no longer a
			// top-level rail item (Frank feedback 2026-07-19). The `/drafts`
			// route + DraftsCenter page below remain reachable from sections.
			// "Meine Termine" is a daily work area, so it comes before the
			// less frequent "Mein Profil" (#2328).
			{
				condition: showAppointmentsMenuItem,
				to: '/booking/events',
				icon: CalendarIconOutline,
				iconFilled: CalendarIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.booking.events',
					// #2744: the phone bar keeps every label whole.
					mobile: 'navigation.booking.eventsShort'
				}
			},
			{
				to: '/profile',
				icon: ProfileIconOutline,
				iconHover: ProfileIconOutline,
				iconFilled: ProfileIconFilled,
				navSlot: 'row' as const,
				titleKeys: {
					large: 'navigation.myProfile'
				}
			}
		],
		listRoutes: [
			{
				path: '/sessions/consultant/sessionPreview/:groupId?/:sessionId?',
				component: SessionsListWrapper,
				sessionTypes: [SESSION_TYPE_ENQUIRY],
				type: SESSION_LIST_TYPES.ENQUIRY,
				exact: false
			},
			{
				path: '/sessions/consultant/sessionView/:groupId?/:sessionId?',
				component: SessionsListWrapper,
				sessionTypes: [
					SESSION_TYPE_SESSION,
					SESSION_TYPE_ARCHIVED,
					SESSION_TYPE_GROUP
				],
				type: SESSION_LIST_TYPES.MY_SESSION,
				exact: false
			}
		],
		detailRoutes: [
			// Sessions that have no group id yet (enquiry not started)
			{
				path: '/sessions/consultant/sessionPreview/session/:sessionId',
				component: SessionView,
				type: SESSION_LIST_TYPES.ENQUIRY
			},
			{
				path: '/sessions/consultant/sessionView/session/:sessionId',
				component: SessionView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			{
				path: CONSULTANT_GROUP_CHAT_ROUTE,
				component: SessionView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			// #1159: the notice of a deleted advice-seeker chat
			{
				path: DELETED_ASKER_ROUTE,
				component: DeletedAskerSessionView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			// Sessions addressed by their Matrix group id
			{
				path: '/sessions/consultant/sessionPreview/:groupId/:sessionId',
				component: SessionView,
				type: SESSION_LIST_TYPES.ENQUIRY
			},
			{
				path: '/sessions/consultant/sessionView/:groupId/:sessionId/',
				component: SessionView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			{
				path: '/sessions/consultant/sessionPreview/',
				component: SessionViewEmpty,
				type: SESSION_LIST_TYPES.ENQUIRY
			},
			{
				path: '/sessions/consultant/sessionView/',
				component: SessionViewEmpty,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			{
				path: CREATE_CHAT_PATH,
				component: CreateConversationView,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			{
				path: '/sessions/consultant/sessionView/:groupId/:sessionId/editGroupChat',
				component: CreateConversationView,
				type: SESSION_LIST_TYPES.MY_SESSION
			}
		],
		userProfileRoutes: [
			// Sessions that have no group id yet (enquiry not started)
			{
				path: '/sessions/consultant/sessionPreview/session/:sessionId/userProfile',
				component: AskerInfo,
				type: SESSION_LIST_TYPES.ENQUIRY
			},
			{
				path: '/sessions/consultant/sessionView/session/:sessionId/userProfile',
				component: AskerInfo,
				type: SESSION_LIST_TYPES.MY_SESSION
			},
			// Sessions addressed by their Matrix group id
			{
				path: '/sessions/consultant/sessionPreview/:groupId/:sessionId/userProfile',
				component: AskerInfo,
				type: SESSION_LIST_TYPES.ENQUIRY
			},
			{
				path: '/sessions/consultant/sessionView/:groupId/:sessionId/userProfile',
				component: AskerInfo,
				type: SESSION_LIST_TYPES.MY_SESSION
			}
		],
		dialogRoutes: [
			{
				path: '/sessions/consultant/sessionView/:groupId/:sessionId/groupChatInfo',
				component: GroupChatInfo,
				type: SESSION_LIST_TYPES.MY_SESSION
			}
		],
		profileRoutes: [
			{
				path: '/notifications',
				exact: true,
				component: NotificationsCenter
			},
			{
				path: '/drafts',
				exact: true,
				component: DraftsCenter
			},
			{
				path: '/overview',
				component: OverviewPage
			},
			{
				// *19 (2026-11-17): the direct links live in the calendar
				// list now; old bookmarks land there.
				path: '/direct-links',
				exact: true,
				component: DirectLinksMoved
			},
			{
				path: '/profile',
				exact: false,
				component: Profile
			}
		],
		appointmentRoutes,
		toolsRoutes
	};
};
