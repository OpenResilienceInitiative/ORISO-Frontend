/**
 * Pure helpers that build the people of a conversation for @-mentions: who is
 * in the room, what role they have and how they are labelled.
 *
 * They once also backed the composer's "Send to" recipient menu, which was
 * removed (product owner, 11 Dec 2026): no message narrows its audience.
 */

import { isTechnicalMatrixUser } from '../../utils/systemMatrixUsers';
import { decodeUsernameSafely } from '../../utils/encryptionHelpers';
import { isMatrixUserId } from '../../utils/messageMentions';

/** Sentinel option value meaning "everyone in this conversation". */
export const AUDIENCE_ALL = '__all__';

const LEGACY_AUDIENCE_SELECTION_PREFIX = 'oriso.audienceSelection.';

/**
 * The removed recipient menu ("send to only some people", product owner,
 * 11 Dec 2026) remembered each chat's chosen recipients — Matrix user ids — in
 * the browser. Nothing reads them any more; remove them all, also for chats
 * that are never opened again.
 */
export const clearLegacyAudienceSelections = (
	storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | undefined
) => {
	if (!storage) {
		return;
	}
	try {
		const stale: string[] = [];
		for (let index = 0; index < storage.length; index += 1) {
			const key = storage.key(index);
			if (key?.startsWith(LEGACY_AUDIENCE_SELECTION_PREFIX)) {
				stale.push(key);
			}
		}
		stale.forEach((key) => storage.removeItem(key));
	} catch {
		// Storage may be disabled; nothing reads these keys any more.
	}
};

/**
 * What a recipient *is*, decided while the options are built rather than
 * guessed afterwards from the label text. The old icon picker searched the
 * rendered label for the substrings "moderator", "supervisor" and "berater",
 * so a generated pseudonym could pick the wrong symbol and a counsellor whose
 * display name contained none of those words always got the client icon.
 */
export type AudienceKind =
	| 'all'
	| 'asker'
	| 'consultant'
	| 'supervisor'
	| 'person';

export interface AudienceOption {
	value: string;
	label: string;
	kind: AudienceKind;
}

/**
 * The people list with its "everyone" entry first for a group (or more than
 * one person); the @-mention list skips that entry.
 */
export const buildAudienceOptions = (
	recipients: AudienceOption[],
	allOption: AudienceOption,
	isGroup = false
): AudienceOption[] =>
	isGroup || recipients.length > 1 ? [allOption, ...recipients] : recipients;

/**
 * The identifiers of everyone whose role we actually know, grouped by role.
 *
 * Built with the strict normaliser below. The composer's old fuzzy matcher
 * split an id into tokens of four or more characters, so every participant on
 * the same homeserver shared the homeserver token (`example` for
 * `example.org`), far too loose to decide whether somebody is a moderator.
 *
 * Recipient collection (`createAudienceCollector`) and the @-mention provider
 * (`resolveMentionCandidates`) are strict for the same reason.
 */
export interface AudienceRoster {
	asker: Set<string>;
	consultant: Set<string>;
	supervisor: Set<string>;
}

/**
 * Strict identity keys for one raw value: the value itself, the same without a
 * leading `@`, and the Matrix local part before `:`. Askers appear both as
 * `@enc.<username>:<server>` and as a bare `<username>`, so a leading `enc.`
 * is stripped as well — otherwise the same person fails to match themselves.
 */
export const audienceIdentityKeys = (rawValue?: string | null): Set<string> => {
	const keys = new Set<string>();
	const compact = `${rawValue || ''}`.trim().toLowerCase();
	if (!compact) {
		return keys;
	}
	const add = (value: string) => {
		const normalized = value.trim();
		if (!normalized) {
			return;
		}
		keys.add(normalized);
		if (normalized.startsWith('enc.')) {
			keys.add(normalized.slice(4));
		}
	};
	add(compact);
	const withoutAt = compact.startsWith('@') ? compact.slice(1) : compact;
	add(withoutAt);
	add(withoutAt.split(':')[0]);
	return keys;
};

