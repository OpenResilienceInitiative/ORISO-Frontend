import { describe, expect, it } from 'vitest';
import { askerAvatarOf } from './askerName';
import { personAvatarChoiceOf } from './avatarChoice';
import { groupMemberAvatarOf } from './groupMemberAvatar';

type ChatMember = UserService.Schemas.ChatMemberResponseDTO;

const asker: ChatMember = {
	_id: '@u-7f3a:example',
	username: 'swallow_charlie_6032',
	displayName: 'Charlie',
	role: 'ADVICE_SEEKER'
};
const counsellor: ChatMember = {
	_id: '@c-1:example',
	username: 'beraterin.mueller',
	displayName: 'Frau Müller',
	role: 'CONSULTANT'
};

describe('groupMemberAvatarOf (#1849 §3)', () => {
	it('takes the advice seeker animal from the username, not the Matrix id', () => {
		const fields = groupMemberAvatarOf('@u-7f3a:example', [asker]);
		expect(fields).toMatchObject({
			username: 'swallow_charlie_6032',
			isAsker: true,
			isCounsellor: false
		});
		expect(
			askerAvatarOf({
				seed: '@u-7f3a:example',
				username: fields.username
			}).file
		).toBe('swallow.svg');
	});

	it('keeps the profile pick of a member', () => {
		const fields = groupMemberAvatarOf('@u-7f3a:example', [
			{ ...asker, avatarId: 'owl' }
		]);
		expect(personAvatarChoiceOf(fields, false)).toEqual({
			kind: 'animal',
			file: 'owl.svg'
		});
	});

	it('marks a counsellor so one without a pick shows initials, never an animal, and keeps their login out', () => {
		const fields = groupMemberAvatarOf('@c-1:example', [counsellor]);
		expect(fields.isCounsellor).toBe(true);
		expect(fields.username).toBeUndefined();
		expect(personAvatarChoiceOf(fields, true)).toEqual({
			kind: 'initials'
		});
	});

	it('does not hand a mail login on as the name the animal is read from', () => {
		const fields = groupMemberAvatarOf('@u-7f3a:example', [
			{ ...asker, username: 'charlie@example.org' }
		]);
		expect(fields.username).toBeUndefined();
	});

	it('knows nothing about someone the server did not list', () => {
		expect(groupMemberAvatarOf('@x:example', [asker])).toEqual({});
		expect(groupMemberAvatarOf(undefined, [asker])).toEqual({});
	});
});
