import { endpoints } from '../resources/scripts/endpoints';
import {
	ListItemInterface,
	ListItemsResponseInterface
} from '../globalState/interfaces';
import {
	fetchData,
	FETCH_ERRORS,
	FETCH_METHODS,
	FETCH_SUCCESS
} from './fetchData';

export type CaseHandoverStatusValue =
	| 'NOT_REQUESTED'
	| 'PENDING'
	| 'PENDING_CLIENT_CONSENT'
	| 'PENDING_RECIPIENT_ACCEPTANCE'
	| 'RECIPIENT_DECLINED'
	| 'GRANTED_PENDING_CLIENT_OPTOUT'
	| 'GRANTED'
	| 'DENIED'
	| 'CLIENT_CONSENT_DECLINED'
	| 'RECLAIMED'
	| 'EXPIRED'
	/** The offering counsellor took a colleague offer back before it was settled. */
	| 'WITHDRAWN'
	/**
	 * Client-side only, never sent by the server: the decision was refused
	 * with 409 because the case owner changed after the request was created.
	 */
	| 'OWNER_CHANGED'
	| (string & {});

/** Statuses that end a request; anything else (incl. unknown) stays open. */
const CLOSED_CASE_HANDOVER_STATUSES: readonly string[] = [
	'NOT_REQUESTED',
	'RECIPIENT_DECLINED',
	'GRANTED',
	'DENIED',
	'CLIENT_CONSENT_DECLINED',
	'RECLAIMED',
	'EXPIRED',
	'WITHDRAWN',
	'OWNER_CHANGED'
];

/**
 * A counsellor took back their own access request (PULL) while the advice
 * seeker's consent was pending. The advice seeker's status carries no
 * direction, only the audit outcome; staff statuses carry both.
 */
export const isWithdrawnAccessRequest = (
	status: Pick<CaseHandoverStatus, 'status' | 'direction' | 'auditOutcome'>
) =>
	status.status === 'WITHDRAWN' &&
	(status.direction === 'PULL' ||
		status.auditOutcome === 'ACCESS_REQUEST_WITHDRAWN');

/** Pending requests retain their decision controls and feed acknowledgement. */
export const isPendingCaseHandoverStatus = (status: CaseHandoverStatusValue) =>
	!CLOSED_CASE_HANDOVER_STATUSES.includes(status);

export type CaseHandoverConsentValue = 'OPT_IN' | 'OPT_OUT' | 'NONE' | 'SILENT';

/** Whether the counsellor writes an explanation for a reason (FE#2040). Absent reads as OFF. */
export type CaseHandoverExplanationLevel = 'OFF' | 'OPTIONAL' | 'REQUIRED';

export interface CaseHandoverReason {
	code: string;
	label: string;
	explanationLevel?: CaseHandoverExplanationLevel;
	clientConsent?: CaseHandoverConsentValue;
	clientConsentRequired: boolean;
	accessAllowed?: boolean;
	policyAuthority?: string;
}

export interface CaseHandoverRowStatus {
	status: CaseHandoverStatusValue;
	canViewContent: boolean;
	hasRequest: boolean;
}

export interface CaseHandoverCandidate extends ListItemInterface {
	caseHandoverStatus?: CaseHandoverRowStatus | null;
}

type CaseHandoverCandidatesResponse = Omit<
	ListItemsResponseInterface,
	'sessions'
> & {
	sessions: CaseHandoverCandidate[];
};

