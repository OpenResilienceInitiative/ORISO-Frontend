/**
 * The ⋮ row that ends an anonymous live chat (product owner, 3 Dec 2026):
 * the counsellor ends the chat ("Chat beenden"); the guest deletes their
 * account with it ("Konto löschen"), since the account goes with the chat.
 */
export const anonymousEndChatLabelKey = ({
	asCounsellor
}: {
	asCounsellor: boolean;
}): string =>
	asCounsellor
		? 'sessionHeader.anonymous.endChat.consultant.label'
		: 'sessionHeader.anonymous.endChat.label';
