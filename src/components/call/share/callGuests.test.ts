import { describe, expect, it } from 'vite-plus/test';
import { callGuestsOf, mediaRoomOf } from './callGuests';

const member = (
	userId: string,
	membership: string,
	rawDisplayName?: string
) => ({ userId, membership, rawDisplayName });

describe('callGuestsOf', () => {
	const conversation = [
		member('@counsellor:x', 'join', 'Berater'),
		member('@asker:x', 'join', 'Ratsuchende')
	];

	it('lists the people who are in the call room but not in the conversation', () => {
		expect(
			callGuestsOf({
				callMembers: [
					member('@counsellor:x', 'join', 'Berater'),
					member('@asker:x', 'join', 'Ratsuchende'),
					member('@guest:x', 'join', 'Blauer Otter')
				],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x'
			})
		).toEqual([{ matrixUserId: '@guest:x', name: 'Blauer Otter' }]);
	});

	it('keeps a guest who is invited and has not joined yet: the seat can be taken back', () => {
		expect(
			callGuestsOf({
				callMembers: [member('@guest:x', 'invite', 'Blauer Otter')],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x'
			})
		).toEqual([{ matrixUserId: '@guest:x', name: 'Blauer Otter' }]);
	});

	it('drops people who left, were removed or are banned', () => {
		expect(
			callGuestsOf({
				callMembers: [
					member('@gone:x', 'leave', 'A'),
					member('@banned:x', 'ban', 'B')
				],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x'
			})
		).toEqual([]);
	});

	it('never lists the counsellor themself, also when not in the conversation list', () => {
		expect(
			callGuestsOf({
				callMembers: [member('@counsellor:x', 'join', 'Berater')],
				conversationMembers: [],
				ownUserId: '@counsellor:x'
			})
		).toEqual([]);
	});

	it('does not count somebody who left the conversation as one of its members', () => {
		expect(
			callGuestsOf({
				callMembers: [member('@former:x', 'join', 'Früher dabei')],
				conversationMembers: [member('@former:x', 'leave')],
				ownUserId: '@counsellor:x'
			})
		).toEqual([{ matrixUserId: '@former:x', name: 'Früher dabei' }]);
	});

	it('gives no name when the room only knows the login', () => {
		expect(
			callGuestsOf({
				callMembers: [
					member('@guest:x', 'join', '@guest:x'),
					member('@other:x', 'join')
				],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x'
			})
		).toEqual([
			{ matrixUserId: '@guest:x', name: null },
			{ matrixUserId: '@other:x', name: null }
		]);
	});

	it('sorts by name, the nameless last, so the list does not jump', () => {
		expect(
			callGuestsOf({
				callMembers: [
					member('@c:x', 'join'),
					member('@b:x', 'join', 'Zebra'),
					member('@a:x', 'join', 'Otter')
				],
				conversationMembers: [],
				ownUserId: '@counsellor:x'
			}).map((guest) => guest.matrixUserId)
		).toEqual(['@a:x', '@b:x', '@c:x']);
	});
});

/*
 * Review of #3057 (Dev): every call room holds the MatrixRTC membership
 * reader, which the app invites itself. It was listed with "Entfernen" in
 * every call, and removing it failed with 404.
 */
describe('service accounts in the call room', () => {
	const conversation = [member('@counsellor:x', 'join', 'Berater')];

	it('never lists the MatrixRTC membership reader the deployment names', () => {
		expect(
			callGuestsOf({
				callMembers: [
					member('@counsellor:x', 'join', 'Berater'),
					member('@matrixrtc-auth:x', 'join', 'matrixrtc-auth'),
					member('@guest:x', 'join', 'Blauer Otter')
				],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x',
				serviceUserIds: ['@matrixrtc-auth:x']
			})
		).toEqual([{ matrixUserId: '@guest:x', name: 'Blauer Otter' }]);
	});

	it('lists nobody in a call that only holds the reader', () => {
		expect(
			callGuestsOf({
				callMembers: [
					member('@counsellor:x', 'join', 'Berater'),
					member('@matrixrtc-auth:x', 'invite')
				],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x',
				serviceUserIds: ['@matrixrtc-auth:x']
			})
		).toEqual([]);
	});

	it("leaves out the platform's technical accounts", () => {
		expect(
			callGuestsOf({
				callMembers: [
					member('@system:x', 'join', 'System'),
					member('@group-chat-system-7:x', 'join'),
					member('@agency-12-service:x', 'join')
				],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x'
			})
		).toEqual([]);
	});

	it('ignores an unset reader id instead of matching everybody without one', () => {
		expect(
			callGuestsOf({
				callMembers: [member('@guest:x', 'join', 'Blauer Otter')],
				conversationMembers: conversation,
				ownUserId: '@counsellor:x',
				serviceUserIds: ['']
			})
		).toHaveLength(1);
	});
});

describe('mediaRoomOf', () => {
	it('is the call room when the call has one of its own', () => {
		expect(
			mediaRoomOf({
				roomId: '!call:x',
				elementCallRoomId: '!call:x',
				signalRoomId: '!chat:x'
			})
		).toBe('!call:x');
	});

	it('is nothing when the call runs in the conversation room: its members are no guests', () => {
		expect(
			mediaRoomOf({ roomId: '!chat:x', signalRoomId: '!chat:x' })
		).toBeNull();
		expect(mediaRoomOf(null)).toBeNull();
	});
});
