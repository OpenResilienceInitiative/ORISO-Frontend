import { isString } from 'lodash';
import type { UserDataInterface } from '../../globalState/interfaces';
import {
	STATUS_ACTIVE,
	STATUS_ENQUIRY,
	STATUS_FINISHED,
	type GroupChatItemInterface
} from '../../globalState/interfaces/SessionsDataInterface';
import {
	counsellorAsSessionConsultant,
	createPracticeScenario,
	createPracticeTopic,
	type PracticeCaseState,
	type PracticeStart
} from '../fixtures/practiceScenario';
import {
	PRACTICE_COUNSELLOR_MATRIX_USER_ID,
	type PracticePerson
} from '../fixtures/practiceCast';
import {
	isPracticeId,
	isPracticeRoomId,
	practiceStringId,
	PRACTICE_AGENCY_ID,
	PRACTICE_MATRIX_SERVER,
	PRACTICE_CIRCLE_CHAT_ID,
	PRACTICE_CIRCLE_ROOM_ID,
	PRACTICE_COLLEAGUE_ROOM_ID,
	PRACTICE_COLLEAGUE_SESSION_ID,
	PRACTICE_ENQUIRY_SESSION_ID,
	PRACTICE_MAIN_ROOM_ID,
	PRACTICE_NUMERIC_ID_PATTERN,
	PRACTICE_SUPERVISION_ROOM_ID,
	PRACTICE_TEAM_ROOM_ID,
	PRACTICE_TOPIC_ID,
	practiceNumericId
} from '../practiceIds';
import type { ScriptEngine } from '../script/ScriptEngine';
import { PracticeBlockedRequestError } from '../networkGuard';
import { isSafeMethod, redactUrl } from '../requestPolicy';
import { isPracticeDraftScope } from '../practiceDraftScopes';
import { practiceAcceptedSessionRoute } from '../practiceRoutes';
import { REMOTE_DRAFT_INDEX_SCOPE } from '../../services/draftStore';
import { endpoints } from '../../resources/scripts/endpoints';
import type { TeamDiscussion } from '../../api/apiTeamDiscussion';
import type { EventNotificationFeedResponse } from '../../api/apiEventNotifications';
import type {
	IUserDraftFeedResponse,
	IUserDraftItem
} from '../../api/apiUserDrafts';
import type { groupChatSettings } from '../../api/apiGroupChatSettings';
import { GROUP_CHAT_API } from '../../api/apiPutGroupChat';
import type { InternalChatColleague } from '../../components/conversationCreate/internal/loadInternalChatColleagues';
import type {
	BlockerCreateDTO,
	CalendarColleaguesDTO,
	ColleagueAppointmentCreateDTO,
	CalendarConsultationHoursDTO,
	CalendarConsultationOnceDTO,
	CalendarEntryDTO,
	CalendarSyncDTO,
	CalendarWorkingHoursDTO
} from '../../api/apiCalendar';
import type {
	SessionAppointment,
	SessionAppointmentSlot
} from '../../api/apiSessionAppointments';
import type {
	DirectLinkDTO,
	SessionDirectInvitationBody
} from '../../api/apiDirectLinks';
import type { AddSupervisorRequest } from '../../api/apiAddSessionSupervisor';
// The roster as the app reads it: `matrixUserId` is not in the generated DTO.
import type { Consultant } from '../../api/apiGetAgencyConsultantList';
import type {
	CaseHandoverBatchResult,
	CaseHandoverOperation,
	CaseHandoverOfferInput,
	CaseHandoverReason,
	CaseHandoverRecipient,
	CaseHandoverStatus
} from '../../api/apiCaseHandover';
import { CASE_HANDOVER_REASON_CODES } from '../../components/caseHandover/caseHandoverReasons';

/**
 * The Zeitstrahl tour's unsent draft (FE#2545): the composer scope of the
 * practice conversation's main thread, where the composer finds it again.
 */
export const PRACTICE_TIMELINE_DRAFT_SCOPE = `scope:${PRACTICE_MAIN_ROOM_ID}|thread:main`;

export interface FakeRestHooks {
	onEnquiryAccepted?: (sessionId: number) => void;
	onSupervisorAdded?: (
		supervisor: UserService.Schemas.SessionSupervisorResponseDTO
	) => void;
	/**
	 * The Teamberatung tour: "Team-Chat einschalten" created the team chat
	 * of the open enquiry or reopened a switched-off one. Not for the POST
	 * that only joins an open one.
	 */
	onTeamChatSwitchedOn?: (discussion: TeamDiscussion) => void;
	/** "Team-Chat ausschalten": the open team chat is now CLOSED. */
	onTeamChatSwitchedOff?: (discussion: TeamDiscussion) => void;
	/** The practice Gesprächskreis was created (FE#2545). */
	onCircleCreated?: (chatId: number) => void;
	/** Its moderator started it (FE#2545). */
	onCircleStarted?: (chatId: number) => void;
	/** "Chat-Einstellungen" of the circle were saved. */
	onCircleUpdated?: (chatId: number) => void;
	/** Its moderator ended the running circle with "Chat beenden". */
	onCircleStopped?: (chatId: number) => void;
	/** "Chat beenden" of the practice live chat was confirmed. */
	onLiveChatEnded?: (sessionId: number) => void;
	/** The practice calendar (FE#2545): an appointment was entered. */
	onAppointmentCreated?: (appointmentId: string) => void;
	/** A Terminlink was made for an appointment. */
	onInvitationCreated?: (appointmentId: string) => void;
	onAppointmentCancelled?: (appointmentId: string) => void;
	onBlockerCreated?: (blockerId: string) => void;
	/** The Sprechstunden were saved with automatic confirmation on. */
	onAutoAcceptOn?: () => void;
	/** "Arbeitszeit festlegen" was saved with a pause on at least one day. */
	onWorkingHoursPauseSaved?: () => void;
	/** "Neuer Eintrag" → "Abwesenheit" was saved. */
	onAbsenceSaved?: () => void;
	/**
	 * The Supervision tour (FE#2545): the accept attached the practice
	 * standing supervisor, as the real accept does (#2386).
	 */
	onStandingSupervisorAssigned?: (
		supervisor: UserService.Schemas.SessionSupervisorResponseDTO
	) => void;
	/** "Wechseln" in "Supervisor verwalten": one supervisor took over. */
	onSupervisorReplaced?: (
		from: UserService.Schemas.SessionSupervisorResponseDTO,
		to: UserService.Schemas.SessionSupervisorResponseDTO
	) => void;
	/** "Termin mit Supervisor:in vereinbaren" was saved. */
	onSupervisorAppointmentBooked?: (entry: CalendarEntryDTO) => void;
	/** The own practice case was offered to the fictional colleague. */
	onCaseHandoverOffered?: (requestId: number) => void;
	/** A people search found the fictional colleague's practice case. */
	onColleagueCaseFound?: () => void;
	/** A people search found no fictional practice case. */
	onColleagueCaseMissed?: () => void;
	/** Access to the fictional colleague's case was requested. */
	onCaseHandoverRequested?: (requestId: number) => void;
}

export interface FakeRestBackendOptions {
	counsellor: UserDataInterface;
	/** Names and texts of the run; the REST side shows only the cast. */
	script: ScriptEngine;
	start?: PracticeStart;
	now?: () => number;
	hooks?: FakeRestHooks;
}

export interface HandleOptions {
	/**
	 * Answer only requests addressed to a practice id or room. A view-wide
	 * practice write then rejects with `PracticeBlockedRequestError` instead
	 * of reaching the real backend.
	 */
	practiceAddressedOnly?: boolean;
}

export interface ServedRequest {
	method: string;
	url: string;
	status: number;
}

export interface FakeRestBackend {
	/** `null` means "not a practice endpoint": the caller passes it on. */
	handle(
		input: RequestInfo | URL,
		init?: RequestInit,
		options?: HandleOptions
	): Promise<Response | null>;
	getCase(): Readonly<PracticeCaseState>;
	/** Requests answered from memory, newest last. */
	readonly served: ReadonlyArray<ServedRequest>;
	reset(): void;
}

interface ParsedRequest {
	method: string;
	url: URL;
	body: () => Promise<any>;
}

