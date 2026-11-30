/**
 * FE#2494 *4 (Frank, 30.11.2026): a colleague reading a Teamberatung case
 * takes it over himself. It reuses the Case Handover "request access" (PULL)
 * with the reason TEAM_TAKEOVER: the server always asks the advice seeker,
 * and only after "Zustimmen" does the colleague become the counsellor.
 */
import { useState } from 'react';
import {
	apiGetCaseHandoverStatus,
	apiRequestCaseHandoverAccess,
	CaseHandoverStatus
} from '../../api/apiCaseHandover';
import {
	clearCaseHandoverOperationIfMatches,
	getOrCreateCaseHandoverOperation
} from './caseHandoverOperationStore';

export const TEAM_TAKEOVER_REASON = 'TEAM_TAKEOVER';

/** The colleague's own takeover waits for the advice seeker's answer. */
export const isPendingTeamTakeover = (
	status: CaseHandoverStatus | null | undefined
): boolean =>
	status?.accessType === 'TAKEOVER' &&
	(status.status === 'PENDING_CLIENT_CONSENT' || status.status === 'PENDING');

export interface TeamTakeover {
	pending: boolean;
	failed: boolean;
	onRequest: () => void;
}

export const useTeamTakeover = ({
	enabled,
	sessionId,
	actorId,
	status,
	onStatusChange
}: {
	/** Only a colleague reading a Teamberatung case. */
	enabled: boolean;
	sessionId?: number;
	actorId?: string;
	status?: CaseHandoverStatus | null;
	onStatusChange?: (status: CaseHandoverStatus) => void;
}): TeamTakeover | undefined => {
	const [sending, setSending] = useState(false);
	const [failed, setFailed] = useState(false);

	const revision = status?.ownershipRevision;
	const onRequest = () => {
		if (!sessionId || !actorId || revision === undefined) {
			setFailed(true);
			return;
		}
		setSending(true);
		setFailed(false);
		const operation = getOrCreateCaseHandoverOperation({
			actorId,
			sessionId,
			kind: 'PULL',
			expectedOwnershipRevision: revision,
			reasonCode: TEAM_TAKEOVER_REASON,
			explanation: ''
		});
		void send(operation);
	};

	const send = async (
		operation: ReturnType<typeof getOrCreateCaseHandoverOperation>
	) => {
		let next: CaseHandoverStatus | undefined;
		try {
			next = await apiRequestCaseHandoverAccess(
				operation.sessionId,
				TEAM_TAKEOVER_REASON,
				'',
				operation.expectedOwnershipRevision,
				operation.operationId
			);
			clearCaseHandoverOperationIfMatches(
				operation,
				operation.operationId
			);
		} catch {
			setFailed(true);
			// A conflict or refusal: show what the server holds now.
			try {
				next = await apiGetCaseHandoverStatus(operation.sessionId);
			} catch {
				next = undefined;
			}
		} finally {
			setSending(false);
		}
		if (next) onStatusChange?.(next);
	};

	if (!enabled) return undefined;
	return {
		pending: sending || isPendingTeamTakeover(status),
		failed,
		onRequest
	};
};