export interface CaseHandoverStatus {
	requestId?: number;
	sessionId: number;
	status: CaseHandoverStatusValue;
	canViewContent: boolean;
	direction?: 'PULL' | 'PUSH';
	initiatorConsultantId?: string;
	recipientConsultantId?: string;
	recipientDecisionAt?: string;
	expectedOwnershipRevision?: number;
	ownershipRevision?: number;
	operationId?: string;
	reasonCode?: string;
	reasonLabel?: string;
	clientConsent?: CaseHandoverConsentValue;
	clientConsentRequired: boolean;
	policyAuthority?: string;
	auditOutcome?: string;
	createdAt?: string;
	resolvedAt?: string;
	/** The caller is the counsellor a takeover moved this case away from, and may take it back. */
	canReclaim?: boolean;
	/** CO_ACCESS ("advice needed") is read-only; the case stays with its owner. */
	accessType?: 'CO_ACCESS' | 'TAKEOVER' | (string & {});
	/** Naive UTC date-time; set for a granted CO_ACCESS. */
	expiresAt?: string;
	/** The viewer holds an open CO_ACCESS they may extend (#200). */
	canExtend?: boolean;
	/**
	 * Only on the owner's own status: the colleague offer they made that is
	 * still open, so it can be found (and withdrawn) again after a reload.
	 */
	openOffer?: CaseHandoverStatus | null;
}

export interface CaseHandoverBatchResult {
	sessionId: number;
	operationId: string;
	success: boolean;
	status?: CaseHandoverStatus;
	error?: string;
}

export interface CaseHandoverOperation {
	sessionId: number;
	expectedOwnershipRevision: number;
	operationId: string;
}

export interface CaseHandoverOfferInput {
	targetConsultantId: string;
	reasonCode: string;
	explanation?: string;
	expectedOwnershipRevision: number;
	operationId: string;
}

export const apiGetCaseHandoverReasons = async (): Promise<
	CaseHandoverReason[]
> =>
	fetchData({
		url: endpoints.caseHandoverReasons,
		method: FETCH_METHODS.GET
	});

export const apiGetCaseHandoverCandidates = async ({
	query,
	offset = 0,
	count = 15,
	archived = false,
	signal
}: {
	query: string;
	offset?: number;
	count?: number;
	archived?: boolean;
	signal?: AbortSignal;
}): Promise<CaseHandoverCandidatesResponse> => {
	const params = new URLSearchParams({
		query,
		offset: String(offset),
		count: String(count),
		archived: String(archived)
	});

	return fetchData({
		url: `${endpoints.caseHandoverCandidates}?${params.toString()}`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_ERRORS.FORBIDDEN],
		...(signal && { signal })
	});
};

export const apiGetCaseHandoverStatus = async (
	sessionId: number
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_ERRORS.FORBIDDEN]
	});

export const apiRequestCaseHandoverAccess = async (
	sessionId: number,
	reasonCode: string,
	explanation: string,
	expectedOwnershipRevision: number,
	operationId: string
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover`,
		method: FETCH_METHODS.POST,
		bodyData: JSON.stringify({
			reasonCode,
			explanation,
			expectedOwnershipRevision,
			operationId
		}),
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CONFLICT
		]
	});

export const apiReclaimCaseHandover = async (
	sessionId: number
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/reclaim`,
		method: FETCH_METHODS.POST,
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CONFLICT
		]
	});

export const apiRequestCaseHandoverBatchAccess = async (
	operations: CaseHandoverOperation[],
	reasonCode: string,
	explanation: string
): Promise<CaseHandoverBatchResult[]> =>
	fetchData({
		url: endpoints.caseHandoverBatch,
		method: FETCH_METHODS.POST,
		bodyData: JSON.stringify({ reasonCode, explanation, operations }),
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CONFLICT
		]
	});