/**
 * Who can be @-mentioned in a room the composer writes to directly, such as
 * the team discussion (#1998): its joined and invited members, minus the
 * author.
 */
export const roomMentionMemberIds = (
	room:
		| {
				getMembers?: () => Array<{
					userId?: string;
					membership?: string;
				}>;
		  }
		| null
		| undefined,
	selfMatrixUserId?: string | null
): string[] =>
	(room?.getMembers?.() || [])
		.filter(
			(member) =>
				!!member?.userId &&
				member.userId !== selfMatrixUserId &&
				(member.membership === 'join' || member.membership === 'invite')
		)
		.map((member) => `${member.userId}`);

/**
 * The @-mention directory of a room whose members are all colleagues, such
 * as an internal colleague chat (FE#1211). That chat belongs to no
 * counselling centre, so the agency list cannot name its people; the room
 * itself can. Keyed by Matrix id, which is also what the mention carries.
 */
export const roomMemberMentionDirectory = (
	room:
		| {
				getMembers?: () => Array<{
					userId?: string;
					name?: string;
					membership?: string;
				}>;
		  }
		| null
		| undefined,
	selfMatrixUserId?: string | null
): Map<
	string,
	{ displayName: string; username: string; matrixUserId: string }
> => {
	const directory = new Map<
		string,
		{ displayName: string; username: string; matrixUserId: string }
	>();
	(room?.getMembers?.() || []).forEach((member) => {
		const userId = `${member?.userId || ''}`.trim();
		if (
			!isMatrixUserId(userId) ||
			userId === selfMatrixUserId ||
			isTechnicalMatrixUser(userId) ||
			(member.membership !== 'join' && member.membership !== 'invite')
		) {
			return;
		}
		const username = decodeUsernameSafely(
			userId.replace(/^@/, '').split(':')[0]
		);
		directory.set(userId, {
			displayName: `${member.name || ''}`.trim() || username,
			username,
			matrixUserId: userId
		});
	});
	return directory;
};

type ConversationMentionMember = {
	userId?: string;
	membership?: string;
};

/**
 * The @-mention list of a conversation an advice seeker reads. A group uses
 * current Matrix membership, because the people list also includes
 * assigned contacts who may not be in the room. A 1:1 conversation and its threads offer the advice
 * seeker only, including while its room data is still loading.
 */
export const conversationMentionCandidates = (
	options: AudienceOption[],
	scope: 'participants' | 'counterpart',
	room?: {
		getMembers?: () => ConversationMentionMember[];
		getJoinedMembers?: () => ConversationMentionMember[];
	} | null
) => {
	const members = room?.getMembers?.() ?? [];
	const joinedIds = new Set(
		(
			room?.getJoinedMembers?.() ??
			members.filter((member) => member.membership === 'join')
		).map((member) => member.userId)
	);
	const departedIds = new Set(
		members
			.filter(
				(member) =>
					member.membership === 'leave' || member.membership === 'ban'
			)
			.map((member) => member.userId)
	);
	return options.flatMap((option) => {
		const canMention =
			scope === 'participants'
				? joinedIds.has(option.value)
				: option.kind === 'asker' && !departedIds.has(option.value);
		// Only a Matrix id can be mentioned: a pill without one notifies
		// nobody. A bare username becomes an id once the room has loaded.
		if (
			option.value === AUDIENCE_ALL ||
			option.kind === 'all' ||
			!canMention ||
			!isMatrixUserId(option.value)
		) {
			return [];
		}
		const matrixUserId = option.value;
		const username = decodeUsernameSafely(
			option.value.replace(/^@/, '').split(':')[0]
		);
		return [
			{
				id: option.value,
				displayName: decodeUsernameSafely(option.label) || username,
				username,
				matrixUserId,
				isInRoom: true
			}
		];
	});
};

/**
 * Pairs the agency directory with who is in the room. Exact identity only: a
 * shared surname or homeserver must never mark somebody as in the chat, and
 * above all must never put another person's Matrix id on their mention pill.
 * Somebody who cannot be matched gets no id, so nobody is mentioned by mistake.
 *
 * Directory names are decoded; supervisors still arrive with the stored,
 * encoded name ("enc.…"), so members are compared decoded as well.
 *
 * `reachOutsideRoom` is for the team discussion, where the server notifies a
 * mentioned colleague of the agency who has not opened it yet (#1998): they
 * stay marked as not in the chat, but their pill carries their own exact id.
 */