type Route = {
	method: string;
	path: RegExp;
	/**
	 * Not tied to a practice id (lists, drafts, feed): answered only while the
	 * practice view is mounted, except explicitly scoped cleanup.
	 */
	viewWide?: true;
	/** Practice drafts and their shared index may finish during teardown. */
	duringDrain?: (request: ParsedRequest) => boolean;
	/**
	 * A write only practice makes, with no practice id in its URL. What the
	 * fake does not answer (while draining, or `null` from `handle`) is
	 * blocked, never passed on to the real backend.
	 */
	practiceOnlyWrite?: true;
	handle: (
		request: ParsedRequest,
		match: RegExpMatchArray
	) => Promise<Response | null> | Response | null;
};

const isIsolatedDraftRequest = ({ url }: ParsedRequest): boolean => {
	const scope = url.searchParams.get('scopeKey') || '';
	return scope === REMOTE_DRAFT_INDEX_SCOPE || isPracticeDraftScope(scope);
};

const ok = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'Content-Type': 'application/json' }
	});
const noContent = () => new Response(null, { status: 204 });

/** `YYYY-MM-DD` as local midnight, `days` later (DST-safe). */
const localMidnight = (day: string, days = 0) => {
	const [year, month, date] = day.split('-').map(Number);
	return new Date(year, month - 1, date + days);
};

/** Practice ids are negative; a positive id is never answered from memory. */
const PRACTICE_ID_SEGMENT = `(${PRACTICE_NUMERIC_ID_PATTERN})`;

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The path of an `endpoints` entry: a moved endpoint moves the fake too. */
const pathOf = (endpoint: string) =>
	new URL(endpoint, window.location.href).pathname;

/** Exactly this endpoint's path, plus an optional regex suffix. */
const at = (endpoint: string, suffix = '') =>
	new RegExp(`^${escapeRegExp(pathOf(endpoint))}${suffix}$`);

/**
 * An endpoint that takes a session id, which must be a practice id, plus an
 * optional regex suffix.
 */
const atSession = (endpoint: (sessionId: number) => string, suffix = '') => {
	const marker = String(Number.MAX_SAFE_INTEGER);
	const [before, after] = pathOf(endpoint(Number.MAX_SAFE_INTEGER)).split(
		marker
	);
	return new RegExp(
		`^${escapeRegExp(before)}${PRACTICE_ID_SEGMENT}${escapeRegExp(after)}${suffix}$`
	);
};

/** A practice string id (`practice-…`) as a path segment. */
const PRACTICE_STRING_SEGMENT = '(practice-[A-Za-z0-9._-]+)';

const parseRequest = (
	input: RequestInfo | URL,
	init?: RequestInit
): ParsedRequest => {
	const request = input instanceof Request ? input : null;
	const rawUrl = request ? request.url : String(input);
	const method = (init?.method || request?.method || 'GET').toUpperCase();
	const body = async () => {
		const text = request
			? await request.clone().text()
			: typeof init?.body === 'string'
				? init.body
				: '';
		try {
			return text ? JSON.parse(text) : null;
		} catch {
			return null;
		}
	};
	return { method, url: new URL(rawUrl, window.location.href), body };
};

/**
 * Stateful in-memory stand-in for the endpoints the practice view calls.
 * Answers are 2xx only: a 401 would log the real user out, any other non-2xx
 * sends `fetchData` to the error page when the caller passes no
 * `responseHandling`. Requests it returns `null` for are the sandbox's to
 * answer (`PracticeSandbox`). Mutations change this memory only.
 */
