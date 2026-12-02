import { describe, expect, it } from 'vitest';
import { caseHandoverPersonOf, idsOfSamePerson } from './caseHandoverSelectAll';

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

	it('has no counsellor for an unassigned case', () => {
		expect(caseHandoverPersonOf(list[4], 'counsellor')).toBeUndefined();
	});
});

describe('idsOfSamePerson', () => {
	const all = new Set([1, 2, 3, 4, 5]);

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
