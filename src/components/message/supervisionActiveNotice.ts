/**
 * ORISO-Frontend#1315 (ADR-008, addendum 2026-09-05): standing supervision is
 * always on, so UserService tells the advice seeker once, in her own room,
 * that a supervisor of the counselling centre reads along. The payload names
 * the counselling centre only — never the supervisor.
 *
 * `description` is the wording UserService resolved for the session language
 * (stored template, else its built-in draft). It is shown as sent, like the
 * case-handover notice, because the data protection officer signs off that
 * text; the catalogue sentence only fills in when the server sent none.
 * The wording is a DRAFT until that sign-off.
 */
export const SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE = 'SUPERVISION_ACTIVE';

export interface SupervisionActiveNotice {
	agencyName: string;
	description?: string;
}

/** The fields of the parsed `[SYSTEM_NOTIFICATION]` JSON this notice reads. */
export interface SupervisionActivePayload {
	type?: string;
	agencyName?: string;
	description?: string;
}

export const parseSupervisionActiveNotice = (
	payload: SupervisionActivePayload | null | undefined
): SupervisionActiveNotice | null => {
	if (payload?.type !== SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE) return null;
	const agencyName = payload.agencyName?.trim() || '';
	const description = payload.description?.trim() || '';
	if (!agencyName && !description) return null;
	return description ? { agencyName, description } : { agencyName };
};

export interface SupervisionActiveNoticeText {
	title: string;
	description: string;
}

export const supervisionActiveNoticeText = (
	notice: SupervisionActiveNotice,
	translate: (key: string, options?: { agencyName: string }) => string
): SupervisionActiveNoticeText => ({
	title: translate('message.supervisionActive.title'),
	description:
		notice.description ??
		translate('message.supervisionActive.description', {
			agencyName: notice.agencyName
		})
});
