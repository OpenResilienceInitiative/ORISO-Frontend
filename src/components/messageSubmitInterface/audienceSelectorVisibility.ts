import { Modality } from '../session/getModality';

export type ComposerChatType =
	| 'anonymous'
	| 'oneOnOne'
	| 'group'
	| 'supervision';

interface ComposerAudienceContext {
	chatType: ComposerChatType;
	/**
	 * ADR-006 modality of the conversation (`getModalityIfKnown(activeSession)`).
	 * `undefined` when the backend sent a conversation type this frontend does
	 * not know yet.
	 */
	modality: Modality | undefined;
	isClientUser: boolean;
}

/**
 * The recipient picker ("Adressaten wählen") belongs to the event chat type
 * only: a counsellor writing in the group chat of a self-help group / circle,
 * the one group format with advice seekers (ADR-006 modality `SELF_HELP`;
 * UserService marks every group chat created with a repeat count or interval,
 * one-off Gesprächskreise included, as SELF_HELP and every other group chat
 * as INTERNAL_GROUP). Product owner, 11 Dec 2026: "This menu only makes sense
 * for the event chat type, i.e. groups and self-help groups. We don't need it
 * in any other chat."
 *
 * Everywhere else — 1:1 counselling, live chat, team sessions, the internal
 * colleagues chat ("Nachricht an die Kolleg:innen") and every supervision
 * composer — there is no picker and a message goes to the whole room.
 *
 * A group chat of an unknown type keeps the picker (fail safe): hiding it
 * would silently drop a saved restriction and widen the next message to the
 * whole room, advice seekers included.
 */
export const isEventChatComposer = ({
	chatType,
	modality,
	isClientUser
}: ComposerAudienceContext): boolean =>
	!isClientUser &&
	chatType === 'group' &&
	(modality === Modality.SELF_HELP || modality === undefined);

/**
 * An event chat keeps a restricted audience through a partial roster: the
 * picker stays visible while it is restricted, so an unresolved choice can
 * block a send without trapping the draft. Every other composer never sends
 * VISIBLE_TO and drops stale recipients.
 */
export const retainsGroupAudienceSelection = (
	context: ComposerAudienceContext
): boolean => isEventChatComposer(context);

export const shouldShowAudienceSelector = ({
	targetCount,
	hasAllOption,
	selectedValues = [],
	...context
}: ComposerAudienceContext & {
	targetCount: number;
	hasAllOption: boolean;
	selectedValues?: string[];
}): boolean => {
	if (!isEventChatComposer(context)) {
		return false;
	}
	// A temporary partial roster must not hide an existing privacy choice or
	// convert it to a public send. Keep the picker available to resolve it.
	const restricted = selectedValues.some((value) => value !== '__all__');
	return (targetCount > 1 || restricted) && hasAllOption;
};

/**
 * The recipients a send is narrowed to. Empty whenever the picker is not
 * shown, so a hidden picker can never filter who reads a message.
 */
export const getExplicitAudienceValues = ({
	selectedValues,
	...visibility
}: Parameters<typeof shouldShowAudienceSelector>[0] & {
	selectedValues: string[];
}): string[] => {
	if (!shouldShowAudienceSelector({ ...visibility, selectedValues })) {
		return [];
	}
	return selectedValues.filter((value) => value !== '__all__');
};
