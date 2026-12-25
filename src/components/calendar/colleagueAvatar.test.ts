import { describe, expect, it } from 'vitest';
import { COLLEAGUE_AVATAR_CLASS, colleagueAvatarOf } from './calendarAvatar';
import { colleagueFromApi } from './calendarApiMapping';

describe('colleague avatars (#2744)', () => {
	it('uses the motif the counsellor picked', () => {
		const avatar = colleagueAvatarOf({
			id: 'kaya',
			displayName: 'A. Kaya',
			avatar: { avatarKind: 'ICON', avatarId: 'owl' }
		});
		expect(avatar).toEqual({
			userId: 'kaya',
			username: 'A. Kaya',
			choice: { kind: 'motif', file: 'owl.svg' }
		});
	});

	it('falls back to initials on the counsellor circle without a pick', () => {
		expect(
			colleagueAvatarOf({ id: 'demir', displayName: 'E. Demir' })
		).toBeUndefined();
		expect(
			colleagueAvatarOf({
				id: 'demir',
				displayName: 'E. Demir',
				avatar: { avatarKind: 'INITIALS' }
			})
		).toBeUndefined();
		expect(COLLEAGUE_AVATAR_CLASS).toBe('calAvatar--counsellor');
	});
});

describe('colleagueFromApi avatar (#2744)', () => {
	it('keeps the avatar fields when UserService sends them', () => {
		const colleague = colleagueFromApi({
			id: 'kaya',
			displayName: 'A. Kaya',
			relation: 'SAME_AGENCY',
			avatarKind: 'ICON',
			avatarId: 'owl'
		} as Parameters<typeof colleagueFromApi>[0]);
		expect(colleague.avatar).toEqual({
			avatarKind: 'ICON',
			avatarId: 'owl'
		});
	});

	it('adds no avatar when UserService sends none', () => {
		const colleague = colleagueFromApi({
			id: 'demir',
			displayName: 'E. Demir',
			relation: 'SAME_AGENCY'
		} as Parameters<typeof colleagueFromApi>[0]);
		expect(colleague).not.toHaveProperty('avatar');
	});
});
