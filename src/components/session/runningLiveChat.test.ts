// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { findRunningLiveChat } from './runningLiveChat';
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

describe('the live chat a counsellor is running', () => {
	it('is their own accepted live chat', () => {
		expect(
			findRunningLiveChat([row(1, 3), row(2, 2), row(3, 1)], 'me')
		).toEqual({ sessionId: 2, name: 'guest2', roomId: '!r2:x' });
	});

	it('names the guest by their chosen display name when there is one', () => {
		expect(
			findRunningLiveChat([row(2, 2, { displayName: 'Fuchs' })], 'me')
				?.name
		).toBe('Fuchs');
	});

	it('ignores finished, waiting, registered and supervised conversations', () => {
		expect(
			findRunningLiveChat(
				[
					row(1, 3),
					row(2, 1),
					row(3, 2, { registrationType: 'REGISTERED' }),
					row(4, 2, { consultantId: 'colleague' })
				],
				'me'
			)
		).toBeNull();
	});

	it('leaves out the chat that is being accepted', () => {
		expect(findRunningLiveChat([row(2, 2)], 'me', 2)).toBeNull();
	});

	it('takes the most recent one when several run (legacy data)', () => {
		expect(
			findRunningLiveChat([row(2, 2), row(5, 2)], 'me')?.sessionId
		).toBe(5);
	});

	it('copes with no list and no user', () => {
		expect(findRunningLiveChat(undefined, 'me')).toBeNull();
		expect(findRunningLiveChat([row(2, 2)], undefined)).toBeNull();
	});
});
