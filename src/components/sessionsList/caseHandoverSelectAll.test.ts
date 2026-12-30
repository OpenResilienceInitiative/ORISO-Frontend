import { describe, expect, it } from 'vitest';
import { encodeUsername } from '../../utils/encryptionHelpers';
import {
	caseHandoverMatchedRole,
	caseHandoverPersonOf,
	idsOfSamePerson
} from './caseHandoverSelectAll';

const session = (id: number, counsellor?: string, asker?: string): any => ({
	item: { id },
	consultant: counsellor
		? {
				id: counsellor,
				username: counsellor,
				displayName: `Name ${counsellor}`
			}
		: undefined,
	user: asker ? { username: asker } : undefined
});

const list = [
	session(1, 'marge', 'lisa'),
	session(2, 'marge', 'bart'),
	session(3, 'homer', 'lisa'),
	session(4, 'marge', 'maggie'),
	session(5, undefined, 'lisa')
];

describe('caseHandoverPersonOf', () => {
	it('keeps a withheld counsellor key out of labels and text searches', () => {
		for (const missing of [null, undefined, '', '  ']) {
			const row = session(1, 'private-key', 'asker');
			Object.assign(row.consultant, {
				displayName: missing,
				firstName: missing,
				lastName: missing,
				username: missing
			});
			expect(caseHandoverPersonOf(row, 'counsellor')).toEqual({
				key: 'private-key',
				name: ''
			});
			expect(caseHandoverMatchedRole(row, { query: 'private-key' })).toBe(
				'asker'
			);
		}
	});

	it('keeps the permitted full name when the display name is blank', () => {
		const row = session(1, 'c-1', 'asker');
		Object.assign(row.consultant, {
			displayName: '  ',
			firstName: 'Mia',
			lastName: 'Winter'
		});
		expect(caseHandoverPersonOf(row, 'counsellor')?.name).toBe(
			'Mia Winter'
		);
	});

	it('names the counsellor by display name and the asker by pseudonym', () => {
		expect(caseHandoverPersonOf(list[0], 'counsellor')).toEqual({
			key: 'marge',
			name: 'Name marge'
		});
		expect(caseHandoverPersonOf(list[0], 'asker')).toEqual({
			key: 'lisa',
			name: 'lisa'
		});
	});

	it('shows encoded names readable and keeps the stored value as key', () => {
		const encodedAsker = encodeUsername('Sonnenblume');
		const encodedCounsellor = encodeUsername('m.mustermann');
		const encoded: any = {
			item: { id: 9 },
			consultant: { id: 'c-9', username: encodedCounsellor },
			user: { username: encodedAsker, displayName: encodedAsker }
		};
		expect(caseHandoverPersonOf(encoded, 'asker')).toEqual({
			key: encodedAsker,
			name: 'Sonnenblume'
		});
		expect(caseHandoverPersonOf(encoded, 'counsellor')).toEqual({
			key: 'c-9',
			name: 'm.mustermann'
		});
	});

	it('has nobody for a card rendered before its session exists (CodeRabbit on #2708)', () => {
		expect(caseHandoverPersonOf(undefined, 'counsellor')).toBeUndefined();
		expect(caseHandoverPersonOf(undefined, 'asker')).toBeUndefined();
	});

	it('has no counsellor for an unassigned case', () => {
		expect(caseHandoverPersonOf(list[4], 'counsellor')).toBeUndefined();
	});

	it('never groups two unknown owners by a blank identifier', () => {
		const rows = [1, 2].map((id) => ({
			item: { id },
			consultant: { id: ' ', consultantId: '', username: '  ' }
		}));
		expect(caseHandoverPersonOf(rows[0], 'counsellor')).toBeUndefined();
		expect(
			idsOfSamePerson(rows, rows[0], 'counsellor', new Set([1, 2]))
		).toEqual([]);
	});

	it('uses the next real key when an earlier key is blank', () => {
		const row = { consultant: { id: ' ', consultantId: 'owner' } };
		expect(caseHandoverPersonOf(row, 'counsellor')).toEqual({
			key: 'owner',
			name: ''
		});
	});
});

describe('idsOfSamePerson', () => {
	const all = new Set([1, 2, 3, 4, 5]);

	it('keeps unnamed owners apart and honours the selectable set', () => {
		const rows = ['one', 'two', 'one', 'one'].map(
			(consultantId, index) => ({
				item: { id: index + 1 },
				consultant: { consultantId }
			})
		);
		expect(
			idsOfSamePerson(rows, rows[0], 'counsellor', new Set([1, 2, 4]))
		).toEqual([1, 4]);
		expect(idsOfSamePerson(rows, rows[1], 'counsellor', all)).toEqual([2]);
	});

	it('finds every loaded case of the same counsellor', () => {
		expect(idsOfSamePerson(list, list[0], 'counsellor', all)).toEqual([
			1, 2, 4
		]);
	});

	it('finds every loaded case of the same advice seeker', () => {
		expect(idsOfSamePerson(list, list[0], 'asker', all)).toEqual([1, 3, 5]);
	});

	it('leaves out cases that cannot be selected (granted or pending)', () => {
		expect(
			idsOfSamePerson(list, list[0], 'counsellor', new Set([1, 4]))
		).toEqual([1, 4]);
	});

	it('selects nothing when the reference has no such person', () => {
		expect(idsOfSamePerson(list, list[4], 'counsellor', all)).toEqual([]);
	});
});

/* Frank (2 Dec 2026): the card says who is who, and the role the search was
   about stands out — the counsellor when a counsellor was searched. */
describe('caseHandoverMatchedRole', () => {
	const found: any = {
		item: { id: 1, askerMatrixUserId: '@lisa:oriso.test' },
		consultant: {
			id: 'marge',
			username: 'marge',
			displayName: 'Marge Simpson'
		},
		user: { username: 'lisa', displayName: 'lisa' }
	};

	it('is the advice seeker when nothing points at the counsellor', () => {
		expect(caseHandoverMatchedRole(found, {})).toBe('asker');
		expect(caseHandoverMatchedRole(found, { query: 'lisa' })).toBe('asker');
		expect(caseHandoverMatchedRole(undefined, { query: 'marge' })).toBe(
			'asker'
		);
	});

	it('is the counsellor when the counsellor was picked as a person', () => {
		expect(
			caseHandoverMatchedRole(found, {
				selectedPersonIds: ['consultant:marge:7']
			})
		).toBe('counsellor');
	});

	it('stays the advice seeker when the advice seeker was picked too', () => {
		expect(
			caseHandoverMatchedRole(found, {
				selectedPersonIds: [
					'consultant:marge:7',
					'asker:@lisa:oriso.test:7'
				]
			})
		).toBe('asker');
	});

	it('is the counsellor when the typed text names only the counsellor', () => {
		expect(caseHandoverMatchedRole(found, { query: ' Simps ' })).toBe(
			'counsellor'
		);
	});

	it('a refined search stands out by the term added last (FE#2718)', () => {
		expect(
			caseHandoverMatchedRole(found, { query: 'lisa + Marge Simpson' })
		).toBe('counsellor');
		expect(
			caseHandoverMatchedRole(found, { query: 'Marge Simpson + lisa' })
		).toBe('asker');
	});
});
