import { describe, expect, it } from 'vite-plus/test';
import { agencySelectionState, isAgencyOffered } from './agencySelectionState';

const centreA = { id: 5 };
const centreB = { id: 6 };
const centreC = { id: 7 };

describe('isAgencyOffered', () => {
	it('holds only for a centre the list has', () => {
		expect(isAgencyOffered(centreA, [centreA, centreB])).toBe(
			true
		);
		expect(isAgencyOffered(centreA, [centreB, centreC])).toBe(
			false
		);
		expect(isAgencyOffered(undefined, [centreB])).toBe(false);
		expect(isAgencyOffered(centreA, undefined)).toBe(false);
	});
});

describe('agencySelectionState', () => {
	it('drops a chosen centre a re-match no longer lists and waits for a new choice', () => {
		expect(
			agencySelectionState(centreA, [centreB, centreC])
		).toEqual({ agency: undefined, nextDisabled: true });
	});

	it('waits for a choice while nothing is chosen', () => {
		expect(
			agencySelectionState(undefined, [centreB, centreC])
		).toEqual({ agency: undefined, nextDisabled: true });
	});

	it('keeps a chosen centre the list still has', () => {
		const state = agencySelectionState(centreB, [centreB, centreC]);
		expect(state).toEqual({ agency: centreB, nextDisabled: false });
		expect(state?.agency).toBe(centreB);
	});

	it('takes the only centre, whatever was chosen before', () => {
		expect(agencySelectionState(centreA, [centreB])).toEqual({
			agency: centreB,
			nextDisabled: false
		});
	});

	it('offers no way on without a centre or with external ones only', () => {
		expect(agencySelectionState(centreA, [])).toEqual({
			agency: undefined,
			nextDisabled: true
		});
		expect(
			agencySelectionState(centreA, [
				{ id: 8, external: true },
				{ id: 9, external: true }
			])
		).toEqual({ agency: undefined, nextDisabled: true });
	});

	it('keeps a valid choice and changes nothing else while the list is not there', () => {
		expect(agencySelectionState(centreA, undefined)).toEqual({
			agency: centreA,
			nextDisabled: false
		});
		expect(agencySelectionState(undefined, undefined)).toBeUndefined();
	});
});
