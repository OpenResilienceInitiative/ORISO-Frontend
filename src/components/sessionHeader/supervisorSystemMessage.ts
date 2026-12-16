export type SupervisorSystemMessageKind = 'added' | 'removed' | 'replaced';

/**
 * Title/description i18n keys of the timeline system note posted when a
 * supervisor is attached to, or detached from, a chat (OBP 2.1 #119).
 */
export const SUPERVISOR_SYSTEM_MESSAGE_KEYS: Record<
	SupervisorSystemMessageKind,
	{ title: string; description: string }
> = {
	added: {
		title: 'message.supervisionEnabledTitle',
		description: 'message.supervisionEnabledDescription'
	},
	removed: {
		title: 'message.supervisionDisabledTitle',
		description: 'message.supervisionDisabledDescription'
	},
	replaced: {
		title: 'message.supervisionChangedTitle',
		description: 'message.supervisionChangedDescription'
	}
};

export const buildSupervisorSystemMessagePayload = (
	kind: SupervisorSystemMessageKind,
	/** Absent: the no-name wording (#1486, no public display name). */
	supervisorName: string | undefined,
	translate: (key: string, options?: Record<string, unknown>) => string,
	/** Replacement only: the supervisor who is no longer on the case. */
	previousName?: string
): string => {
	const keys = SUPERVISOR_SYSTEM_MESSAGE_KEYS[kind];
	const unnamed = !supervisorName?.trim() && kind !== 'replaced';
	return JSON.stringify({
		title: translate(keys.title),
		description: translate(
			unnamed ? `${keys.description}NoName` : keys.description,
			unnamed
				? undefined
				: { name: supervisorName, from: previousName ?? '' }
		)
	});
};

/**
 * #1486 / #2934 (Frank, 11 Dec): the notice lands in the case room, where the
 * advice seeker reads it. It names the supervisor by their public display
 * name only; without one the notice is worded without a name.
 */
export const seekerFacingSupervisorName = (change: {
	name: string;
	publicName?: string;
}): string | undefined => change.publicName?.trim() || undefined;
