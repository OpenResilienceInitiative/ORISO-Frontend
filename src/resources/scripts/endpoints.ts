import { getApiBaseUrl } from './getApiBaseUrl';
import {
	getAgencyServiceOrigin,
	getConsultingTypeServiceOrigin,
	getKeycloakAuthPath,
	getKeycloakOrigin,
	getTenantServiceOrigin,
	getUserServiceOrigin
} from './runtimeConfig';

export const apiUrl = getApiBaseUrl();
const userServiceOrigin = getUserServiceOrigin(apiUrl);
export const tenantServiceOrigin = getTenantServiceOrigin(apiUrl);
const agencyServiceOrigin = getAgencyServiceOrigin(apiUrl);
const consultingTypeServiceOrigin = getConsultingTypeServiceOrigin(apiUrl);
const keycloakOrigin = getKeycloakOrigin(apiUrl);

export const endpoints = {
	accountInactivityActivity:
		userServiceOrigin + '/service/users/account-inactivity/activity',
	accountInvite: (token: string) =>
		userServiceOrigin +
		`/service/users/account-invites/${encodeURIComponent(token)}`,
	agencyConsultants: userServiceOrigin + '/service/users/consultants',
	/**
	 * ORISO-UserService#1049. Staff read every picture of their tenant;
	 * everyone else only a published one.
	 */
	consultantPicture: (consultantId: string, asStaff: boolean) =>
		userServiceOrigin +
		`/service/${asStaff ? 'useradmin' : 'users'}/consultants/${encodeURIComponent(consultantId)}/picture`,
	/** #2712: proposed, not in UserService yet (behind enableAppointmentDelegation). */
	appointmentDelegation:
		userServiceOrigin + '/service/users/consultants/appointment-delegation',
	// Journeys an advice seeker runs (ADR-036 part E, #2333); read without a login.
	journeys: userServiceOrigin + '/service/users/journeys',
	agencyServiceBase: agencyServiceOrigin + '/service/agencies',
	agencyDepartmentLegal: (agencyId: number, topicId: number) =>
		agencyServiceOrigin +
		`/service/agencies/${agencyId}/topics/${topicId}/legal`,
	agencyTopics: agencyServiceOrigin + '/service/agencies/topics',
	// Topic ids with at least one active agency, read without a login (FE#2926).
	agencyTopicsAvailable:
		agencyServiceOrigin + '/service/agencies/topics/available',
	agenciesByTenant: agencyServiceOrigin + '/service/agencies/by-tenant',
	additionalEnquiry: userServiceOrigin + '/service/users/askers/session/new',
	addonRegistry: apiUrl + '/service/addons/registry',
	addonCalendar: apiUrl + '/service/addons/calendar',
	addonRegistration: apiUrl + '/service/addons/public/registration',
	appointmentBase: apiUrl + '/service/appointments/sessions',
	appointmentBaseNew: (sessionId: number) =>
		apiUrl + `/service/appointments/sessions/${sessionId}/enquiry/new`,
	appointmentServiceBase: apiUrl + '/service/agency/',
	askerSessions: userServiceOrigin + '/service/users/sessions/askers',
	askerSessionsBase: userServiceOrigin + '/service/users/askers/sessions',
	banUser: (matrixUserId, chatId) =>
		userServiceOrigin +
		`/service/users/${encodeURIComponent(matrixUserId)}/chat/${chatId}/ban`,
	budibaseTools: (userId: string) =>
		apiUrl + `/service/counselingtoolsservice/tools/${userId}`,
	chatRoom: userServiceOrigin + '/service/users/chat/room',
	anonymousEnquiryDetails: (sessionId: number | string) =>
		userServiceOrigin + `/service/conversations/anonymous/${sessionId}`,
	acceptAnonymousEnquiry: (sessionId: number | string) =>
		userServiceOrigin +
		`/service/conversations/askers/anonymous/${sessionId}/accept`,
	finishAnonymousConversation: (sessionId: number | string) =>
		userServiceOrigin +
		`/service/conversations/anonymous/${sessionId}/finish`,
	anonymousConsultantAvailability:
		userServiceOrigin + '/service/conversations/anonymous/availability',
	consultantEnquiriesBase:
		userServiceOrigin + '/service/conversations/consultants/enquiries/',
	consultantLiveChatAvailability:
		userServiceOrigin + '/service/conversations/consultants/availability',
	consultantLiveChatAvailabilityHeartbeat:
		userServiceOrigin +
		'/service/conversations/consultants/availability/heartbeat',
	consultantSessions:
		userServiceOrigin + '/service/users/sessions/consultants?status=2&',
	consultantDeletedAskerSessions:
		userServiceOrigin +
		'/service/users/sessions/consultants/deleted-askers',
	/* Counsellor direct links (ORISO-UserService#1479). */
	directLinks: userServiceOrigin + '/service/users/directlinks',
	inviteLinksBase: userServiceOrigin + '/service/users/invitelinks/',
	ownCallKnocks: userServiceOrigin + '/service/users/call-knocks/mine/',
	/* A direct-link guest's own temporary account (ORISO-UserService#1486). */
	temporaryAccount: userServiceOrigin + '/service/users/temporary-account',
	liveChatConversion:
		userServiceOrigin + '/service/users/live-chat-account/conversion',
	consultantStatistics:
		userServiceOrigin + '/service/users/statistics/consultant',
	consultantsLanguages:
		userServiceOrigin + '/service/users/consultants/languages',
	caseHandoverBatch: userServiceOrigin + '/service/users/case-handover/batch',
	caseHandoverCandidates:
		userServiceOrigin + '/service/users/case-handover/candidates',
	caseHandoverReasons:
		userServiceOrigin + '/service/users/case-handover/reasons',
	consultingTypeServiceBase:
		consultingTypeServiceOrigin + '/service/consultingtypes',
	deleteAskerAccount: userServiceOrigin + '/service/users/account',
	/** ADR-049 D1: the read windows the server applies to a seeker's deletion
	 * (UserService#1941). */
	deletionWindows: userServiceOrigin + '/service/users/deletion-windows',
	accountDeletionRestore:
		userServiceOrigin + '/service/users/account/deletion/restore',
	/** #1894: one of the counsellor's own direct links (UserService#1479). */
	directLink: (linkId: string) =>
		userServiceOrigin +
		`/service/users/directlinks/${encodeURIComponent(linkId)}`,
	/** #2252 "Neuen Link senden": a new token for the same appointment. */
	directLinkRenewal: (linkId: string) =>
		userServiceOrigin +
		`/service/users/directlinks/${encodeURIComponent(linkId)}/renewal`,
	/** #2252 "Neuen Link anfragen": a person asks the counsellor. */
	inviteLinkRenewalRequests: (token: string) =>
		userServiceOrigin +
		`/service/users/invitelinks/${encodeURIComponent(token)}/renewal-requests`,
	userDrafts: userServiceOrigin + '/service/users/drafts',
	tutorialProgress: userServiceOrigin + '/service/users/tutorials/progress',
	email: userServiceOrigin + '/service/users/email',
	contactSheetEmail: (sessionId: number) =>
		userServiceOrigin +
		`/service/users/sessions/${sessionId}/contact-sheet-email`,
	// logstash intake was retired; client crash reports now go to UserService's
	// OBS-P3 error-intake endpoint, which logs them into SigNoz (ORISO-Helm#62).
	error: userServiceOrigin + '/service/error-reports',
	groupChatBase: userServiceOrigin + '/service/users/chat/',
	internalSubsetChat:
		userServiceOrigin + '/service/users/chat/internal-subset',
	agencyContactPerson: (agencyId: number) =>
		userServiceOrigin +
		`/service/users/agencies/${agencyId}/contact-person`,
	chatSeriesBase: userServiceOrigin + '/service/users/chat-series/',
	callKnocks: userServiceOrigin + '/service/users/call-knocks',
	keycloakAccessToken:
		keycloakOrigin + getKeycloakAuthPath('/protocol/openid-connect/token'),
	keycloakLogout:
		keycloakOrigin + getKeycloakAuthPath('/protocol/openid-connect/logout'),
	liveservice: apiUrl + '/service/live',
	loginResetPasswordLink:
		keycloakOrigin +
		getKeycloakAuthPath(
			'/login-actions/reset-credentials?client_id=account'
		),
	magicLinkRequest: userServiceOrigin + '/service/users/magic-link/request',
	magicLinkConsume: userServiceOrigin + '/service/users/magic-link/consume',
	passwordResetRequest:
		userServiceOrigin + '/service/users/password-reset/request',
	passwordResetConfirm:
		userServiceOrigin + '/service/users/password-reset/confirm',
	matrixAccessToken: userServiceOrigin + '/service/matrix/me/token',
	matrixCircleEnd: userServiceOrigin + '/service/matrix/calls/circle/end',
	matrixCallState: userServiceOrigin + '/service/matrix/calls/state',
	matrixCallObservations:
		userServiceOrigin + '/service/matrix/calls/observations',
	matrixCallShareLinks:
		userServiceOrigin + '/service/matrix/calls/share-links',
	matrixSyncRegister: (sessionId: number) =>
		userServiceOrigin + `/service/matrix/sync/register/${sessionId}`,
	messages: {
		get: userServiceOrigin + '/service/messages',
		delete: userServiceOrigin + '/service/messages/:messageId'
	},
	myMessagesBase:
		userServiceOrigin + '/service/conversations/consultants/mymessages/',
	passwordReset: userServiceOrigin + '/service/users/password/change',
	registerAsker: userServiceOrigin + '/service/users/askers/new',
	baseUserService: userServiceOrigin + '/service/users',
	//todo delete?
	registerAskerNewConsultingType:
		userServiceOrigin + '/service/users/askers/consultingType/new',
	sendAliasMessage: userServiceOrigin + '/service/messages/aliasonly/new',
	sendMessage: userServiceOrigin + '/service/messages/new',
	sessionBase: userServiceOrigin + '/service/users/sessions',
	sessionAppointments: (sessionId: number) =>
		userServiceOrigin + `/service/users/sessions/${sessionId}/appointments`,
	/** ADR-042 §5: the last appointment's day and how many took place. */
	sessionAppointmentSummary: (sessionId: number) =>
		userServiceOrigin +
		`/service/users/sessions/${sessionId}/appointments/summary`,
	/** FE#1050: the free slots an asker may book in this conversation. */
	sessionAppointmentSlots: (sessionId: number) =>
		userServiceOrigin +
		`/service/users/sessions/${sessionId}/appointment-slots`,
	/** #2252: invite more people by link into a 1:1, for an appointment. */
	sessionDirectInvitations: (sessionId: number) =>
		userServiceOrigin +
		`/service/users/sessions/${sessionId}/direct-invitations`,
	upcomingAppointments:
		userServiceOrigin + '/service/users/appointments/upcoming',
	calendarBase: userServiceOrigin + '/service/users/calendar',
	sessionRooms: userServiceOrigin + '/service/users/sessions/room',
	teamDiscussion: (sessionId: number) =>
		userServiceOrigin +
		`/service/users/sessions/${sessionId}/team-discussion`,
	setAbsence: userServiceOrigin + '/service/users/consultants/absences',
	tenantServiceBase: tenantServiceOrigin + '/service/tenant',
	dpaSignatureConfirm: (token: string) =>
		tenantServiceOrigin +
		`/service/tenant/public/dpa/confirm/${encodeURIComponent(token)}`,
	dpaSignaturePreview: (token: string) =>
		tenantServiceOrigin +
		`/service/tenant/public/dpa/confirm/${encodeURIComponent(token)}`,
	topicGroups: consultingTypeServiceOrigin + '/service/topic-groups',
	topicsData: consultingTypeServiceOrigin + '/service/topic/public',
	twoFactorAuth: userServiceOrigin + '/service/users/2fa',
	twoFactorAuthApp: userServiceOrigin + '/service/users/2fa/app',
	twoFactorAuthEmail: userServiceOrigin + '/service/users/2fa/email',
	updateMessage: userServiceOrigin + '/service/messages/',
	userData: userServiceOrigin + '/service/users/data',
	mediaAiSenderConsents:
		userServiceOrigin + '/service/users/media-ai-consent/room',
	mediaAiPictureConsent:
		userServiceOrigin + '/service/users/media-ai-consent/picture',
	keepTemporaryAccount:
		userServiceOrigin + '/service/users/temporary-account/keep',
	eventNotifications:
		userServiceOrigin + '/service/users/event-notifications',
	doNotDisturb:
		userServiceOrigin + '/service/users/notifications/do-not-disturb',
	// #2976: consent to the AI image check, per person and room.
	mediaAiConsent: userServiceOrigin + '/service/users/media-ai-consent',
	userDataBySessionId: (sessionId: number) =>
		userServiceOrigin + `/service/users/consultants/sessions/${sessionId}`,
	userSessionsListView: '/sessions/user/view',
	serviceSettings: consultingTypeServiceOrigin + '/service/settings',
	frontend: {
		settings: '/p/api/settings'
	},
	setAppointmentSuccessMessage:
		userServiceOrigin + '/service/messages/aliasWithContent/new'
};