export const resolveMentionCandidates = (
	directory: Map<
		string,
		{ displayName: string; username: string; matrixUserId?: string | null }
	>,
	memberIds: string[],
	reachOutsideRoom = false
) => {
	const inRoom = new Set<string>();
	const memberIdsByFullId = new Set<string>();
	const matrixIdsByKey = new Map<string, Set<string>>();
	memberIds.forEach((memberId) => {
		if (isMatrixUserId(memberId)) {
			memberIdsByFullId.add(memberId);
		}
		const localPart = memberId.replace(/^@/, '').split(':')[0];
		[
			...Array.from(audienceIdentityKeys(memberId)),
			...Array.from(audienceIdentityKeys(decodeUsernameSafely(localPart)))
		].forEach((key) => {
			inRoom.add(key);
			if (isMatrixUserId(memberId)) {
				const matches = matrixIdsByKey.get(key) ?? new Set<string>();
				matches.add(memberId);
				matrixIdsByKey.set(key, matches);
			}
		});
	});
	return Array.from(directory.entries()).map(([consultantId, info]) => {
		const ownMatrixUserId = isMatrixUserId(info.matrixUserId || '')
			? `${info.matrixUserId}`
			: undefined;
		if (ownMatrixUserId) {
			const isInRoom = memberIdsByFullId.has(ownMatrixUserId);
			return {
				id: consultantId,
				displayName: info.displayName,
				username: info.username,
				matrixUserId:
					isInRoom || reachOutsideRoom ? ownMatrixUserId : undefined,
				isInRoom
			};
		}
		const keys = Array.from(audienceIdentityKeys(info.username));
		const matches = new Set(
			keys.flatMap((key) => [...(matrixIdsByKey.get(key) ?? [])])
		);
		return {
			id: consultantId,
			displayName: info.displayName,
			username: info.username,
			matrixUserId:
				matches.size === 1 ? matches.values().next().value : undefined,
			isInRoom: matches.size <= 1 && keys.some((key) => inRoom.has(key))
		};
	});
};

const collectKeys = (values: (string | null | undefined)[]): Set<string> => {
	const keys = new Set<string>();
	values.forEach((value) =>
		audienceIdentityKeys(value).forEach((key) => keys.add(key))
	);
	return keys;
};

/**
 * A lookup keyed by identity rather than by one spelling of an id.
 *
 * The same person reaches the composer as `@enc.katze_mika:example.org` from the
 * room member list, as `katze_mika` from the session payload and as a bare
 * consultant id from the supervisor endpoint. Registering every key once means
 * a later lookup finds them whichever spelling it happens to hold.
 *
 * First writer wins, so the caller's own precedence (mapped display name over
 * username over raw id) survives.
 */
export const createIdentityLookup = <T>() => {
	const byKey = new Map<string, T>();
	return {
		set: (rawValues: (string | null | undefined)[], value: T): void => {
			rawValues.forEach((rawValue) =>
				audienceIdentityKeys(rawValue).forEach((key) => {
					if (!byKey.has(key)) {
						byKey.set(key, value);
					}
				})
			);
		},
		get: (rawValue?: string | null): T | undefined =>
			Array.from(audienceIdentityKeys(rawValue))
				.map((key) => byKey.get(key))
				.find((entry) => entry !== undefined),
		get size(): number {
			return byKey.size;
		}
	};
};

export interface AudienceCollector {
	/** Whether this id is the viewer themselves. */
	isSelf: (rawValue?: string | null) => boolean;
	/** Whether this id is somebody already collected. */
	has: (rawValue?: string | null) => boolean;
	/**
	 * Record a recipient unless they are the viewer or already present.
	 * Returns whether the entry was actually taken.
	 */
	add: (rawValue: string | null | undefined, label: string) => boolean;
	/** The collected recipients as `[value, label]`, in insertion order. */
	entries: () => [string, string][];
}

