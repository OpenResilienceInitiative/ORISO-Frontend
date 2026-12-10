import { describe, expect, it } from 'vite-plus/test';
import { liveChatGuestGates } from './liveChatGuestGates';

/*
 * Code review, Dec 2026: a converted (lasting) account counted as a guest
 * while the server's answer was still loading or had failed, so its sign-in
 * was stretched past a closed browser. The sign-in is now only stretched for
 * an account the server confirmed as a guest.
 */
describe('which live-chat guest behaviour applies', () => {
	const guest = { inLiveChatAsAsker: true };

	it('a confirmed guest: end dialog and resume window', () => {
		expect(liveChatGuestGates({ ...guest, lasting: false })).toEqual({
			guestEndState: true,
			resumeWindow: true
		});
	});

	it('while the answer is unknown: never stretch the sign-in', () => {
		expect(liveChatGuestGates({ ...guest, lasting: null })).toEqual({
			guestEndState: true,
			resumeWindow: false
		});
	});

	it('a lasting account: neither', () => {
		expect(liveChatGuestGates({ ...guest, lasting: true })).toEqual({
			guestEndState: false,
			resumeWindow: false
		});
	});

	it('outside a live chat: neither', () => {
		expect(
			liveChatGuestGates({
				inLiveChatAsAsker: false,
				lasting: false
			})
		).toEqual({ guestEndState: false, resumeWindow: false });
	});
});