export const createFakeRestBackend = ({
	counsellor,
	script,
	start = 'enquiry',
	now = Date.now,
	hooks = {}
}: FakeRestBackendOptions): FakeRestBackend => {
	let practiceCase: PracticeCaseState;
	let drafts: Map<string, IUserDraftItem>;
	let supervisorSeq: number;
	/** The Gesprächskreis the counsellor created in this run (FE#2545). */
	let circle: GroupChatItemInterface | null;
	/** The practice calendar (FE#2545): own appointments and Sperrzeiten. */
	let calendar: CalendarEntryDTO[];
	let consultationHours: Required<CalendarConsultationHoursDTO>;
	/** Monday to Friday, nine to five, no pause: the flow adds one. */
	let workingHours: CalendarWorkingHoursDTO;
	let calendarSeq: number;
	/** The colleagues picked as its co-moderators: practice cast only. */
	let coModerators: PracticePerson[];
	let offer: CaseHandoverStatus | null;
	let accessRequest: CaseHandoverStatus | null;
	let handoverSeq: number;
	const served: ServedRequest[] = [];

	const reset = () => {
		practiceCase = createPracticeScenario({
			counsellor,
			script,
			start,
			now: now()
		}).practiceCase;
		drafts = new Map();
		if (start === 'timeline') {
			// Written five minutes ago and not sent: the tour finds it in the
			// Zeitstrahl and continues it in the conversation.
			drafts.set(PRACTICE_TIMELINE_DRAFT_SCOPE, {
				scopeKey: PRACTICE_TIMELINE_DRAFT_SCOPE,
				text: script.texts.counsellorDraft,
				actionPath: practiceAcceptedSessionRoute(),
				title: script.cast.asker.displayName,
				sourceSessionId: PRACTICE_ENQUIRY_SESSION_ID,
				roomRef: PRACTICE_MAIN_ROOM_ID,
				threadRootId: null,
				updatedAt: new Date(now() - 5 * 60_000).toISOString()
			});
		}
		supervisorSeq = 0;
		circle = null;
		calendar = [];
		// Bookable Tuesday mornings, confirmed by hand: the flow switches
		// automatic confirmation on.
		consultationHours = {
			windows: [{ weekday: 2, start: '10:00', end: '12:00' }],
			autoAccept: false,
			noticeDays: 1,
			slotMinutes: 60
		};
		workingHours = {
			windows: [1, 2, 3, 4, 5].map((weekday) => ({
				weekday,
				start: '09:00',
				end: '17:00'
			})),
			holidayRegion: null,
			exceptions: []
		};
		calendarSeq = 0;
		coModerators = [];
		offer = null;
		accessRequest = null;
		handoverSeq = 0;
		served.length = 0;
	};
	reset();

	const listItem = (): UserService.Schemas.ConsultantSessionResponseDTO => ({
		session: practiceCase.session,
		user: practiceCase.user,
		consultant: practiceCase.consultant,
		latestMessage: new Date(practiceCase.latestMessage)
	});

	const isLiveChat = () =>
		practiceCase.session.registrationType === 'ANONYMOUS';

	const caseListed = (status: number, anonymous: boolean) =>
		practiceCase.session.status === status &&
		// Waiting live chats come from their own queue endpoint.
		(status !== STATUS_ENQUIRY || isLiveChat() === anonymous);

	const enquiryCount = (anonymous: boolean) => ({
		available: true,
		count: caseListed(STATUS_ENQUIRY, anonymous) ? 1 : 0
	});

	/**
	 * A created circle sits in the counsellor's own sessions (FE#2545); the
	 * list shows a not-yet-joined circle only to its owner.
	 */
	const circleItem = () => ({
		chat: circle!,
		consultant: counsellorAsSessionConsultant(counsellor)
	});

	const sessionList = (status: number, anonymous = false) => {
		const sessions: unknown[] = [
			...(caseListed(status, anonymous) ? [listItem()] : []),
			...(status === STATUS_ACTIVE && circle ? [circleItem()] : [])
		];
		// SAFETY: a practice fixture; the list renderer reads only the fields
		// set here, and the items come from listItem() / circleItem().
		return sessions.length
			? ok({
					sessions,
					offset: 0,
					count: sessions.length,
					total: sessions.length
				} as UserService.Schemas.ConsultantSessionListResponseDTO)
			: noContent();
	};

	/** Who the create screen offers as co-moderators. */
	const practiceColleagues = (): PracticePerson[] => [script.cast.colleague];

	const isCircle = (id: string) =>
		!!circle && Number(id) === circle.id && isPracticeId(id);

	/**
	 * "Erstellen" in the circle settings: the circle exists in memory only. It
	 * keeps what the counsellor set, except the medium: the practice circle
	 * meets by video, so the flow can show the moderator's video start. No
	 * invite token: the share dialog would offer a link that leads nowhere.
	 */
	const createCircle = (settings: Partial<groupChatSettings> | null) => {
		coModerators = practiceColleagues().filter((person) =>
			(settings?.consultantIds ?? []).includes(person.id)
		);
		const topic = createPracticeTopic(script.names.topic);
		const createdAt = new Date(now()).toISOString();
		// SAFETY: an in-memory practice circle; every field the circle views
		// read is set below, the rest stays at the DTO's optional default.
		circle = {
			id: PRACTICE_CIRCLE_CHAT_ID,
			matrixRoomId: PRACTICE_CIRCLE_ROOM_ID,
			conversationType: 'SELF_HELP',
			topic: settings?.topic || topic.name,
			startDate: settings?.startDate || createdAt.slice(0, 10),
			startTime: settings?.startTime || createdAt.slice(11, 16),
			duration: settings?.duration ?? 60,
			repetitive: settings?.repetitive ?? true,
			repeatCount: settings?.repeatCount ?? 1,
			chatInterval: settings?.chatInterval ?? 'WEEKLY',
			modality: 'VIDEO',
			timezone: settings?.timezone,
			hintMessage: settings?.hintMessage ?? '',
			sourceLanguage: settings?.sourceLanguage,
			hintMessageTranslations: settings?.hintMessageTranslations,
			groupChatRulesTranslations: settings?.groupChatRulesTranslations,
			consultingType: practiceCase.session.consultingType,
			assignedAgencies: [
				// SAFETY: the practice agency; it carries every field the circle
				// settings and the agency chip read.
				{
					id: PRACTICE_AGENCY_ID,
					name: script.names.agency,
					postcode: '00000',
					city: '',
					description: '',
					teamAgency: true,
					offline: false,
					consultingType: practiceCase.session.consultingType
				} as AgencyService.Schemas.AgencyResponseDTO
			],
			active: false,
			subscribed: false,
			messagesRead: true,
			messageDate: Math.floor(now() / 1000),
			lastMessage: '',
			createdAt,
			moderators: [
				PRACTICE_COUNSELLOR_MATRIX_USER_ID,
				...coModerators.map((person) => person.matrixUserId)
			]
		} as GroupChatItemInterface;
		hooks.onCircleCreated?.(circle.id);
		return ok({ matrixRoomId: circle.matrixRoomId });
	};

	/**
	 * "Speichern" in "Chat-Einstellungen": the edit form sends the whole
	 * series again. The circle keeps its id, room, state and medium.
	 */
	const updateCircle = (settings: Partial<groupChatSettings> | null) => {
		circle = {
			...circle!,
			...(settings?.topic && { topic: settings.topic }),
			...(settings?.startDate && { startDate: settings.startDate }),
			...(settings?.startTime && { startTime: settings.startTime }),
			...(settings?.duration != null && { duration: settings.duration }),
			...(settings?.repetitive != null && {
				repetitive: settings.repetitive
			}),
			...(settings?.repeatCount != null && {
				repeatCount: settings.repeatCount
			}),
			...(settings?.chatInterval && {
				chatInterval: settings.chatInterval
			}),
			...(settings?.hintMessage != null && {
				hintMessage: settings.hintMessage
			})
		};
		hooks.onCircleUpdated?.(circle.id);
		return ok({ matrixRoomId: circle.matrixRoomId });
	};

	const roomList = () =>
		({
			sessions: [listItem()]
		}) satisfies UserService.Schemas.GroupSessionListResponseDTO;

	const isCase = (id: string) =>
		Number(id) === practiceCase.session.id && isPracticeId(id);

	/* ------------- "Fälle übergeben" (FE#2545) ------------- */

	const colleagueItem = () => {
		const { colleague, colleagueClient } = script.cast;
		const topic = createPracticeTopic(script.names.topic);
		const timestamp = now() - 2 * 60 * 60_000;
		return {
			session: {
				...practiceCase.session,
				id: PRACTICE_COLLEAGUE_SESSION_ID,
				status: STATUS_ACTIVE,
				conversationType: 'AGENCY_COUNSELLING',
				registrationType: 'REGISTERED',
				matrixRoomId: PRACTICE_COLLEAGUE_ROOM_ID,
				askerMatrixUserId: colleagueClient.matrixUserId,
				consultantMatrixUserId: colleague.matrixUserId,
				messageDate: Math.floor(timestamp / 1000),
				createDate: new Date(timestamp).toISOString(),
				topic: {
					id: topic.id,
					name: topic.name,
					description: topic.description
				}
			},
			user: {
				id: colleagueClient.id,
				username: colleagueClient.username,
				displayName: colleagueClient.displayName
			},
			consultant: {
				id: colleague.id,
				firstName: colleague.firstName,
				lastName: colleague.lastName,
				username: colleague.username,
				displayName: colleague.displayName
			},
			latestMessage: new Date(timestamp),
			caseHandoverStatus: {
				status: accessRequest?.status ?? 'NOT_REQUESTED',
				canViewContent: false,
				hasRequest: Boolean(accessRequest)
			}
		};
	};

	const isColleagueCase = (id: string) =>
		Number(id) === PRACTICE_COLLEAGUE_SESSION_ID && isPracticeId(id);

	const findsColleagueCase = (query: string) => {
		const needle = query.trim().toLowerCase();
		if (!needle || needle === String(PRACTICE_COLLEAGUE_SESSION_ID)) {
			return true;
		}
		const { colleague, colleagueClient } = script.cast;
		return [
			colleague.displayName,
			colleague.username,
			colleague.firstName,
			colleagueClient.displayName,
			colleagueClient.username
		].some((name) => name.toLowerCase().includes(needle));
	};

	const candidates = (url: URL) => {
		const query = (url.searchParams.get('query') || '').trim();
		const found =
			url.searchParams.get('archived') !== 'true' &&
			findsColleagueCase(query);
		if (query && !isPracticeId(query)) {
			if (found) hooks.onColleagueCaseFound?.();
			else hooks.onColleagueCaseMissed?.();
		}
		const sessions = found ? [colleagueItem()] : [];
		return ok({
			sessions,
			offset: 0,
			count: sessions.length,
			total: sessions.length
		});
	};

	const handoverReasons: CaseHandoverReason[] =
		CASE_HANDOVER_REASON_CODES.map((code) => ({
			code,
			label: code,
			explanationLevel: code === 'PLANNED_ABSENCE' ? 'REQUIRED' : 'OFF',
			clientConsent: 'NONE',
			clientConsentRequired: false,
			accessAllowed: true
		}));

	const handoverStatus = (
		sessionId: number,
		fields: Partial<CaseHandoverStatus>
	): CaseHandoverStatus => ({
		sessionId,
		status: 'NOT_REQUESTED',
		canViewContent: false,
		clientConsentRequired: false,
		ownershipRevision: 1,
		...fields
	});

	const statusOf = (id: string): CaseHandoverStatus | null => {
		if (isCase(id)) {
			return handoverStatus(practiceCase.session.id, {
				canViewContent: true,
				openOffer: offer
			});
		}
		if (isColleagueCase(id)) {
			return (
				accessRequest ??
				handoverStatus(PRACTICE_COLLEAGUE_SESSION_ID, {})
			);
		}
		return null;
	};

	const offerCase = (body: CaseHandoverOfferInput | null) => {
		if (
			practiceCase.session.status !== STATUS_ACTIVE ||
			body?.targetConsultantId !== script.cast.colleague.id ||
			!body.reasonCode
		) {
			return noContent();
		}
		offer = handoverStatus(practiceCase.session.id, {
			requestId: practiceNumericId(++handoverSeq),
			status: 'PENDING_RECIPIENT_ACCEPTANCE',
			canViewContent: true,
			direction: 'PUSH',
			initiatorConsultantId: counsellor.userId,
			recipientConsultantId: script.cast.colleague.id,
			reasonCode: body.reasonCode,
			accessType: 'TAKEOVER',
			createdAt: new Date(now()).toISOString()
		});
		hooks.onCaseHandoverOffered?.(offer.requestId!);
		return ok(offer);
	};

	const requestAccess = (
		body: Pick<CaseHandoverOfferInput, 'reasonCode' | 'explanation'> | null
	) => {
		const reason = handoverReasons.find(
			({ code }) => code === body?.reasonCode
		);
		if (
			!reason ||
			(reason.explanationLevel === 'REQUIRED' &&
				(!isString(body?.explanation) || !body.explanation.trim()))
		) {
			return null;
		}
		if (!accessRequest) {
			accessRequest = handoverStatus(PRACTICE_COLLEAGUE_SESSION_ID, {
				requestId: practiceNumericId(++handoverSeq),
				status: 'PENDING',
				direction: 'PULL',
				initiatorConsultantId: counsellor.userId,
				recipientConsultantId: script.cast.colleague.id,
				reasonCode: reason.code,
				accessType: 'TAKEOVER',
				createdAt: new Date(now()).toISOString()
			});
			hooks.onCaseHandoverRequested?.(accessRequest.requestId!);
		}
		return accessRequest;
	};

	const requestBatchAccess = (
		body:
			| (Pick<CaseHandoverOfferInput, 'reasonCode' | 'explanation'> & {
					operations: CaseHandoverOperation[];
			  })
			| null
	) => {
		const operations = body?.operations;
		// Reject the whole batch before creating any request if it addresses a real case.
		if (
			!Array.isArray(operations) ||
			!operations.length ||
			!operations.every(
				(operation) =>
					operation?.sessionId === PRACTICE_COLLEAGUE_SESSION_ID &&
					isString(operation.operationId) &&
					operation.operationId.trim().length > 0
			)
		) {
			return null;
		}
		const status = requestAccess(body);
		return status
			? ok(
					operations.map(({ sessionId, operationId }) => ({
						sessionId,
						operationId,
						success: true,
						status
					})) satisfies CaseHandoverBatchResult[]
				)
			: null;
	};

	const caseHandoverPath = (suffix = '') =>
		at(
			endpoints.sessionBase,
			`/${PRACTICE_ID_SEGMENT}/case-handover${suffix}`
		);

	/* ---------------- Supervision of the practice case ---------------- */

	/** The practice people who may supervise; nobody real is ever one. */
	const practiceSupervisors = (): PracticePerson[] => [
		script.cast.supervisor,
		script.cast.secondSupervisor
	];
	const supervisorPerson = (consultantId: string | undefined) =>
		practiceSupervisors().find((person) => person.id === consultantId);

	const supervisorFor = (
		person: PracticePerson,
		notes: string | null
	): UserService.Schemas.SessionSupervisorResponseDTO => ({
		id: -++supervisorSeq,
		sessionId: practiceCase.session.id,
		supervisorConsultantId: person.id,
		supervisorUsername: person.username,
		supervisorMatrixUserId: person.matrixUserId,
		addedByConsultantId: counsellor.userId,
		addedDate: new Date(now()).toISOString(),
		// ADR-008: one side room per case, whoever supervises it.
		matrixRoomId: PRACTICE_SUPERVISION_ROOM_ID,
		notes,
		// UserService decodes a free-text note into `justification` too
		// (SessionSupervisorController: notes = justification = decoded text).
		justification: notes
	});

	/**
	 * The supervisors and the list marker (ADR-008) the session list reads:
	 * the "Supervision" chip and the round icon of the row.
	 */
	const setSupervisors = (
		supervisors: UserService.Schemas.SessionSupervisorResponseDTO[]
	) => {
		const people = supervisors.flatMap((s) => {
			const person = supervisorPerson(s.supervisorConsultantId);
			return person ? [person] : [];
		});
		const { supervision: _marker, ...session } = practiceCase.session;
		practiceCase = {
			...practiceCase,
			supervisors,
			session: people.length
				? {
						...session,
						supervision: {
							supervisedByMe: false,
							supervisorConsultantIds: people.map((p) => p.id),
							supervisorDisplayNames: people.map(
								(p) => p.displayName
							)
						}
					}
				: session
		};
	};

	/**
	 * "Wechseln" (#2494 *6): one server step that keeps the side room. Only
	 * the other practice supervisor can take over; nobody is notified, the
	 * advice seeker included, whatever `notifyClient` says.
	 */
	const replaceSupervisor = (
		supervisorId: string,
		body:
			| (Pick<AddSupervisorRequest, 'supervisorConsultantId'> & {
					notes?: string | null;
			  })
			| null
	) => {
		const from = practiceCase.supervisors.find(
			(s) => s.id === Number(supervisorId)
		);
		const person = supervisorPerson(body?.supervisorConsultantId);
		if (
			!from ||
			!person ||
			practiceCase.supervisors.some(
				(s) => s.supervisorConsultantId === person.id
			)
		) {
			return noContent();
		}
		const to = supervisorFor(person, body?.notes ?? null);
		setSupervisors(
			practiceCase.supervisors.map((s) => (s === from ? to : s))
		);
		hooks.onSupervisorReplaced?.(from, to);
		return ok(to);
	};

	/**
	 * "Termin mit Supervisor:in vereinbaren" (FE#2494): with a supervisor of
	 * the practice case only. No private chat of the two exists in practice,
	 * so the entry names none and the dialog's notice goes to the supervision
	 * room alone. Nothing reaches a real calendar.
	 */
	const saveWithSupervisor = (
		body: ColleagueAppointmentCreateDTO | null,
		id?: string
	) => {
		if (id) {
			const existing = calendar.find(
				(item) =>
					item.id === id &&
					item.type === 'APPOINTMENT' &&
					item.colleagueId &&
					item.ownerId === counsellor.userId
			);
			if (!existing) return new Response(null, { status: 404 });
			if (Date.parse(existing.start) <= now())
				return new Response(null, { status: 409 });
			if (
				!body ||
				!(Date.parse(body.start) > now()) ||
				!(Date.parse(body.end) > Date.parse(body.start))
			)
				return new Response(null, { status: 400 });
		}
		const ids = body?.colleagueIds ?? [body?.colleagueId];
		const roster = practiceSupervisors().filter(
			(person) =>
				ids.includes(person.id) &&
				practiceCase.supervisors.some(
					(s) => s.supervisorConsultantId === person.id
				)
		);
		const [person] = roster;
		if (
			!person ||
			roster.length !== ids.length ||
			!body?.start ||
			!body.end
		)
			return id ? new Response(null, { status: 400 }) : noContent();
		const entry: CalendarEntryDTO = {
			id: id ?? calendarId('appointment'),
			type: 'APPOINTMENT',
			start: body.start,
			end: body.end,
			ownerId: counsellor.userId,
			kind: body.kind ?? 'VIDEO',
			title: roster.map((p) => p.displayName).join(', '),
			...(roster.length > 1 && {
				invitees: roster.map((p) => ({
					id: p.id,
					displayName: p.displayName,
					status: 'PENDING' as const
				}))
			}),
			movable: false,
			colleagueId: person.id,
			colleagueName: person.displayName,
			colleagueStatus: 'PENDING'
		};
		if (id) {
			calendar = calendar.map((item) => (item.id === id ? entry : item));
		} else {
			calendar = [...calendar, entry];
			hooks.onSupervisorAppointmentBooked?.(entry);
		}
		return ok(entry);
	};

	/** Registered (F1) or live chat (FE#2545): the same accept, in memory. */
	const accept = (id: string) => {
		if (!isCase(id)) return null;
		if (practiceCase.session.status === STATUS_ENQUIRY) {
			practiceCase = {
				...practiceCase,
				session: {
					...practiceCase.session,
					status: STATUS_ACTIVE,
					consultantMatrixUserId: PRACTICE_COUNSELLOR_MATRIX_USER_ID
				},
				consultant: counsellorAsSessionConsultant(counsellor),
				// The team discussion closes at accept (ADR-016).
				teamDiscussion: practiceCase.teamDiscussion && {
					...practiceCase.teamDiscussion,
					status: 'ARCHIVED'
				}
			};
			// The Supervision tour: the server attaches the counsellor's
			// standing supervisor inside the accept (#2386). In practice that
			// is Robin, set up "beforehand" by nobody: it is an exercise.
			const standing =
				start === 'supervision' && !practiceCase.supervisors.length
					? supervisorFor(script.cast.supervisor, null)
					: null;
			if (standing) setSupervisors([standing]);
			hooks.onEnquiryAccepted?.(practiceCase.session.id);
			if (standing) hooks.onStandingSupervisorAssigned?.(standing);
		}
		return noContent();
	};

	/* ---------------- The practice calendar (FE#2545) ---------------- */

	const calendarId = (
		kind: 'appointment' | 'blocker' | 'invitation' | 'absence'
	) => practiceStringId(kind, ++calendarSeq);

	const isCalendarEntry = (id: string, type: CalendarEntryDTO['type']) =>
		isPracticeId(id) &&
		calendar.some((entry) => entry.id === id && entry.type === type);

	const asAppointment = (entry: CalendarEntryDTO): SessionAppointment => ({
		id: entry.id,
		sessionId: practiceCase.session.id,
		startTime: entry.start,
		endTime: entry.end,
		status: 'SCHEDULED',
		kind: entry.kind,
		counterpart: {
			username: practiceCase.user.username,
			displayName: practiceCase.user.displayName
		}
	});

	/** With the advice seeker; one with the supervisor has a colleague. */
	const appointments = () =>
		calendar.filter(
			(entry) => entry.type === 'APPOINTMENT' && !entry.colleagueId
		);

	/**
	 * One appointment with the advice seeker of the practice case; never the
	 * supervisor's (FE#2545), which the enquiry routes must not move, cancel
	 * or invite to.
	 */
	const enquiryAppointment = (id: string | undefined) =>
		id !== undefined && isPracticeId(id)
			? appointments().find(
					(entry) =>
						entry.id === id &&
						entry.sessionId === practiceCase.session.id
				)
			: undefined;

	/** Entries that overlap [from, to); without a range, all of them. */
	const entriesIn = (url: URL) => {
		const from = Date.parse(url.searchParams.get('from') || '');
		const to = Date.parse(url.searchParams.get('to') || '');
		return calendar.filter(
			(entry) =>
				(Number.isNaN(to) || Date.parse(entry.start) < to) &&
				(Number.isNaN(from) || Date.parse(entry.end) > from)
		);
	};

	const createAppointment = (slot: SessionAppointmentSlot | null) => {
		if (!slot?.startTime || !slot.endTime) return noContent();
		const entry: CalendarEntryDTO = {
			id: calendarId('appointment'),
			type: 'APPOINTMENT',
			start: slot.startTime,
			end: slot.endTime,
			ownerId: counsellor.userId,
			kind: slot.kind ?? 'VIDEO',
			title: practiceCase.user.username,
			sessionId: practiceCase.session.id,
			movable: true
		};
		calendar = [...calendar, entry];
		hooks.onAppointmentCreated?.(entry.id);
		return ok(asAppointment(entry));
	};

	const moveEntry = (
		id: string,
		type: CalendarEntryDTO['type'],
		start?: string,
		end?: string
	) => {
		const known =
			type === 'APPOINTMENT'
				? !!enquiryAppointment(id)
				: isCalendarEntry(id, type);
		if (!known || !start || !end) return null;
		calendar = calendar.map((entry) =>
			entry.id === id ? { ...entry, start, end } : entry
		);
		return calendar.find((entry) => entry.id === id)!;
	};

	/**
	 * "Weitere Personen per Link einladen": the link exists in memory only
	 * and points at a reserved host, so a copied practice link leads nowhere.
	 */
	const createInvitation = (body: SessionDirectInvitationBody | null) => {
		const appointment = enquiryAppointment(body?.appointmentId);
		if (!appointment) return noContent();
		const id = calendarId('invitation');
		const medium = body?.medium ?? 'VIDEO';
		const validity = body?.validityAfterEndMinutes ?? 1440;
		hooks.onInvitationCreated?.(appointment.id);
		return ok({
			id: calendarSeq,
			token: id,
			url: `https://${PRACTICE_MATRIX_SERVER}/${id}`,
			name: null,
			topicId: PRACTICE_TOPIC_ID,
			topicName: script.names.topic,
			agencyId: PRACTICE_AGENCY_ID,
			medium,
			temporary: true,
			active: true,
			admission: body?.knock === false ? 'DIRECT' : 'KNOCK',
			createDate: new Date(now()).toISOString(),
			appointment: {
				id: appointment.id,
				startTime: appointment.start,
				endTime: appointment.end,
				status: 'SCHEDULED'
			},
			validityAfterEndMinutes: validity,
			expiresAt: new Date(
				Date.parse(appointment.end) + validity * 60_000
			).toISOString(),
			expired: false,
			accessMode: body?.accessMode ?? 'BOTH',
			knock: body?.knock !== false,
			sessionId: practiceCase.session.id,
			joinsExistingSession: true
		} satisfies DirectLinkDTO);
	};

	const createBlocker = (body: BlockerCreateDTO | null) => {
		if (!body?.start || !body.end) return noContent();
		const entry: CalendarEntryDTO = {
			id: calendarId('blocker'),
			type: 'BLOCKER',
			start: body.start,
			end: body.end,
			ownerId: counsellor.userId,
			allDay: body.allDay === true,
			title: body.note || null,
			movable: true
		};
		calendar = [...calendar, entry];
		hooks.onBlockerCreated?.(entry.id);
		return ok([entry]);
	};

	const calendarPath = (suffix: string) => at(endpoints.calendarBase, suffix);

	const routes: Route[] = [
		// Case handover practice: the search and all writes stay in memory.
		{
			method: 'GET',
			path: at(endpoints.caseHandoverCandidates),
			viewWide: true,
			handle: ({ url }) => candidates(url)
		},
		{
			method: 'GET',
			path: at(endpoints.caseHandoverReasons),
			viewWide: true,
			handle: () => ok(handoverReasons)
		},
		{
			method: 'POST',
			path: at(endpoints.caseHandoverBatch),
			viewWide: true,
			practiceOnlyWrite: true,
			handle: async ({ body }) => requestBatchAccess(await body())
		},
		{
			method: 'GET',
			path: caseHandoverPath(),
			handle: (_request, [, id]) => {
				const status = statusOf(id);
				return status ? ok(status) : null;
			}
		},
		{
			method: 'POST',
			path: caseHandoverPath(),
			handle: async ({ body }, [, id]) => {
				if (!isColleagueCase(id)) return null;
				const status = requestAccess(await body());
				return status ? ok(status) : noContent();
			}
		},
		{
			method: 'GET',
			path: caseHandoverPath('/recipients'),
			handle: (_request, [, id]) =>
				isCase(id)
					? ok([
							{
								consultantId: script.cast.colleague.id,
								displayName: script.cast.colleague.displayName
							}
						] satisfies CaseHandoverRecipient[])
					: null
		},
		{
			method: 'POST',
			path: caseHandoverPath('/offers'),
			handle: async ({ body }, [, id]) =>
				isCase(id) ? offerCase(await body()) : null
		},
		{
			method: 'GET',
			path: caseHandoverPath(`/${PRACTICE_ID_SEGMENT}`),
			handle: (_request, [, id, requestId]) => {
				const known = [offer, accessRequest].find(
					(status) =>
						status &&
						String(status.sessionId) === id &&
						String(status.requestId) === requestId
				);
				return known ? ok(known) : null;
			}
		},
		{
			method: 'POST',
			path: caseHandoverPath(`/${PRACTICE_ID_SEGMENT}/withdraw`),
			handle: (_request, [, id, requestId]) => {
				if (!isCase(id) || String(offer?.requestId) !== requestId) {
					return null;
				}
				const withdrawn: CaseHandoverStatus = {
					...offer!,
					status: 'WITHDRAWN'
				};
				offer = null;
				return ok(withdrawn);
			}
		},
		// The practice calendar (FE#2545). Its reads would show the real
		// calendar, links and colleagues; its writes stay in memory.
		{
			method: 'GET',
			path: calendarPath('/entries'),
			viewWide: true,
			handle: ({ url }) => ok(entriesIn(url))
		},
		{
			// Only the supervisors of the practice case (the Supervision
			// tour's appointment, FE#2545); otherwise no colleagues, so their
			// calendars and auto-accept stay out.
			method: 'GET',
			path: calendarPath('/colleagues'),
			viewWide: true,
			handle: () =>
				ok({
					visibilityScope: 'AGENCY',
					showAskerUsernames: false,
					colleagues: practiceCase.supervisors
						.map((s) => supervisorPerson(s.supervisorConsultantId))
						.filter((person): person is PracticePerson => !!person)
						.map((person) => ({
							id: person.id,
							displayName: person.displayName,
							agencyName: script.names.agency,
							relation: 'SAME_AGENCY' as const,
							internalChat: true
						}))
				} satisfies CalendarColleaguesDTO)
		},
		{
			method: 'POST',
			path: calendarPath('/colleague-appointments'),
			viewWide: true,
			handle: async ({ body }) => saveWithSupervisor(await body())
		},
		{
			method: 'PUT',
			path: calendarPath(
				`/colleague-appointments/${PRACTICE_STRING_SEGMENT}`
			),
			handle: async ({ body }, [, id]) =>
				saveWithSupervisor(await body(), id)
		},
		{
			method: 'GET',
			path: calendarPath('/colleagues/[^/]+/entries'),
			viewWide: true,
			handle: () => ok([])
		},
		{
			method: 'GET',
			path: calendarPath('/auto-accept'),
			viewWide: true,
			handle: () => ok({ colleagueIds: [] })
		},
		{
			// No feed and no import: the practice calendar is not synced.
			method: 'GET',
			path: calendarPath('/sync'),
			viewWide: true,
			handle: () =>
				ok({
					feedUrl: '',
					importConfigured: false
				} satisfies CalendarSyncDTO)
		},
		{
			method: 'GET',
			path: calendarPath('/consultation-hours'),
			viewWide: true,
			handle: () => ok(consultationHours)
		},
		{
			method: 'PUT',
			path: calendarPath('/consultation-hours'),
			viewWide: true,
			practiceOnlyWrite: true,
			handle: async ({ body }) => {
				// SAFETY: the practice consultation-hours editor sends this DTO;
				// the windows check below rejects anything else.
				const next = (await body()) as CalendarConsultationHoursDTO;
				if (!next || !Array.isArray(next.windows)) return noContent();
				const wasOn = consultationHours.autoAccept;
				consultationHours = {
					windows: next.windows,
					autoAccept: next.autoAccept ?? consultationHours.autoAccept,
					noticeDays: next.noticeDays ?? consultationHours.noticeDays,
					slotMinutes:
						next.slotMinutes ?? consultationHours.slotMinutes
				};
				if (consultationHours.autoAccept && !wasOn) {
					hooks.onAutoAcceptOn?.();
				}
				return ok(consultationHours);
			}
		},
		{
			method: 'GET',
			path: calendarPath('/consultation-hours/once'),
			viewWide: true,
			handle: () => ok([] satisfies CalendarConsultationOnceDTO[])
		},
		{
			method: 'GET',
			path: calendarPath('/working-hours'),
			viewWide: true,
			handle: () => ok(workingHours)
		},
		// UserService#1845: the practice world has no group booking (no
		// create route), so it names no capability and none is offered.
		{
			method: 'GET',
			path: calendarPath('/group-appointments/availability'),
			viewWide: true,
			handle: () => ok({})
		},
		{
			method: 'PUT',
			path: calendarPath('/working-hours'),
			viewWide: true,
			practiceOnlyWrite: true,
			handle: async ({ body }) => {
				// SAFETY: the practice working-hours dialog sends this DTO;
				// the windows check below rejects anything else.
				const next = (await body()) as CalendarWorkingHoursDTO | null;
				if (!next || !Array.isArray(next.windows)) return noContent();
				workingHours = {
					windows: next.windows,
					holidayRegion: next.holidayRegion ?? null,
					exceptions: workingHours.exceptions
				};
				// A pause is the gap between a day's two windows.
				const perDay = new Map<number, number>();
				next.windows.forEach(({ weekday }) =>
					perDay.set(weekday, (perDay.get(weekday) ?? 0) + 1)
				);
				if ([...perDay.values()].some((count) => count > 1)) {
					hooks.onWorkingHoursPauseSaved?.();
				}
				return ok(workingHours);
			}
		},
		{
			// "Abwesenheit" (FE#2303): kept in memory and shown as an entry;
			// the real profile is never switched to absent.
			method: 'PUT',
			path: at(endpoints.setAbsence),
			viewWide: true,
			practiceOnlyWrite: true,
			handle: async ({ body }) => {
				// SAFETY: only the practice absence form sends here; every
				// field is optional and read with a fallback below.
				const next = (await body()) as {
					absent?: boolean;
					start?: string;
					end?: string;
				} | null;
				calendar = calendar.filter((entry) => entry.type !== 'ABSENCE');
				if (next?.absent && next.start && next.end) {
					calendar = [
						...calendar,
						{
							id: calendarId('absence'),
							type: 'ABSENCE',
							start: localMidnight(next.start).toISOString(),
							end: localMidnight(next.end, 1).toISOString(),
							ownerId: counsellor.userId,
							allDay: true,
							movable: false
						}
					];
					hooks.onAbsenceSaved?.();
				}
				return noContent();
			}
		},
		{
			method: 'GET',
			path: calendarPath('/proposals'),
			viewWide: true,
			handle: () => ok({ sent: [], received: [] })
		},
		{
			method: 'POST',
			path: calendarPath('/blockers'),
			viewWide: true,
			practiceOnlyWrite: true,
			handle: async ({ body }) => createBlocker(await body())
		},
		{
			method: 'PUT',
			path: calendarPath(`/blockers/${PRACTICE_STRING_SEGMENT}`),
			handle: async ({ body }, [, id]) => {
				const slot = await body();
				const moved = moveEntry(id, 'BLOCKER', slot?.start, slot?.end);
				return moved ? ok([moved]) : null;
			}
		},
		{
			method: 'DELETE',
			path: calendarPath(`/blockers/${PRACTICE_STRING_SEGMENT}`),
			handle: (_request, [, id]) => {
				if (!isCalendarEntry(id, 'BLOCKER')) return null;
				calendar = calendar.filter((entry) => entry.id !== id);
				return noContent();
			}
		},
		{
			method: 'GET',
			path: atSession(endpoints.sessionAppointments),
			handle: (_request, [, id]) =>
				isCase(id) ? ok(appointments().map(asAppointment)) : null
		},
		{
			method: 'POST',
			path: atSession(endpoints.sessionAppointments),
			handle: async ({ body }, [, id]) =>
				isCase(id) ? createAppointment(await body()) : null
		},
		{
			method: 'PUT',
			path: atSession(
				endpoints.sessionAppointments,
				`/${PRACTICE_STRING_SEGMENT}`
			),
			handle: async ({ body }, [, id, appointmentId]) => {
				if (!isCase(id)) return null;
				// SAFETY: only the practice reschedule dialog posts here, with
				// a slot it built itself; moveEntry ignores a missing one.
				const slot = (await body()) as SessionAppointmentSlot | null;
				const moved = moveEntry(
					appointmentId,
					'APPOINTMENT',
					slot?.startTime,
					slot?.endTime
				);
				return moved ? ok(asAppointment(moved)) : null;
			}
		},
		{
			method: 'POST',
			path: atSession(
				endpoints.sessionAppointments,
				`/${PRACTICE_STRING_SEGMENT}/cancel`
			),
			handle: (_request, [, id, appointmentId]) => {
				const entry = isCase(id)
					? enquiryAppointment(appointmentId)
					: undefined;
				if (!entry) return null;
				calendar = calendar.filter((e) => e.id !== appointmentId);
				hooks.onAppointmentCancelled?.(appointmentId);
				return ok({ ...asAppointment(entry), status: 'CANCELLED' });
			}
		},
		{
			method: 'POST',
			path: atSession(endpoints.sessionDirectInvitations),
			handle: async ({ body }, [, id]) =>
				isCase(id)
					? createInvitation(
							// SAFETY: the practice invite dialog posts a
							// SessionDirectInvitationBody; unknown ids find no appointment.
							(await body()) as SessionDirectInvitationBody | null
						)
					: null
		},
		{
			// "Links ohne Termin": the practice world has none.
			method: 'GET',
			path: at(endpoints.directLinks),
			viewWide: true,
			handle: () => ok([] satisfies DirectLinkDTO[])
		},
		{
			// The session list's "next appointments": the practice ones only.
			method: 'GET',
			path: at(endpoints.upcomingAppointments),
			viewWide: true,
			handle: () => ok(appointments().map(asAppointment))
		},
		{
			method: 'GET',
			path: at(endpoints.consultantEnquiriesBase, 'counts'),
			viewWide: true,
			handle: () => {
				const registered = enquiryCount(false);
				const anonymous = enquiryCount(true);
				return ok({
					registered,
					anonymous,
					uniqueCount: registered.count + anonymous.count
				});
			}
		},
		{
			method: 'GET',
			path: at(endpoints.consultantEnquiriesBase, 'registered'),
			viewWide: true,
			handle: () => sessionList(STATUS_ENQUIRY)
		},
		{
			method: 'GET',
			path: at(endpoints.consultantEnquiriesBase, 'anonymous'),
			viewWide: true,
			handle: () => sessionList(STATUS_ENQUIRY, true)
		},
		{
			method: 'GET',
			path: at(endpoints.consultantSessions),
			viewWide: true,
			handle: () => sessionList(STATUS_ACTIVE)
		},
		{
			method: 'GET',
			path: at(endpoints.myMessagesBase, 'archive'),
			viewWide: true,
			handle: () => noContent()
		},
		{
			// FE#2545: the placeholders of deleted advice seekers in "Meine
			// Beratungen" and "Archiv" (with `?archived=true`). The practice
			// world has none; the real ones stay out of the practice lists.
			method: 'GET',
			path: at(endpoints.consultantDeletedAskerSessions),
			viewWide: true,
			handle: () => ok([])
		},
		{
			method: 'GET',
			path: at(endpoints.sessionRooms, `/${PRACTICE_ID_SEGMENT}`),
			handle: (_request, [, id]) =>
				isCase(id)
					? ok(roomList())
					: isColleagueCase(id)
						? ok({ sessions: [colleagueItem()] })
						: null
		},
		{
			method: 'GET',
			path: at(endpoints.sessionRooms),
			handle: ({ url }) => {
				const roomIds = (url.searchParams.get('roomIds[]') || '')
					.split(',')
					.filter(Boolean);
				if (!roomIds.length || !roomIds.every(isPracticeRoomId)) {
					return null;
				}
				const sessions = [
					...(roomIds.includes(practiceCase.session.matrixRoomId)
						? roomList().sessions
						: []),
					...(circle && roomIds.includes(circle.matrixRoomId)
						? [circleItem()]
						: []),
					...(roomIds.includes(PRACTICE_COLLEAGUE_ROOM_ID)
						? [colleagueItem()]
						: [])
				];
				return sessions.length ? ok({ sessions }) : noContent();
			}
		},
		// The Gesprächskreis flow (FE#2545): topics and co-moderators of the
		// create screen, the create itself, and the circle's own reads.
		{
			method: 'GET',
			path: at(endpoints.agencyTopics),
			viewWide: true,
			handle: () => {
				const topic = createPracticeTopic(script.names.topic);
				return ok([
					{ id: topic.id, name: topic.name }
				] satisfies AgencyService.Schemas.AgencyTopicsDTO[]);
			}
		},
		{
			method: 'GET',
			path: at(endpoints.chatSeriesBase, 'consultants'),
			viewWide: true,
			handle: () =>
				ok(
					practiceColleagues().map((person) => ({
						consultantId: person.id,
						firstName: person.firstName,
						lastName: person.lastName,
						displayName: person.displayName,
						username: person.username
					}))
				)
		},
		{
			// The create screen's colleague picker: practice colleagues only.
			method: 'GET',
			path: at(endpoints.internalSubsetChat, '/recipients'),
			viewWide: true,
			handle: () =>
				ok(
					practiceColleagues().map((person) => ({
						consultantId: person.id,
						displayName: person.displayName,
						agencies: [
							{
								id: PRACTICE_AGENCY_ID,
								name: script.names.agency
							}
						]
					})) satisfies InternalChatColleague[]
				)
		},
		{
			method: 'POST',
			path: at(
				endpoints.groupChatBase,
				`(?:${escapeRegExp(GROUP_CHAT_API.CREATEV2)}|${escapeRegExp(GROUP_CHAT_API.CREATE)})`
			),
			viewWide: true,
			practiceOnlyWrite: true,
			// The circle room is seeded only for the Gesprächskreis start.
			handle: async ({ body }) =>
				start === 'groupCircle' ? createCircle(await body()) : null
		},
		{
			method: 'GET',
			path: at(endpoints.chatRoom, `/${PRACTICE_ID_SEGMENT}`),
			handle: (_request, [, id]) =>
				isCircle(id) ? ok({ sessions: [circleItem()] }) : null
		},
		{
			method: 'GET',
			path: at(endpoints.groupChatBase, PRACTICE_ID_SEGMENT),
			handle: (_request, [, id]) =>
				isCircle(id)
					? ok({
							id: circle!.id,
							active: circle!.active,
							matrixRoomId: circle!.matrixRoomId,
							bannedUsers: []
						})
					: null
		},
		{
			// The circle's moderator, read by its card and waiting room.
			method: 'GET',
			path: at(endpoints.groupChatBase, `${PRACTICE_ID_SEGMENT}/members`),
			handle: (_request, [, id]) =>
				isCircle(id)
					? ok({
							members: [
								{
									userId: counsellor.userId,
									username: counsellor.userName,
									displayName:
										counsellorAsSessionConsultant(
											counsellor
										).displayName,
									role: 'CONSULTANT' as const
								},
								...coModerators.map((person) => ({
									userId: person.id,
									username: person.username,
									displayName: person.displayName,
									role: 'CONSULTANT' as const
								}))
							]
						} satisfies UserService.Schemas.ChatMembersResponseDTO)
					: null
		},
		{
			// A single meeting: no series dates.
			method: 'GET',
			path: at(
				endpoints.chatSeriesBase,
				`${PRACTICE_ID_SEGMENT}/occurrences`
			),
			handle: (_request, [, id]) => (isCircle(id) ? ok([]) : null)
		},
		{
			// "Video-Call starten" in the waiting room: the circle opens and
			// its moderator is in. No call starts; the flow only shows its button.
			method: 'PUT',
			path: at(
				endpoints.groupChatBase,
				`${PRACTICE_ID_SEGMENT}${escapeRegExp(GROUP_CHAT_API.START)}`
			),
			handle: (_request, [, id]) => {
				if (!isCircle(id)) return null;
				if (!circle!.active) {
					circle = { ...circle!, active: true, subscribed: true };
					hooks.onCircleStarted?.(circle.id);
				}
				return noContent();
			}
		},
		{
			// "Speichern" in the circle's "Chat-Einstellungen": the circle
			// takes what was set, in memory. The medium stays video, as at
			// the create.
			method: 'PUT',
			path: at(
				endpoints.groupChatBase,
				`${PRACTICE_ID_SEGMENT}${escapeRegExp(GROUP_CHAT_API.UPDATE)}`
			),
			handle: async ({ body }, [, id]) =>
				isCircle(id) ? updateCircle(await body()) : null
		},
		{
			// "Chat beenden": the meeting ends and its members leave the
			// room. A series stays in the list for its next date; nobody
			// real is removed or notified.
			method: 'PUT',
			path: at(
				endpoints.groupChatBase,
				`${PRACTICE_ID_SEGMENT}${escapeRegExp(GROUP_CHAT_API.STOP)}`
			),
			handle: (_request, [, id]) => {
				if (!isCircle(id)) return null;
				if (circle!.active) {
					const stopped = circle!.id;
					circle = circle!.repetitive
						? { ...circle!, active: false, subscribed: false }
						: null;
					hooks.onCircleStopped?.(stopped);
				}
				return noContent();
			}
		},
		{
			method: 'PUT',
			path: at(endpoints.sessionBase, `/new/${PRACTICE_ID_SEGMENT}`),
			handle: (_request, [, id]) => accept(id)
		},
		{
			// Live chats take their own assignment path (#774).
			method: 'PUT',
			path: atSession(endpoints.acceptAnonymousEnquiry),
			handle: (_request, [, id]) => accept(id)
		},
		{
			// "Chat beenden" of the running practice live chat: it is done
			// and leaves the list, as on the server (status DONE).
			method: 'PUT',
			path: atSession(endpoints.finishAnonymousConversation),
			handle: (_request, [, id]) => {
				if (!isCase(id) || !isLiveChat()) return null;
				if (practiceCase.session.status === STATUS_ACTIVE) {
					practiceCase = {
						...practiceCase,
						session: {
							...practiceCase.session,
							status: STATUS_FINISHED
						}
					};
					hooks.onLiveChatEnded?.(practiceCase.session.id);
				}
				return noContent();
			}
		},
		{
			// The queue position poll of a waiting live chat.
			method: 'GET',
			path: atSession(endpoints.anonymousEnquiryDetails),
			handle: (_request, [, id]) =>
				isCase(id)
					? ok({
							numAvailableConsultants: 1,
							peopleAhead: 0,
							status:
								practiceCase.session.status === STATUS_ENQUIRY
									? 'NEW'
									: 'IN_PROGRESS'
						})
					: null
		},
		{
			method: 'GET',
			path: atSession(endpoints.teamDiscussion),
			handle: (_request, [, id]) =>
				isCase(id)
					? practiceCase.teamDiscussion
						? ok(
								practiceCase.teamDiscussion satisfies TeamDiscussion
							)
						: noContent()
					: null
		},
		{
			method: 'POST',
			path: atSession(endpoints.teamDiscussion),
			// Switches the team chat on (creates it, or reopens a CLOSED one
			// of the open enquiry, FE#2491) and joins an OPEN one.
			handle: (_request, [, id]) => {
				if (!isCase(id)) return null;
				const enquiry = practiceCase.session.status === STATUS_ENQUIRY;
				const previous = practiceCase.teamDiscussion;
				const switchesOn =
					enquiry && (!previous || previous.status === 'CLOSED');
				const teamDiscussion: TeamDiscussion = switchesOn
					? {
							matrixRoomId: PRACTICE_TEAM_ROOM_ID,
							status: 'OPEN'
						}
					: (previous ?? {
							matrixRoomId: PRACTICE_TEAM_ROOM_ID,
							status: 'ARCHIVED'
						});
				practiceCase = { ...practiceCase, teamDiscussion };
				if (switchesOn) hooks.onTeamChatSwitchedOn?.(teamDiscussion);
				return ok(teamDiscussion);
			}
		},
		{
			// FE#2491 "Team-Chat ausschalten": the room stays, read-only for
			// everyone. Answers are 2xx only, so an archived or missing
			// discussion is left as it is instead of the real 409.
			method: 'DELETE',
			path: atSession(endpoints.teamDiscussion),
			handle: (_request, [, id]) => {
				if (!isCase(id)) return null;
				const current = practiceCase.teamDiscussion;
				if (current?.status === 'OPEN') {
					const teamDiscussion: TeamDiscussion = {
						...current,
						status: 'CLOSED',
						closedDate: new Date(now()).toISOString()
					};
					practiceCase = { ...practiceCase, teamDiscussion };
					hooks.onTeamChatSwitchedOff?.(teamDiscussion);
				}
				return noContent();
			}
		},
		{
			// FE#2491: read-only join of a CLOSED/ARCHIVED discussion.
			method: 'POST',
			path: atSession(
				(sessionId) => `${endpoints.teamDiscussion(sessionId)}/join`
			),
			handle: (_request, [, id]) =>
				isCase(id)
					? practiceCase.teamDiscussion
						? ok(
								practiceCase.teamDiscussion satisfies TeamDiscussion
							)
						: noContent()
					: null
		},
		{
			method: 'GET',
			path: at(
				endpoints.sessionBase,
				`/${PRACTICE_ID_SEGMENT}/supervisors`
			),
			handle: (_request, [, id]) =>
				isCase(id)
					? ok(
							practiceCase.supervisors satisfies UserService.Schemas.SessionSupervisorResponseDTO[]
						)
					: isCircle(id)
						? ok([])
						: null
		},
		{
			method: 'POST',
			path: at(
				endpoints.sessionBase,
				`/${PRACTICE_ID_SEGMENT}/supervisors`
			),
			handle: async (request, [, id]) => {
				if (!isCase(id)) return null;
				const body = await request.body();
				const person = supervisorPerson(body?.supervisorConsultantId);
				if (
					!person ||
					practiceCase.supervisors.some(
						(s) => s.supervisorConsultantId === person.id
					)
				) {
					// Only the practice supervisors exist here; nothing else is added.
					return noContent();
				}
				const supervisor = supervisorFor(
					person,
					typeof body.notes === 'string' ? body.notes : null
				);
				setSupervisors([...practiceCase.supervisors, supervisor]);
				hooks.onSupervisorAdded?.(supervisor);
				return ok(supervisor);
			}
		},
		{
			method: 'PUT',
			path: at(
				endpoints.sessionBase,
				`/${PRACTICE_ID_SEGMENT}/supervisors/${PRACTICE_ID_SEGMENT}`
			),
			handle: async (request, [, id, supervisorId]) =>
				isCase(id)
					? replaceSupervisor(supervisorId, await request.body())
					: null
		},
		{
			method: 'GET',
			path: at(endpoints.agencyConsultants),
			handle: ({ url }) =>
				Number(url.searchParams.get('agencyId')) === PRACTICE_AGENCY_ID
					? ok(
							[
								script.cast.colleague,
								...practiceSupervisors()
							].map((person) => ({
								consultantId: person.id,
								firstName: person.firstName,
								lastName: person.lastName,
								displayName: person.displayName,
								username: person.username,
								// The colleague is in the practice team room:
								// with the id the @-mention list reaches her.
								...(person.id === script.cast.colleague.id && {
									matrixUserId: person.matrixUserId
								}),
								isSupervisor: !!supervisorPerson(person.id)
							})) satisfies Consultant[]
						)
					: null
		},
		{
			method: 'GET',
			path: at(endpoints.agencyServiceBase, `/${PRACTICE_ID_SEGMENT}`),
			handle: (_request, [, id]) =>
				Number(id) === PRACTICE_AGENCY_ID
					? ok([
							{
								id: PRACTICE_AGENCY_ID,
								name: script.names.agency,
								postcode: '00000',
								city: '',
								description: '',
								teamAgency: true,
								offline: false,
								consultingType:
									practiceCase.session.consultingType
							} satisfies AgencyService.Schemas.AgencyResponseDTO
						])
					: null
		},
		// Drafts: every scope (including the shared index row) lives in memory
		// while practising, so real drafts are neither shown nor rewritten.
		{
			method: 'GET',
			path: at(endpoints.userDrafts, '/single'),
			viewWide: true,
			duringDrain: isIsolatedDraftRequest,
			handle: ({ url }) => {
				const draft = drafts.get(
					url.searchParams.get('scopeKey') || ''
				);
				return draft ? ok(draft) : noContent();
			}
		},
		{
			method: 'GET',
			path: at(endpoints.userDrafts),
			viewWide: true,
			handle: ({ url }) =>
				ok({
					items: [...drafts.values()],
					page: Number(url.searchParams.get('page') || 0),
					perPage: Number(url.searchParams.get('perPage') || 200)
				} satisfies IUserDraftFeedResponse)
		},
		{
			method: 'PATCH',
			path: at(endpoints.userDrafts),
			viewWide: true,
			duringDrain: isIsolatedDraftRequest,
			handle: async ({ url, body }) => {
				const scopeKey = url.searchParams.get('scopeKey') || '';
				// Stamped like the server does: the Zeitstrahl sorts by it.
				drafts.set(scopeKey, {
					...(await body()),
					scopeKey,
					updatedAt: new Date(now()).toISOString()
				});
				return noContent();
			}
		},
		{
			method: 'DELETE',
			path: at(endpoints.userDrafts),
			viewWide: true,
			duringDrain: isIsolatedDraftRequest,
			handle: ({ url }) => {
				drafts.delete(url.searchParams.get('scopeKey') || '');
				return noContent();
			}
		},
		{
			method: 'GET',
			path: at(endpoints.eventNotifications),
			viewWide: true,
			handle: ({ url }) =>
				ok({
					items: [],
					unreadCount: 0,
					page: Number(url.searchParams.get('page') || 0),
					perPage: Number(url.searchParams.get('perPage') || 20)
				} satisfies EventNotificationFeedResponse)
		},
		{
			method: 'GET',
			path: at(endpoints.eventNotifications, '/unread-count'),
			viewWide: true,
			handle: () =>
				ok({ unreadCount: 0 } satisfies Pick<
					EventNotificationFeedResponse,
					'unreadCount'
				>)
		},
		{
			method: 'PATCH',
			path: at(endpoints.eventNotifications, '/active-view'),
			handle: async ({ body }) =>
				isPracticeRoomId((await body())?.roomId) ? noContent() : null
		},
		{
			method: 'POST',
			path: at(endpoints.eventNotifications, '/message-events'),
			handle: async ({ body }) =>
				isPracticeRoomId((await body())?.roomId) ? noContent() : null
		},
		{
			method: 'POST',
			path: atSession(endpoints.matrixSyncRegister),
			handle: (_request, [, id]) =>
				isPracticeId(id) ? noContent() : null
		},
		// Crash reports from the practice view may quote practice content.
		{
			method: 'POST',
			path: at(endpoints.error),
			viewWide: true,
			handle: () => noContent()
		},
		// Erstantwort "add e-mail": accepted and discarded, never persisted.
		{
			method: 'PUT',
			path: at(endpoints.email),
			viewWide: true,
			handle: () => noContent()
		}
	];

	return {
		async handle(input, init, options = {}) {
			const request = parseRequest(input, init);
			const block = (): never => {
				throw new PracticeBlockedRequestError({
					method: request.method,
					url: redactUrl(request.url.href),
					channel: 'fetch',
					reason: 'default-deny'
				});
			};
			for (const route of routes) {
				if (route.method !== request.method) continue;
				const match = request.url.pathname.match(route.path);
				if (!match) continue;
				if (
					route.viewWide &&
					options.practiceAddressedOnly &&
					!route.duringDrain?.(request)
				) {
					// A view-wide practice write carries no practice id, so
					// forwarding it would reach the real backend. A route with
					// `duringDrain` already decides which requests are its own.
					if (
						route.practiceOnlyWrite ||
						(!route.duringDrain && !isSafeMethod(request.method))
					)
						block();
					continue;
				}
				const response = await route.handle(request, match);
				if (!response && route.practiceOnlyWrite) block();
				if (response) {
					served.push({
						method: request.method,
						url: request.url.href,
						status: response.status
					});
				}
				return response;
			}
			return null;
		},
		getCase: () => practiceCase,
		served,
		reset
	};
};
