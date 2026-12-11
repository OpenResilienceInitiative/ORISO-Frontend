import { describe, expect, it } from 'vitest';
import {
	displayEntryInMobileBar,
	mobileBarItems,
	moreSubtitleKey,
	smartMoreAction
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

	// #2934: advice seekers have no Activity Timeline, and the bar keeps it
	// out even if a seeker-side item list still carries one.
	it("never puts the timeline in an advice seeker's bar", () => {
		const withTimeline = [
			{ to: '/sessions/user/view' },
			{ to: '/notifications' },
			{ to: '/booking/events' },
			{ to: '/profile' }
		];
		expect(mobileBarItems(withTimeline, false).map((i) => i.to)).toEqual([
			'/sessions/user/view'
		]);
	});

	it('keeps Anzeige in the bar for advice seekers only', () => {
		expect(displayEntryInMobileBar(false)).toBe(true);
		expect(displayEntryInMobileBar(true)).toBe(false);
	});
});

describe('smartMoreAction (#2744)', () => {
	const none = {
		openEnquiries: 0,
		openProposals: 0,
		newActivity: 0,
		hasActivityTimeline: true
	};

	it('sends counsellors to open enquiries first', () => {
		expect(
			smartMoreAction({
				isConsultant: true,
				openEnquiries: 3,
				openProposals: 2,
				newActivity: 5,
				hasActivityTimeline: true
			})
		).toEqual({
			to: '/sessions/consultant/sessionPreview',
			labelKey: 'navigation.moreSheet.cta.enquiries',
			count: 3
		});
	});

	it('then date proposals, then new activity', () => {
		expect(
			smartMoreAction({ isConsultant: true, ...none, openProposals: 1 })
				?.to
		).toBe('/booking/events');
		expect(
			smartMoreAction({ isConsultant: true, ...none, newActivity: 4 })?.to
		).toBe('/notifications');
	});

	// #2934 (Frank, 11 Dec): advice seekers have no activity page.
	it('does not offer new activity to a person without the Activity Timeline', () => {
		expect(
			smartMoreAction({
				isConsultant: false,
				...none,
				newActivity: 4,
				hasActivityTimeline: false
			})
		).toBeNull();
	});

	it('never offers enquiries to advice seekers', () => {
		expect(
			smartMoreAction({ isConsultant: false, ...none, openEnquiries: 3 })
		).toBeNull();
	});

	it('does not offer the page the person is already on', () => {
		expect(
			smartMoreAction({
				isConsultant: true,
				...none,
				newActivity: 1,
				pathname: '/notifications'
			})
		).toBeNull();
		expect(
			smartMoreAction({
				isConsultant: true,
				...none,
				openEnquiries: 2,
				newActivity: 1,
				pathname: '/sessions/consultant/sessionPreview/42'
			})?.to
		).toBe('/notifications');
		expect(
			smartMoreAction({
				isConsultant: true,
				...none,
				newActivity: 1,
				pathname: '/notifications-archive'
			})?.to
		).toBe('/notifications');
	});

	it('shows no button when nothing waits', () => {
		expect(smartMoreAction({ isConsultant: true, ...none })).toBeNull();
	});
});

describe('moreSubtitleKey (#2744)', () => {
	it('gives known routes a subtitle and others none', () => {
		expect(moreSubtitleKey('/profile')).toBe(
			'navigation.moreSheet.subtitle.profile'
		);
		expect(moreSubtitleKey('/addons/x')).toBeUndefined();
	});
});