export const apiCreateCaseHandoverOffer = async (
	sessionId: number,
	input: CaseHandoverOfferInput
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/offers`,
		method: FETCH_METHODS.POST,
		bodyData: JSON.stringify(input),
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CONFLICT
		]
	});

/**
 * A colleague this session may actually be offered to. The server applies the
 * same predicates `createOffer` enforces — same tenant, present, inside the
 * session's department (agency AND an overlapping topic), neither the current
 * owner nor a previous one — so the picker cannot show a name the offer would
 * reject with a 403 (FE #1262).
 */
export interface CaseHandoverRecipient {
	consultantId: string;
	displayName?: string;
	/**
	 * Tells two colleagues of the same name apart in the picker. UserService
	 * does not send these yet (follow-up to the searchable person picker);
	 * the picker shows them as soon as it does.
	 */
	username?: string;
	agencyName?: string;
}

export const apiGetCaseHandoverRecipients = async (
	sessionId: number
): Promise<CaseHandoverRecipient[]> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/recipients`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_ERRORS.FORBIDDEN]
	});

export const apiGetCaseHandoverRequestStatus = async (
	sessionId: number,
	requestId: number
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/${requestId}`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_ERRORS.FORBIDDEN, FETCH_ERRORS.NO_MATCH]
	});

export const apiDecideCaseHandoverRecipient = async (
	sessionId: number,
	requestId: number,
	approved: boolean
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/${requestId}/recipient-decision`,
		method: FETCH_METHODS.POST,
		bodyData: JSON.stringify({ approved }),
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CONFLICT
		]
	});

/**
 * The offering counsellor takes a colleague offer back while it is still open.
 * Idempotent on the server; 409 means the offer was already settled.
 */
export const apiWithdrawCaseHandoverOffer = async (
	sessionId: number,
	requestId: number
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/${requestId}/withdraw`,
		method: FETCH_METHODS.POST,
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CONFLICT
		]
	});

export const apiDecideCaseHandoverClientConsent = async (
	sessionId: number,
	requestId: number,
	approved: boolean
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/${requestId}/client-consent`,
		method: FETCH_METHODS.POST,
		bodyData: JSON.stringify({ approved }),
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.FORBIDDEN,
			// 409 is rejected with the response: its X-Reason says whether the
			// case owner changed (CASE_OWNER_CHANGED) or it was a plain conflict.
			FETCH_ERRORS.CONFLICT_WITH_RESPONSE
		]
	});

/** #200: adds the granted duration once to the colleague's co-access. */
export const apiExtendCaseHandoverCoAccess = async (
	sessionId: number
): Promise<CaseHandoverStatus> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/extend`,
		method: FETCH_METHODS.POST,
		responseHandling: [
			FETCH_SUCCESS.CONTENT,
			FETCH_ERRORS.CONFLICT,
			FETCH_ERRORS.FORBIDDEN
		]
	});

export interface CaseHandoverConsentPreference {
	sessionId: number;
	alwaysAskBeforeAdditionalAccess: boolean;
}

export const apiGetCaseHandoverConsentPreference = (
	sessionId: number
): Promise<CaseHandoverConsentPreference> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/consent-preference`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_ERRORS.FORBIDDEN]
	});

export const apiSaveCaseHandoverConsentPreference = (
	sessionId: number,
	alwaysAskBeforeAdditionalAccess: boolean
): Promise<CaseHandoverConsentPreference> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/consent-preference`,
		method: FETCH_METHODS.PUT,
		bodyData: JSON.stringify({ alwaysAskBeforeAdditionalAccess }),
		responseHandling: [
			FETCH_ERRORS.BAD_REQUEST,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_SUCCESS.CONTENT
		]
	});

/** FE#2400: what applies to the advice seeker's conversation now (UserService). */
export interface CaseHandoverConsentRule {
	sessionId: number;
	rule:
		| 'ASK_BEFORE_ACCESS'
		| 'INFORM'
		| 'ALWAYS_ASK'
		| 'TEAM_COUNSELLING'
		| 'NO_ADDITIONAL_ACCESS';
	someAccessWithoutAsking: boolean;
}

export const apiGetCaseHandoverConsentRule = (
	sessionId: number
): Promise<CaseHandoverConsentRule> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/case-handover/consent-rule`,
		method: FETCH_METHODS.GET,
		responseHandling: [FETCH_ERRORS.CATCH_ALL]
	});
