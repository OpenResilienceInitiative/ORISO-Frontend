/**
 * Frontend-only recipient visibility for targeted messages (`[VISIBLE_TO:…]`):
 * such a message is shown only to the listed recipients and its sender.
 * The bubble and the screen-reader announcement of a new message (#2871)
 * use the same check, so neither shows a message to someone the other hides.
 *
 * No React, no DOM.
 */

/** The spellings one identity can take: `@name:server`, `@name`, `name`. */
export const comparableRecipientIds = (
	rawValue?: string | null
): Set<string> => {
	const baseValue = (rawValue || '').trim().toLowerCase();
	if (!baseValue) {
		return new Set<string>();
	}
	const identifiers = new Set<string>([baseValue]);
	if (baseValue.startsWith('@')) {
		const usernameWithDomain = baseValue.slice(1);
		const [username] = usernameWithDomain.split(':');
		if (username) {
			identifiers.add(username);
			identifiers.add(`@${username}`);
		}
	} else {
		identifiers.add(`@${baseValue}`);
	}
	return identifiers;
};

/** Every spelling of the viewer's own identities, merged. */
export const viewerRecipientIds = (
	values: ReadonlyArray<string | null | undefined>
): Set<string> => {
	const merged = new Set<string>();
	values.forEach((value) => {
		comparableRecipientIds(value).forEach((entry) => merged.add(entry));
	});
	return merged;
};

/**
 * Whether the viewer is among a targeted message's recipients. A message
 * without recipients (`visibleToUserIds` empty) is for everyone. The sender
 * always sees their own message; callers check that themselves.
 */
export const isVisibleToViewer = (
	visibleToUserIds: ReadonlyArray<string>,
	viewerIds: ReadonlySet<string>
): boolean =>
	visibleToUserIds.length === 0 ||
	visibleToUserIds.some((recipient) => {
		for (const id of comparableRecipientIds(recipient)) {
			if (viewerIds.has(id)) {
				return true;
			}
		}
		return false;
	});
