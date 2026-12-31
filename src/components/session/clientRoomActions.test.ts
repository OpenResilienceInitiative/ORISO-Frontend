import { describe, expect, it } from 'vite-plus/test';
import { clientRoomActionsFor } from './clientRoomActions';

const base = {
	isRejectedSession: false,
	isReadOnlyViewer: false,
	isReadOnlyLiveChat: false,
	isDeletionLocked: false,
	isGuestExpired: false,
	canWriteThreads: true,
	canReplyToPassages: true
};

describe('what the client room of a conversation still allows', () => {
	it('a running conversation: everything', () => {
		expect(clientRoomActionsFor(base)).toEqual({
			reply: true,
			edit: true,
			delete: true,
			react: true,
			threadReply: true,
			passageReply: true,
			retry: true
		});
	});

	// Frank, 11 Dec 2026: an ended live chat (status 3, also after a
	// restore) or an archived one is read-only; nothing goes into the room.
	it('an ended or archived live chat: nothing', () => {
		expect(
			clientRoomActionsFor({ ...base, isReadOnlyLiveChat: true })
		).toEqual({
			reply: false,
			edit: false,
			delete: false,
			react: false,
			threadReply: false,
			passageReply: false,
			retry: false
		});
	});

	// FE#2974, ADR-049 D1: the chat stays readable until it is purged, and
	// nobody writes in it.
	it('a chat waiting for its deletion: nothing', () => {
		expect(
			clientRoomActionsFor({ ...base, isDeletionLocked: true })
		).toEqual({
			reply: false,
			edit: false,
			delete: false,
			react: false,
			threadReply: false,
			passageReply: false,
			retry: false
		});
	});

	// Frank, 23 Dec 2026: the direct-link guest's account is gone.
	it('a chat whose guest access expired: nothing', () => {
		expect(clientRoomActionsFor({ ...base, isGuestExpired: true })).toEqual(
			{
				reply: false,
				edit: false,
				delete: false,
				react: false,
				threadReply: false,
				passageReply: false,
				retry: false
			}
		);
	});

	it('a rejected session: no reply, edit, delete, react or retry (unchanged)', () => {
		expect(
			clientRoomActionsFor({ ...base, isRejectedSession: true })
		).toMatchObject({
			reply: false,
			edit: false,
			delete: false,
			react: false,
			retry: false
		});
	});

	it('a read-only viewer: no reply or reaction, own edits stay (unchanged)', () => {
		expect(
			clientRoomActionsFor({ ...base, isReadOnlyViewer: true })
		).toMatchObject({
			reply: false,
			react: false,
			edit: true,
			delete: true
		});
	});

	it('follows the thread and passage rights it is given', () => {
		expect(
			clientRoomActionsFor({
				...base,
				canWriteThreads: false,
				canReplyToPassages: false
			})
		).toMatchObject({ threadReply: false, passageReply: false });
	});
});
