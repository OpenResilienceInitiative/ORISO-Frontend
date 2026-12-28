import { ExtendedSessionInterface } from '../../globalState/helpers/stateHelpers';
import {
	isGuestAccessExpired,
	pendingDeletionOf
} from '../sessionDeletion/pendingDeletion';
import { isReadOnlyLiveChatStatus } from '../sessionsList/finishedLiveChat';

/**
 * #1824: what a person may do from the Activity Timeline conversation preview,
 * one rule per row of the issue's table and the same facts the chat decides
 * on. Pure, so every row is a unit test.
 *
 * It fails closed: a fact it cannot establish answers read-only, because a
 * preview that wrongly writes is worse than one that sends the person to the
 * conversation. Anything that would leave the Timeline (re-opening an
 * archived conversation, calls, consent) is never offered.
 */
export type PreviewChannelKind = 'thread' | 'supervision' | 'team';

/** Which of the session's rooms the preview shows. */
export type PreviewRoomKind = 'main' | 'supervision' | 'team';

export type PreviewReadOnlyReason =
	| 'sessionUnknown'
	| 'curtained'
	| 'coAccess'
	| 'archived'
	| 'enquiry'
	| 'rejected'
	| 'supervisor'
	| 'notJoined'
	| 'consentGate'
	| 'teamClosed'
	| 'liveChatEnded'
	| 'guestExpired'
	| 'pendingDeletion'
	| 'threadsDisabled';

export interface PreviewCapabilities {
	composer: boolean;
	react: boolean;
	/** Edit and delete own messages (the row still applies the tenant's
	 * Message_AllowDeleting setting and asks before deleting). */
	manageOwn: boolean;
	/** Open a thread from a main-room message and answer there. */
	threadReply: boolean;
	readOnlyReason: PreviewReadOnlyReason | null;
	/** The case-handover curtain: the conversation must not be shown. */
	contentHidden: boolean;
}

/** `notRequired` for one's own case, a group or an enquiry (#924). */
export type PreviewCaseHandover =
	| 'notRequired'
	| 'loading'
	| { canViewContent: boolean; coAccess: boolean };

export interface PreviewPolicyInput {
	/** The counselling session the room belongs to. */
	session: ExtendedSessionInterface | null | undefined;
	/** null: the room is none of the session's rooms. */
	roomKind: PreviewRoomKind | null;
	/** Only `thread` matters here; side rooms come as `roomKind`. */
	channelKind: PreviewChannelKind | null;
	/** `isConsultant` is undefined while the user data has not loaded. */
	viewer: { userId: string | undefined; isConsultant: boolean | undefined };
	isSupervisorOfSession: boolean;
	caseHandover: PreviewCaseHandover;
	/** Own Matrix membership of the shown room is `join`. */
	roomJoined: boolean;
	/** `dataPrivacyConfirmation` on record (the chat's consent gates). */
	privacyAcceptanceRecorded: boolean;
	/** Live-chat modality (the chat's anonymous experience). */
	isAnonymousChat: boolean;
	/** The session's team discussion is `OPEN`. */
	teamDiscussionOpen: boolean;
	/** The tenant allows threads for this kind of chat. */
	threadsEnabled: boolean;
	/** A fact the decision needs is still loading (supervisors, group info). */
	stillLoading: boolean;
	/** The supervisor lookup settled unsuccessfully; room ownership may be unknown. */
	supervisorLookupFailed?: boolean;
	/** The chat's anonymous gates (consent, pseudonym, waiting room) are up
	 * (`shouldBlockAnonymousInquiryChat`). */
	anonymousGateBlocked: boolean;
	/** The chat shows its join view instead of a composer: group stopped,
	 * not subscribed or the viewer banned (`shouldShowGroupChatJoinView`). */
	groupJoinBlocked: boolean;
}

const readOnly = (
	readOnlyReason: PreviewReadOnlyReason,
	{ react = false, contentHidden = false } = {}
): PreviewCapabilities => ({
	composer: false,
	react,
	manageOwn: false,
	threadReply: false,
	readOnlyReason,
	contentHidden
});

const writable = ({
	manageOwn = true,
	threadReply = false
}: {
	manageOwn?: boolean;
	threadReply?: boolean;
}): PreviewCapabilities => ({
	composer: true,
	react: true,
	manageOwn,
	threadReply,
	readOnlyReason: null,
	contentHidden: false
});

