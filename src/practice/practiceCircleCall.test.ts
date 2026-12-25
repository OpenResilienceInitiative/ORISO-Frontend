import { describe, expect, it } from 'vite-plus/test';
import { practiceCircleCallAllowed } from './practiceCircleCall';

describe('practiceCircleCallAllowed (practice circle call, FE#2545)', () => {
	it('holds when the tenant leaves the call flags on or unset', () => {
		expect(practiceCircleCallAllowed(undefined)).toBe(true);
		expect(practiceCircleCallAllowed({})).toBe(true);
		expect(
			practiceCircleCallAllowed({
				featureCallsEnabled: true,
				featureVideoCallsEnabled: true,
				featureVideoCallsGroupChatsEnabled: true
			})
		).toBe(true);
	});

	it.each([
		'featureCallsEnabled',
		'featureVideoCallsEnabled',
		'featureVideoCallsGroupChatsEnabled'
	])('fails when the tenant switches %s off', (flag) => {
		expect(practiceCircleCallAllowed({ [flag]: false })).toBe(false);
	});
});
