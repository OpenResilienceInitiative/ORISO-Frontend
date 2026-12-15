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

export const describeSupervisionReason = (
	entry:
		| Pick<SessionSupervisor, 'reasonCode' | 'justification' | 'notes'>
		| null
		| undefined
): SupervisionReasonDescription | null => {
	if (!entry) {
		return null;
	}
	const justification = entry.justification?.trim() ?? '';
	const isStanding =
		justification === STANDING_SUPERVISION_JUSTIFICATION ||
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
 * The reason as the supervision panel shows it to THIS viewer. Only a
 * supervisor sees it, and only their own assignment's reason: it is the
 * legal/audit record of why they may read the case. Counsellors see
 * nothing until product/privacy approves a wider disclosure (review of
 * FE#2847) — the classification alone (safeguarding, clinical oversight,
 * training) is sensitive.
 */
type ReasonSource = Pick<
	SessionSupervisor,
	'supervisorConsultantId' | 'reasonCode' | 'justification' | 'notes'
>;

export const supervisionReasonForViewer = ({
	supervisors,
	viewerUserId,
	isSupervisor
}: {
	supervisors: ReasonSource[];
	viewerUserId: string | undefined;
	isSupervisor: boolean;
}): SupervisionReasonDescription | null => {
	if (!isSupervisor || !viewerUserId) {
		return null;
	}
	return describeSupervisionReason(
		supervisors.find((s) => s.supervisorConsultantId === viewerUserId)
	);
};

export interface SupervisionPanelChrome {
	/**
	 * The one banner the supervision panel may show above its timeline: the
	 * "start chat" hint for a supervisor in an empty room. Never the reason.
	 */
	banner: 'startChat' | null;
	/** The reason for the pennant's details; `null` for everyone but the supervisor. */
	reason: SupervisionReasonDescription | null;
}

/** What the supervision panel shows besides its messages (FE#2843). */
export const supervisionPanelChrome = ({
	supervisors,
	supervisorsSessionId,
	activeSessionId,
	viewerUserId,
	isSupervisor,
	messageCount
}: {
	supervisors: ReasonSource[];
	/**
	 * The session the supervisor rows were looked up for. While another
	 * case's lookup is still running the rows belong to the previous case:
	 * its reason must never show under the new one.
	 */
	supervisorsSessionId: number | undefined;
	activeSessionId: number | undefined;
	viewerUserId: string | undefined;
	isSupervisor: boolean;
	messageCount: number;
}): SupervisionPanelChrome => ({
	banner: isSupervisor && messageCount === 0 ? 'startChat' : null,
	reason:
		supervisorsSessionId !== undefined &&
		supervisorsSessionId === activeSessionId
			? supervisionReasonForViewer({
					supervisors,
					viewerUserId,
					isSupervisor
				})
			: null
});
