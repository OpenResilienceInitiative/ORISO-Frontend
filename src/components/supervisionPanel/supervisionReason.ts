/**
 * The reason a supervisor sits on a case (ADR-008), as the supervision
 * panel shows it in the channel pennant's details — never as a banner in
 * the chat: it is a legal/audit record, not conversation.
 *
 * UserService stores the reason code and a justification together in the
 * supervisor's `notes` column. The `notes` text is an internal payload and
 * is never shown; the standing (auto-assigned) supervisor carries a fixed
 * English justification that must not reach the screen either.
 */
import type { SessionSupervisor } from '../../api/apiGetSessionSupervisors';

/** `SessionSupervisorFacade.STANDING_SUPERVISION_JUSTIFICATION` (UserService). */
export const STANDING_SUPERVISION_JUSTIFICATION =
	'Standing supervision assignment (agency-admin configured)';

/** ADR-008's four reasons → i18n keys (same keys as UserService's enum). */
const REASON_LABEL_KEYS = {
	PEER_SUPPORT: 'supervision.reason.peerSupport',
	CLINICAL_OVERSIGHT: 'supervision.reason.clinicalOversight',
	SAFEGUARDING_U25: 'supervision.reason.safeguardingU25',
	TRAINING: 'supervision.reason.training'
} as const satisfies Record<string, `supervision.reason.${string}`>;

const isReasonCode = (code: string): code is keyof typeof REASON_LABEL_KEYS =>
	Object.prototype.hasOwnProperty.call(REASON_LABEL_KEYS, code);

export interface SupervisionReasonDescription {
	/** Localised reason label. */
	labelKey?: string;
	/** What the person who added the supervisor wrote. */
	justification?: string;
}

export interface DescribeOptions {
	/**
	 * Show what the person who added the supervisor wrote. Before FE#2843
	 * only the supervisor ever saw it; the counsellor gets the reason label.
	 */
	withJustification: boolean;
}

export const describeSupervisionReason = (
	entry:
		| Pick<SessionSupervisor, 'reasonCode' | 'justification' | 'notes'>
		| null
		| undefined,
	{ withJustification }: DescribeOptions = { withJustification: true }
): SupervisionReasonDescription | null => {
	if (!entry) {
		return null;
	}
	const justification = withJustification
		? (entry.justification?.trim() ?? '')
		: '';
	const isStanding =
		entry.justification?.trim() === STANDING_SUPERVISION_JUSTIFICATION ||
		(entry.notes ?? '').includes(STANDING_SUPERVISION_JUSTIFICATION);
	if (isStanding) {
		return { labelKey: 'supervision.reason.standing' };
	}
	const labelKey =
		entry.reasonCode && isReasonCode(entry.reasonCode)
			? REASON_LABEL_KEYS[entry.reasonCode]
			: undefined;
	if (!labelKey && !justification) {
		return null;
	}
	const description: SupervisionReasonDescription = {};
	if (labelKey) {
		description.labelKey = labelKey;
	}
	if (justification) {
		description.justification = justification;
	}
	return description;
};

/** One short line: "Fachliche Supervision – Fall stockt seit drei Wochen". */
export const formatSupervisionReason = (
	description: SupervisionReasonDescription | null,
	translate: (key: string) => string
): string | null => {
	if (!description) {
		return null;
	}
	const parts = [
		description.labelKey ? translate(description.labelKey) : null,
		description.justification ?? null
	].filter((part): part is string => !!part);
	return parts.length > 0 ? parts.join(' – ') : null;
};

/**
 * Whose reason the panel shows: the viewer's own assignment for a
 * supervisor; for the counsellor the supervisor the header names (matched
 * by Matrix id), else the first one.
 */
export const pickSupervisionReasonEntry = <
	T extends Pick<
		SessionSupervisor,
		'supervisorConsultantId' | 'supervisorMatrixUserId'
	>
>({
	supervisors,
	viewerUserId,
	isSupervisor,
	counterpartMatrixUserId
}: {
	supervisors: T[];
	viewerUserId: string | undefined;
	isSupervisor: boolean;
	counterpartMatrixUserId: string | undefined;
}): T | undefined => {
	if (isSupervisor) {
		return supervisors.find(
			(s) => s.supervisorConsultantId === viewerUserId
		);
	}
	return (
		supervisors.find(
			(s) =>
				!!counterpartMatrixUserId &&
				s.supervisorMatrixUserId === counterpartMatrixUserId
		) ?? supervisors[0]
	);
};