export const resolvePreviewCapabilities = ({
	session,
	roomKind,
	channelKind,
	viewer,
	isSupervisorOfSession,
	caseHandover,
	roomJoined,
	privacyAcceptanceRecorded,
	isAnonymousChat,
	teamDiscussionOpen,
	threadsEnabled,
	stillLoading,
	supervisorLookupFailed = false,
	anonymousGateBlocked,
	groupJoinBlocked
}: PreviewPolicyInput): PreviewCapabilities => {
	// #924: nothing of the case shows until its handover status is known.
	if (caseHandover === 'loading') {
		return readOnly('sessionUnknown', { contentHidden: true });
	}
	if (
		!session?.item ||
		!roomKind ||
		viewer.isConsultant === undefined ||
		stillLoading ||
		// The event names a side channel, but the room is the main room.
		(roomKind === 'main' &&
			(channelKind === 'supervision' || channelKind === 'team'))
	) {
		// Fail closed: nothing of a case shows until it is known whose it is.
		return readOnly('sessionUnknown', { contentHidden: true });
	}
	// The normal chat does not open a room for someone who cannot join it.
	const isSideRoom = roomKind === 'team' || roomKind === 'supervision';
	if (isSideRoom && !viewer.isConsultant) {
		return readOnly('sessionUnknown', { contentHidden: true });
	}
	if (
		(isSideRoom && !roomJoined) ||
		(session.isGroup && (!roomJoined || groupJoinBlocked))
	) {
		return readOnly('notJoined', { contentHidden: true });
	}
	if (caseHandover !== 'notRequired') {
		if (!caseHandover.canViewContent) {
			return readOnly('curtained', { contentHidden: true });
		}
		if (caseHandover.coAccess) {
			return readOnly('coAccess');
		}
	}
	if (supervisorLookupFailed) {
		const isOwnMainRoom =
			roomKind === 'main' &&
			viewer.isConsultant === true &&
			Boolean(viewer.userId) &&
			String(session.consultant?.id ?? '') === String(viewer.userId);
		return readOnly('sessionUnknown', { contentHidden: !isOwnMainRoom });
	}
	if (session.isRejected) {
		return readOnly('rejected');
	}

	if (
		channelKind === 'thread' &&
		(isSideRoom || !threadsEnabled || isAnonymousChat)
	) {
		return readOnly('threadsDisabled');
	}

	// The internal rooms belong to counsellors only (ADR-008 / ADR-016).
	if (roomKind === 'team') {
		if (session.isArchive) {
			return readOnly('archived');
		}
		if (!teamDiscussionOpen) {
			return readOnly('teamClosed');
		}
		return writable({});
	}
	if (roomKind === 'supervision') {
		if (session.isArchive) {
			return readOnly('archived');
		}
		return writable({});
	}

	// FE#2974, ADR-049 D1: a chat or circle waiting for its deletion stays
	// readable and nobody writes in it. Before the archive and the expired
	// guest, as in the chat.
	if (pendingDeletionOf(session)) {
		return readOnly('pendingDeletion');
	}

	// The direct-link guest is gone and reads no answer (Frank, 23 Dec 2026).
	// Before the archive, which would offer to re-open and reply.
	if (isGuestAccessExpired(session)) {
		return readOnly('guestExpired');
	}

	// An ended or archived live chat (status 3 or 4, also after a restore)
	// is read-only for good (Frank, 11 Dec 2026): nobody replies or reacts,
	// and opening it does not change that. Its side rooms stay writable.
	if (
		isAnonymousChat &&
		!session.isGroup &&
		isReadOnlyLiveChatStatus(session.item?.status)
	) {
		return readOnly('liveChatEnded');
	}
	if (session.isArchive) {
		return readOnly('archived');
	}
	if (session.isEnquiry) {
		return readOnly('enquiry');
	}
	// The chat gives a supervisor no composer, but lets them react.
	if (isSupervisorOfSession) {
		return readOnly('supervisor', { react: true });
	}
	// The chat's consent gates (group privacy statement, anonymous asker) rest
	// on the recorded agreement; without it the Timeline cannot know the gate
	// was passed.
	if (
		!viewer.isConsultant &&
		(((session.isGroup || isAnonymousChat) && !privacyAcceptanceRecorded) ||
			(isAnonymousChat && anonymousGateBlocked))
	) {
		return readOnly('consentGate');
	}
	if (channelKind === 'thread') {
		return writable({ manageOwn: false });
	}
	return writable({
		manageOwn: !isAnonymousChat,
		threadReply: threadsEnabled && !isAnonymousChat
	});
};