/**
 * Gathers the conversation's recipients, keeping the two decisions that can
 * silently drop somebody — "is this me?" and "do I already have this
 * person?" — on strict identity.
 *
 * Both used to run through the composer's fuzzy `getComparableAudienceIds`,
 * which adds every token of four or more characters to the comparison set. For
 * a Matrix id that includes the homeserver, so *every* participant on
 * `example.org` shares the token `example`:
 *
 * - as a self test, the first member of the room list matched the signed-in
 *   user and the entire room was discarded as "me";
 * - as a duplicate test, the second recipient matched the first and was
 *   discarded as "already collected".
 *
 * Either way the recipient list came out wrong, and a message narrowed to one
 * person could reach somebody who was never offered as a target. Strict keys
 * (exact value, without the leading `@`, Matrix local part, `enc.` stripped)
 * still recognise one person across their several spellings without ever
 * conflating two people who merely share a homeserver.
 *
 * See OpenResilienceInitiative/ORISO-Frontend#894.
 */
export const createAudienceCollector = (
	selfIdentifiers: (string | null | undefined)[] = []
): AudienceCollector => {
	const selfKeys = collectKeys(selfIdentifiers);
	const labelByValue = new Map<string, string>();
	const keysByValue = new Map<string, Set<string>>();

	const isSelf = (rawValue?: string | null): boolean =>
		Array.from(audienceIdentityKeys(rawValue)).some((key) =>
			selfKeys.has(key)
		);

	const has = (rawValue?: string | null): boolean => {
		const keys = Array.from(audienceIdentityKeys(rawValue));
		if (keys.length === 0) {
			return false;
		}
		return Array.from(keysByValue.values()).some((existing) =>
			keys.some((key) => existing.has(key))
		);
	};

	const add = (
		rawValue: string | null | undefined,
		label: string
	): boolean => {
		const compact = `${rawValue || ''}`.trim();
		if (
			!compact ||
			isTechnicalMatrixUser(compact) ||
			isSelf(compact) ||
			has(compact)
		) {
			return false;
		}
		labelByValue.set(compact, label);
		keysByValue.set(compact, audienceIdentityKeys(compact));
		return true;
	};

	return {
		isSelf,
		has,
		add,
		entries: () => Array.from(labelByValue.entries())
	};
};

export const buildAudienceRoster = ({
	askerIds = [],
	consultantIds = [],
	supervisorIds = []
}: {
	askerIds?: (string | null | undefined)[];
	consultantIds?: (string | null | undefined)[];
	supervisorIds?: (string | null | undefined)[];
}): AudienceRoster => ({
	asker: collectKeys(askerIds),
	consultant: collectKeys(consultantIds),
	supervisor: collectKeys(supervisorIds)
});

/**
 * Decide what a recipient is. Supervision wins over the counselling role: a
 * consultant who is also supervising this conversation is a moderator here,
 * and the icon has to say the more restrictive thing.
 */
/**
 * Kind for a self-help member no roster entry matches. Only once counsellor
 * identities are resolved may the rest count as clients; otherwise an
 * unmatched counsellor could land in "all clients".
 */
export const unmatchedMemberKind = (
	isSelfHelpGroup: boolean,
	directoryState: 'loading' | 'ready' | 'error' | 'unavailable'
): AudienceKind =>
	isSelfHelpGroup &&
	(directoryState === 'ready' || directoryState === 'unavailable')
		? 'asker'
		: 'person';

export const classifyAudienceKind = (
	value: string,
	roster: AudienceRoster,
	fallback: AudienceKind = 'person'
): AudienceKind => {
	if (value === AUDIENCE_ALL) {
		return 'all';
	}
	const keys = Array.from(audienceIdentityKeys(value));
	if (keys.some((key) => roster.supervisor.has(key))) {
		return 'supervisor';
	}
	if (keys.some((key) => roster.asker.has(key))) {
		return 'asker';
	}
	if (keys.some((key) => roster.consultant.has(key))) {
		return 'consultant';
	}
	return fallback;
};
