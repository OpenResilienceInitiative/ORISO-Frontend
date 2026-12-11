/**
 * ORISO-Frontend#1315 (ADR-008, addendum 2026-09-05): standing supervision is
 * always on, so UserService tells the advice seeker once, in her own room,
 * that a supervisor of the counselling centre reads along. The payload names
 * the counselling centre only — never the supervisor.
 *
 * Wording: the catalogue sentence in the reader's language and register
 * (#1844: a stored text is frozen in the session's language). Only when
 * UserService marks its text `wording: "STORED"` — a wording an operator put
 * into `supervision_notice_template`, i.e. the text the data protection
 * officer approved — is it shown as sent. The wording is a DRAFT until that
 * sign-off.
 */
export const STORED_WORDING = 'STORED';
export const SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE = 'SUPERVISION_ACTIVE';

export interface SupervisionActiveNotice {
	agencyName: string;
	/** The approved wording UserService sent; absent for its built-in draft. */
	storedWording?: string;
}

/** The fields of the parsed `[SYSTEM_NOTIFICATION]` JSON this notice reads. */
export interface SupervisionActivePayload {
	type?: string;
	agencyName?: string;
	description?: string;
	wording?: string;
}

/** A payload field as trimmed text; anything that is not a string reads as ''. */
const text = (value: unknown): string =>
	typeof value === 'string' ? value.trim() : '';

export const parseSupervisionActiveNotice = (
	payload: SupervisionActivePayload | null | undefined
): SupervisionActiveNotice | null => {
	// Trimmed like parseMessagePrefixes trims systemNotificationType.
	if (text(payload?.type) !== SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE)
		return null;
	const agencyName = text(payload?.agencyName);
	const storedWording =
		text(payload?.wording) === STORED_WORDING
			? text(payload?.description)
			: '';
	if (storedWording) return { agencyName, storedWording };
	return agencyName ? { agencyName } : null;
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
		notice.storedWording ??
		translate('message.supervisionActive.description', {
			agencyName: notice.agencyName
		})
});
