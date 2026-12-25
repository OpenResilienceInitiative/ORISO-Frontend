import { describe, expect, it } from 'vite-plus/test';
import { anonymousEndChatLabelKey } from './anonymousEndChatLabel';

/* Product owner, 3 Dec 2026: the counsellor ends a live chat ("Chat
   beenden"); for the guest the same row deletes their account ("Konto
   löschen"), because the account goes with the chat. */
describe('the menu row that ends an anonymous live chat', () => {
	it('reads "Chat beenden" for the counsellor', () => {
		expect(anonymousEndChatLabelKey({ asCounsellor: true })).toBe(
			'sessionHeader.anonymous.endChat.consultant.label'
		);
	});

	it('reads "Konto löschen" for the guest', () => {
		expect(anonymousEndChatLabelKey({ asCounsellor: false })).toBe(
			'sessionHeader.anonymous.endChat.label'
		);
	});
});
