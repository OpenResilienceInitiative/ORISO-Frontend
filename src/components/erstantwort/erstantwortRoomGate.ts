import { notificationConversationType } from './notificationConversationType';
import { Modality, type ModalityInput } from '../session/getModality';

/**
 * How a recognised Erstantwort (`FIRST_RESPONSE`) event is drawn in a room.
 *
 * - `'sequence'`    → the staged Carimat sequence (ADR-018).
 * - `'unavailable'` → one short neutral system line. Used where the sequence
 *                     would be a category error: an internal counsellor room
 *                     (`INTERNAL_GROUP`) has no advice seeker to greet, and the
 *                     catalogue would silently resolve to Agency Counselling.
 *                     Also used when the modality cannot be determined — the
 *                     alternative is the generic system-notification chrome,
 *                     which prints the raw JSON payload.
 * - `'hidden'`      → nothing. The sequence greets the advice seeker ("Ihre
 *                     ersten Schritte", leave an e-mail address …); a
 *                     counsellor reading the same room must not get it as
 *                     if it were addressed to them (C-W3, Frank's Dev
 *                     acceptance 1 Dec 2026).
 * - `'none'`        → not an Erstantwort event; render as usual.
 *
 * Why this exists: team-agency 1:1 sessions were stamped `INTERNAL_GROUP`
 * (ADR-006 gap, UserService WP-A fixes the stamping) and the counsellor saw
 * the raw payload in the mail chat.
 */
export type ErstantwortRenderMode =
	| 'sequence'
	| 'unavailable'
	| 'hidden'
	| 'none';

const EXCLUDED_MODALITIES: ReadonlySet<Modality> = new Set([
	Modality.INTERNAL_GROUP
]);

export const getErstantwortRenderMode = (
	isErstantwortEvent: boolean,
	modality: string | undefined
): ErstantwortRenderMode => {
	if (!isErstantwortEvent) {
		return 'none';
	}
	if (
		modality === undefined ||
		!(Object.values(Modality) as string[]).includes(modality) ||
		EXCLUDED_MODALITIES.has(modality as Modality)
	) {
		return 'unavailable';
	}
	return 'sequence';
};

/**
 * Classifies the real session, the Erstantwort event and who reads it as one
 * decision. A counsellor never gets the advice seeker's welcome.
 */
export const getErstantwortRenderModeForSession = (
	isErstantwortEvent: boolean,
	session: ModalityInput | undefined,
	{ viewerIsCounsellor = false }: { viewerIsCounsellor?: boolean } = {}
): ErstantwortRenderMode => {
	if (isErstantwortEvent && viewerIsCounsellor) return 'hidden';
	return getErstantwortRenderMode(
		isErstantwortEvent,
		notificationConversationType(session)
	);
};
