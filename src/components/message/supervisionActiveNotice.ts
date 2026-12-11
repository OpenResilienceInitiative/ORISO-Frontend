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

/**
 * A field of the parsed `[SYSTEM_NOTIFICATION]` JSON. The sender controls the
 * JSON, so a field the notice expects as text can arrive as any JSON value.
 */
type PayloadField =
	| string
	| number
	| boolean
	| null
	| undefined
	| PayloadList
	| PayloadRecord;
type PayloadList = readonly PayloadField[];
interface PayloadRecord {
	readonly [field: string]: PayloadField;
}

/** The fields of the parsed `[SYSTEM_NOTIFICATION]` JSON this notice reads. */
export interface SupervisionActivePayload {
	type?: PayloadField;
	agencyName?: PayloadField;
	description?: PayloadField;
	wording?: PayloadField;
}

/**
 * Decodes one payload field into trimmed text. Only a JSON string is text:
 * a string is the one value equal to its own `String()` form, so numbers,
 * booleans, objects, null and a missing field all decode to ''.
 */
const text = (value: PayloadField): string => {
	const asText = String(value);
	return value === asText ? asText.trim() : '';
};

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
