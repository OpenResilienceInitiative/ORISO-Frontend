import { describe, expect, it } from 'vitest';
import { toGroupStackMembers } from './groupStackMembers';

const members = [
	{ userId: '@u-7f3a:example', name: 'Charlie' },
	{ userId: '@c-1:example', name: 'beraterin.mueller' },
	{ userId: '@guest:example', name: 'guest' }
];
const chatMembers: UserService.Schemas.ChatMemberResponseDTO[] = [
	{
		_id: '@u-7f3a:example',
		username: 'swallow_charlie_6032',
		role: 'ADVICE_SEEKER'
	},
	{
		_id: '@c-1:example',
		username: 'beraterin.mueller',
		displayName: 'Frau Müller',
		role: 'CONSULTANT',
		avatarKind: 'ICON',
		avatarId: 'owl'
	}
];

describe('toGroupStackMembers (#1849 §3)', () => {
	it('gives the header the username, role and pick the server knows for each member', () => {
		const [asker, counsellor] = toGroupStackMembers(members, chatMembers);
		expect(asker).toMatchObject({
			userId: '@u-7f3a:example',
			username: 'swallow_charlie_6032',
			displayName: 'Charlie',
			isAsker: true
		});
		expect(counsellor).toMatchObject({
			userId: '@c-1:example',
			displayName: 'Frau Müller',
			isCounsellor: true,
			avatarKind: 'ICON',
			avatarId: 'owl'
		});
		expect(counsellor.username).toBe('c-1');
	});

	it('names a member by the public name of the member list, not the login in the Matrix profile', () => {
		const [, counsellor] = toGroupStackMembers(members, chatMembers);
		expect(counsellor.displayName).toBe('Frau Müller');
	});

	it('survives a room member whose name only looks encoded', () => {
		expect(() =>
			toGroupStackMembers([{ userId: '@e:example', name: 'enc' }])
		).not.toThrow();
	});

	it('keeps the Matrix localpart for a member the server does not list', () => {
		const [, , guest] = toGroupStackMembers(members, chatMembers);
		expect(guest).toEqual({
			userId: '@guest:example',
			username: 'guest',
			displayName: 'guest'
		});
	});
});
