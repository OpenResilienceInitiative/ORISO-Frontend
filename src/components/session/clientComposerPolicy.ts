export const canRenderClientComposer = ({
	canWriteMessage,
	isSupervisor,
	shouldBlockAnonymousInquiryChat
}: {
	canWriteMessage: boolean;
	isSupervisor: boolean;
	shouldBlockAnonymousInquiryChat: boolean;
}): boolean =>
	canWriteMessage && !isSupervisor && !shouldBlockAnonymousInquiryChat;

/**
 * FE#2321 (QA 9 Dec 2026): a thread reply lands in the client's room, so
 * starting or answering a thread is writing there. Supervision and a
 * read-only co-access or Teamberatung view stay read-only: they may read
 * an existing thread, but get no "Thread" entry on a marked passage and no
 * thread composer. Their only answer is a side room (FE#2494 *7).
 */
export const canWriteInThread = ({
	isSupervisor,
	isReadOnlyViewer,
	isRejectedSession
}: {
	isSupervisor: boolean;
	isReadOnlyViewer: boolean;
	isRejectedSession: boolean;
}): boolean => !isSupervisor && !isReadOnlyViewer && !isRejectedSession;

/**
 * D7 (Frank, 05.09.2026 / 24.11.2026): on the phone the composer's action bar
 * leads with the back arrow, so the room header drops its own and the avatar
 * and name get the width. Where no composer is shown (an enquiry, a
 * supervisor's or read-only view, a closed conversation) the header keeps the
 * arrow — it is then the only way back to the list.
 */
export const shouldHideHeaderBackOnPhone = ({
	isPhoneLayout,
	mainComposerShown
}: {
	isPhoneLayout: boolean;
	mainComposerShown: boolean;
}): boolean => isPhoneLayout && mainComposerShown;
