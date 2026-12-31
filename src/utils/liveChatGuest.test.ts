import { describe, expect, it } from 'vite-plus/test';
import { isLiveChatGuest } from './liveChatGuest';

const liveChat = { conversationType: 'LIVE_CHAT' };
const counselling = { conversationType: 'AGENCY_COUNSELLING' };

/**
 * #3081: guests hold a normal `user` account. The old check read a Keycloak
 * role that no guest had any more, so every rule for guests was silently off.
 */
describe('isLiveChatGuest', () => {
	it('recognises an account that only has live chats', () => {
		expect(isLiveChatGuest({ sessions: [liveChat, liveChat] })).toBe(true);
	});

	it('recognises an older live chat by its registration type', () => {
		expect(
			isLiveChatGuest({
				sessions: [
					{ conversationType: null, registrationType: 'ANONYMOUS' }
				]
			})
		).toBe(true);
	});

	it('does not treat someone with written counselling as a guest', () => {
		expect(isLiveChatGuest({ sessions: [counselling] })).toBe(false);
		expect(isLiveChatGuest({ sessions: [liveChat, counselling] })).toBe(
			false
		);
	});

	it('is false without conversations or before the user data has loaded', () => {
		expect(isLiveChatGuest({ sessions: [] })).toBe(false);
		expect(isLiveChatGuest({})).toBe(false);
		expect(isLiveChatGuest(undefined)).toBe(false);
	});
});
