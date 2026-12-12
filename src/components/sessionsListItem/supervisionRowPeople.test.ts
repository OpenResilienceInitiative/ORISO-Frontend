import { describe, expect, it } from 'vite-plus/test';
import {
	readableCounsellorName,
	supervisionRowPeople
} from './supervisionRowPeople';

const ROLES = {
	counsellor: 'Berater:in',
	asker: 'Ratsuchende:r',
	deletedGuest: 'Gelöschter Gast'
};

describe('readableCounsellorName (supervision row, Frank 7 Dec 2026)', () => {
	it('takes the public display name when the internal name is a login', () => {
		expect(
			readableCounsellorName({
				consultant: { displayName: 'Marge Simpson', username: 'x' },
				supervision: {
					counsellorDisplayName: 'marge.simpson_at_trail.ist'
				}
			})
		).toBe('Marge Simpson');
	});

	it('takes the internal name (#996) first, as the supervision side room does', () => {
		expect(
			readableCounsellorName({
				consultant: { displayName: 'Marge', username: 'x' },
				supervision: { counsellorDisplayName: 'Marge S. (Team Mitte)' }
			})
		).toBe('Marge S. (Team Mitte)');
	});

	it('takes the internal name (#996) before a login', () => {
		expect(
			readableCounsellorName({
				consultant: { username: 'marge.simpson_at_trail.ist' },
				supervision: { counsellorDisplayName: 'Marge S. (Team Mitte)' }
			})
		).toBe('Marge S. (Team Mitte)');
	});

	it('never reads first and last name (legal names stay out, as in supervisionCounterpart)', () => {
		expect(
			readableCounsellorName({
				consultant: {
					firstName: 'Marge',
					lastName: 'Simpson',
					username: 'marge.simpson_at_trail.ist'
				}
			})
		).toBe('marge.simpson@trail.ist');
		expect(
			readableCounsellorName({
				consultant: {
					id: 'c-1',
					firstName: 'Marge',
					lastName: 'Simpson'
				}
			})
		).toBeNull();
	});

	it('shows a login only as the last resort, with a readable @', () => {
		// dev, 4 Dec 2026: the list sends only this for the counsellor.
		expect(
			readableCounsellorName({
				consultant: { displayName: null, username: null },
				supervision: {
					counsellorDisplayName: 'marge.simpson_at_trail.ist'
				}
			})
		).toBe('marge.simpson@trail.ist');
	});

	it('returns null when nothing names the counsellor', () => {
		expect(readableCounsellorName({})).toBeNull();
	});
});

describe('supervisionRowPeople', () => {
	const session = {
		consultant: {
			id: 'c-1',
			displayName: 'Marge Simpson',
			username: 'marge',
			avatarKind: 'animal',
			avatarId: 'fox'
		},
		user: { username: 'forelle_toni_5043' },
		item: {
			consultantMatrixUserId: '@marge:oriso',
			askerMatrixUserId: '@forelle_toni_5043:oriso',
			supervision: {}
		}
	};

	it('puts the counsellor first and the advice seeker second, each with a role', () => {
		const people = supervisionRowPeople(session, ROLES);
		expect(people).not.toBeNull();
		expect(people!.counsellor).toMatchObject({
			userId: '@marge:oriso',
			displayName: 'Marge Simpson',
			isCounsellor: true,
			roleLabel: 'Berater:in',
			avatarKind: 'animal',
			avatarId: 'fox'
		});
		expect(people!.asker).toMatchObject({
			userId: '@forelle_toni_5043:oriso',
			displayName: 'forelle_toni_5043',
			isAsker: true,
			roleLabel: 'Ratsuchende:r'
		});
		expect(people!.participants.map((p) => p.userId)).toEqual([
			'@marge:oriso',
			'@forelle_toni_5043:oriso'
		]);
	});

	it('without any name shows the role once, not as name and role', () => {
		const people = supervisionRowPeople(
			{
				consultant: { id: 'c-1' },
				user: { username: 'enc.xyz' },
				item: { askerMatrixUserId: '@a:oriso' }
			},
			ROLES
		);
		expect(people!.counsellor.displayName).toBe('Berater:in');
		expect(people!.counsellor.roleLabel).toBeUndefined();
		expect(people!.asker.displayName).toBe('Ratsuchende:r');
		expect(people!.asker.roleLabel).toBeUndefined();
	});

	it('never hands first or last name to the counsellor face', () => {
		const people = supervisionRowPeople(
			{
				...session,
				consultant: {
					id: 'c-1',
					firstName: 'Marge',
					lastName: 'Simpson'
				}
			},
			ROLES
		);
		expect(people!.counsellor.displayName).toBe('Berater:in');
		expect(people!.counsellor.firstName).toBeUndefined();
		expect(people!.counsellor.lastName).toBeUndefined();
	});

	it('names a deleted guest as deleted, not by the old username', () => {
		const people = supervisionRowPeople(
			{
				...session,
				user: {
					username: 'forelle_toni_5043',
					temporaryAccount: { deleted: true }
				}
			},
			ROLES
		);
		expect(people!.asker.displayName).toBe('Gelöschter Gast');
		expect(people!.asker.roleLabel).toBeUndefined();
	});

	it('is null without a counsellor or without an advice seeker', () => {
		expect(
			supervisionRowPeople(
				{
					...session,
					consultant: undefined,
					item: { askerMatrixUserId: 'a' }
				},
				ROLES
			)
		).toBeNull();
		expect(
			supervisionRowPeople(
				{
					...session,
					user: undefined,
					item: { consultantMatrixUserId: 'c' }
				},
				ROLES
			)
		).toBeNull();
	});
});
