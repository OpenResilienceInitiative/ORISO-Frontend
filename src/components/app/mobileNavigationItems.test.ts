import { describe, expect, it } from 'vitest';
import {
	displayEntryInMobileBar,
	mobileBarItems
} from './mobileNavigationItems';

const consultantNav = [
	{ to: '/sessions/consultant/sessionPreview' },
	{ to: '/sessions/consultant/sessionView' },
	{ to: '/notifications' },
	{ to: '/booking/events' },
	{ to: '/profile' }
];
const askerNav = [
	{ to: '/sessions/user/view' },
	{ to: '/notifications' },
	{ to: '/booking/events' },
	{ to: '/profile' }
];

describe('mobileBarItems (#2744)', () => {
	it('gives counsellors Anfragen, Gespräche and Termine, not the timeline', () => {
		expect(mobileBarItems(consultantNav, true).map((i) => i.to)).toEqual([
			'/sessions/consultant/sessionPreview',
			'/sessions/consultant/sessionView',
			'/booking/events'
		]);
	});

	it('leaves Termine out when the counsellor has no appointments', () => {
		const withoutBooking = consultantNav.filter(
			(i) => i.to !== '/booking/events'
		);
		expect(mobileBarItems(withoutBooking, true).map((i) => i.to)).toEqual([
			'/sessions/consultant/sessionPreview',
			'/sessions/consultant/sessionView'
		]);
	});

	it('gives a free counsellor slot to an add-on, never to the timeline', () => {
		const withAddon = [
			{ to: '/sessions/consultant/sessionView' },
			{ to: '/notifications' },
			{ to: '/addons/digisucht-tools/overview' },
			{ to: '/profile' }
		];
		expect(mobileBarItems(withAddon, true).map((i) => i.to)).toEqual([
			'/sessions/consultant/sessionView',
			'/addons/digisucht-tools/overview'
		]);
	});

	it('gives advice seekers their conversations only, no timeline', () => {
		expect(mobileBarItems(askerNav, false).map((i) => i.to)).toEqual([
			'/sessions/user/view'
		]);
	});

	it('keeps Anzeige in the bar for advice seekers only', () => {
		expect(displayEntryInMobileBar(false)).toBe(true);
		expect(displayEntryInMobileBar(true)).toBe(false);
	});
});
