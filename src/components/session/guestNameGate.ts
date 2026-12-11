/**
 * #2988 — one name for a live-chat guest.
 *
 * The guest chooses their name once, on the entry page (dice button). Every
 * later view takes that name from what is already known: the session alias on
 * the server, the name the entry room stored, or the guest's login. A per-tab
 * flag alone must never decide, because a reopened tab, a reload or a phone
 * that slept loses it; that used to bring back the name card with a freshly
 * rolled name, which then overwrote the alias (Dirk, Staging, 11 Dec 2026).
 */
interface GuestNameSources {
	/** Session alias the server returned for this session. */
	serverAlias?: string | null;
	/** Name the entry room stored for this session (`entryRoomIdentity`). */
	entryName?: string | null;
	/** The guest's login, already decoded for display. */
	login?: string | null;
}

const present = (value?: string | null): string | null =>
	value?.trim() ? value.trim() : null;

export const settledGuestName = ({
	serverAlias,
	entryName,
	login
}: GuestNameSources): string | null =>
	present(serverAlias) ?? present(entryName) ?? present(login);

export const guestNameIsSettled = ({
	storedConfirmation,
	...sources
}: GuestNameSources & {
	/** The per-tab confirmation flag; one source, never the only one. */
	storedConfirmation: boolean;
}): boolean => storedConfirmation || settledGuestName(sources) !== null;

/**
 * The name in the guest's own chat header. It names the guest and nobody
 * else: without any name it stays empty instead of borrowing the
 * counsellor's login (Dirk's report, point 5).
 */
export const guestOwnHeaderName = ({
	serverAlias,
	cachedAlias,
	login
}: {
	serverAlias?: string | null;
	/** Alias cached in this tab by the name confirmation. */
	cachedAlias?: string | null;
	login?: string | null;
}): string | null =>
	present(serverAlias) ?? present(cachedAlias) ?? present(login);
