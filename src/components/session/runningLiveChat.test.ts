// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { findRunningLiveChats } from './runningLiveChat';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';

const row = (
	id: number,
	status: number,
	{
		consultantId = 'me',
		registrationType = 'ANONYMOUS',
		username = `guest${id}`,
		displayName
	}: {
		consultantId?: string;
		registrationType?: string;
		username?: string;
		displayName?: string;
	} = {}
) =>
	({
		session: { id, status, registrationType, matrixRoomId: `!r${id}:x` },
		consultant: { id: consultantId },
		user: { username, displayName }
	}) as unknown as ListItemInterface;

describe('the live chats a counsellor is running', () => {
	it('is their own accepted live chat', () => {
		expect(
			findRunningLiveChats([row(1, 3), row(2, 2), row(3, 1)], 'me')
		).toEqual([{ sessionId: 2, name: 'guest2', roomId: '!r2:x' }]);
	});

	it('names the guest by their chosen display name when there is one', () => {
		expect(
			findRunningLiveChats([row(2, 2, { displayName: 'Fuchs' })], 'me')[0]
				.name
		).toBe('Fuchs');
	});

	it('ignores finished, waiting, registered and supervised conversations', () => {
		expect(
			findRunningLiveChats(
				[
					row(1, 3),
					row(2, 1),
					row(3, 2, { registrationType: 'REGISTERED' }),
					row(4, 2, { consultantId: 'colleague' })
				],
				'me'
			)
		).toEqual([]);
	});

	it('lists every running one, the newest first', () => {
		expect(
			findRunningLiveChats([row(2, 2), row(5, 2), row(3, 2)], 'me').map(
				(chat) => chat.sessionId
			)
		).toEqual([5, 3, 2]);
	});

	it('copes with no list and no user', () => {
		expect(findRunningLiveChats(undefined, 'me')).toEqual([]);
		expect(findRunningLiveChats([row(2, 2)], undefined)).toEqual([]);
	});
});
