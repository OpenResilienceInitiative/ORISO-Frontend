/**
 * Pure rules behind the Teamberatung side panel's notice and status chip.
 *
 * Frank (01.12., Dev v2.0.18): an archived team room looked exactly like an
 * empty one — a red "Teamberatung – Noch keine Nachrichten" banner, no word
 * about the archive. ADR-016 archives the room when the enquiry is
 * accepted; from then on it is read-only. The panel must say so.
 *
 * No React, no DOM — `TeamPanelBanner` and the session host only render
 * what this returns.
 */
import type { TeamDiscussionStatus } from '../../api/apiTeamDiscussion';

/**
 * - `archived`: read-only for good after accept (ADR-016) and empty. With
 *   messages the timeline's closing system message says it instead.
 * - `closed`: switched off for a still open enquiry (FE#2491).
 * - `start`: writable and still empty — invite the first message.
 * - `empty`: read-only and empty for another reason (e.g. rejected case).
 * - `null`: nothing to say, the timeline speaks.
 */
export type TeamPanelNotice = 'archived' | 'closed' | 'start' | 'empty' | null;

export interface TeamPanelNoticeInput {
	status?: TeamDiscussionStatus;
	hasMessages: boolean;
	/** The case itself was rejected — the room can no longer be written. */
	rejected?: boolean;
}

export const resolveTeamPanelNotice = ({
	status,
	hasMessages,
	rejected = false
}: TeamPanelNoticeInput): TeamPanelNotice => {
	if (status === 'ARCHIVED') {
		// With history, the archive is said by the header chip and the
		// closing system message in the timeline (Frank, 01.12.); a banner
		// on top would say it a third time. Only an archived room without
		// messages (opened via a link) needs the banner.
		return hasMessages ? null : 'archived';
	}
	if (status === 'CLOSED') {
		return 'closed';
	}
	if (hasMessages) {
		return null;
	}
	return status === 'OPEN' && !rejected ? 'start' : 'empty';
};

/** Only an OPEN room of a case that was not rejected takes new messages. */
export const isTeamPanelWritable = (
	status: TeamDiscussionStatus | undefined,
	rejected = false
): boolean => status === 'OPEN' && !rejected;

/**
 * The archive date for the notice ("24.11.2026"). The server sends a local
 * timestamp without zone ("2026-11-24T07:49:25"); only the date is shown.
 * Empty string when there is no usable date — the copy then still reads.
 */
export const formatTeamArchiveDate = (
	archiveDate: string | null | undefined,
	language: string
): string => {
	if (!archiveDate) {
		return '';
	}
	const date = new Date(archiveDate);
	if (Number.isNaN(date.getTime())) {
		return '';
	}
	// i18next tags like `de@informal` are not BCP-47; Intl throws on them.
	const locale = (language || 'de').split('@')[0];
	try {
		return new Intl.DateTimeFormat(locale, {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		}).format(date);
	} catch {
		return date.toISOString().slice(0, 10);
	}
};

export interface TeamRoomHistoryInput {
	/** The viewer's Matrix membership in the team room (`null` = unknown). */
	membership: string | null;
	/** Real messages the client holds for the room (no system notices). */
	messageCount: number;
	/** The server still has older events the client has not paged in. */
	hasMoreOnServer: boolean;
	/**
	 * The client read only a capped slice of its cached timeline and that
	 * slice is full: older messages may sit just outside it.
	 */
	windowTruncated?: boolean;
}

/**
 * Frank (01.12.): an archived Teamberatung is only shown "wenn es
 * tatsächlich Schriftverkehr gab". The frontend can only KNOW a room is
 * empty when the viewer is a joined member holding the whole timeline: a
 * colleague who never joined reads it through the read-only join on open
 * (US#1778) and holds nothing before — for them "empty" is unknown, and an
 * unknown room stays listed rather than hiding real history.
 */
export const isTeamRoomKnownEmpty = ({
	membership,
	messageCount,
	hasMoreOnServer,
	windowTruncated = false
}: TeamRoomHistoryInput): boolean =>
	membership === 'join' &&
	messageCount === 0 &&
	!hasMoreOnServer &&
	!windowTruncated;

/**
 * Whether the team room appears at all (channel card, header entry). Only
 * an ARCHIVED room known to be empty is left out: an open enquiry's empty
 * room is where the team starts, and a CLOSED one can be switched on again.
 */
export const isTeamRoomListed = ({
	status,
	knownEmpty
}: {
	status?: TeamDiscussionStatus;
	knownEmpty: boolean;
}): boolean => !(status === 'ARCHIVED' && knownEmpty);
