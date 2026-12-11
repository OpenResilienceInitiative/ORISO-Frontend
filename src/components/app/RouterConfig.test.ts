// @vitest-environment oriso-jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as React from 'react';
import { matchRoutes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { toV7Paths } from '../../utils/routeHelpers';

const Stub = () => React.createElement('div');
// Distinct stubs so the profile-icon assertions below can tell the
// single-person design-system assets apart from every other rail icon.
const ProfileOutlineStub = () => React.createElement('div');
const ProfileFilledStub = () => React.createElement('div');

vi.mock('../../globalState', () => ({
	AUTHORITIES: {
		ASKER_DEFAULT: 'ASKER_DEFAULT',
		ANONYMOUS_DEFAULT: 'ANONYMOUS_DEFAULT',
		CONSULTANT_DEFAULT: 'CONSULTANT_DEFAULT'
	},
	hasUserAuthority: vi.fn(() => false)
}));
vi.mock('../sessionsList/SessionsListWrapper', () => ({
	SessionsListWrapper: Stub
}));
vi.mock('../askerInfo/AskerInfo', () => ({ AskerInfo: Stub }));
vi.mock('../profile/Profile', () => ({ Profile: Stub }));
vi.mock('../session/SessionViewEmpty', () => ({ SessionViewEmpty: Stub }));
vi.mock('../conversationCreate/CreateConversationView', () => ({
	CreateConversationView: Stub
}));
vi.mock('../groupChat/GroupChatInfo', () => ({ GroupChatInfo: Stub }));
vi.mock('../tools/ToolsList', () => ({ ToolsList: Stub }));
vi.mock('../../containers/overview/overview', () => ({ OverviewPage: Stub }));
vi.mock('../notificationsCenter/NotificationsCenter', () => ({
	NotificationsCenter: Stub
}));
vi.mock('../draftsCenter/DraftsCenter', () => ({ DraftsCenter: Stub }));
vi.mock('../directLinks/DirectLinksMoved', () => ({
	DirectLinksMoved: Stub
}));
vi.mock('../../resources/img/icons/overview_outline.svg', () => ({
	ReactComponent: Stub
}));
vi.mock('../../resources/img/icons/overview_filled.svg', () => ({
	ReactComponent: Stub
}));
vi.mock('../../resources/img/icons/tools_outline.svg', () => ({
	ReactComponent: Stub
}));
vi.mock('../../resources/img/icons/tools_filled.svg', () => ({
	ReactComponent: Stub
}));
vi.mock('../../resources/img/icons/calendar_outline.svg', () => ({
	ReactComponent: Stub
}));
vi.mock('../../resources/img/icons/calendar_filled.svg', () => ({
	ReactComponent: Stub
}));
vi.mock('../../resources/img/icons/profil_outline.svg', () => ({
	ReactComponent: ProfileOutlineStub
}));
vi.mock('../../resources/img/icons/profil_filled.svg', () => ({
	ReactComponent: ProfileFilledStub
}));
vi.mock(
	'../../resources/img/icons/navigation/counsellor_request_400.svg',
	() => ({
		ReactComponent: Stub
	})
);
vi.mock(
	'../../resources/img/icons/navigation/counsellor_request_filled.svg',
	() => ({
		ReactComponent: Stub
	})
);

const { RouterConfigConsultant, RouterConfigUser } = await import(
	'./RouterConfig'
);
const { hasUserAuthority } = await import('../../globalState');

const settings = {
	useOverviewPage: false,
	urls: {}
} as any;

describe('RouterConfigConsultant navigation', () => {
	it('keeps drafts as a route but not as a top-level rail item', () => {
		const routerConfig = RouterConfigConsultant(settings);
		const navigation = routerConfig.navigation;

		// Drafts moved into the individual sections — no longer a rail item.
		expect(navigation.map((item) => item.to)).toEqual(
			expect.arrayContaining(['/notifications', '/profile'])
		);
		expect(navigation.map((item) => item.to)).not.toContain('/drafts');

		// The DraftsCenter page itself stays reachable via its route.
		expect(routerConfig.profileRoutes).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					path: '/drafts',
					exact: true
				})
			])
		);

		const notificationIndex = navigation.findIndex(
			(item) => item.to === '/notifications'
		);
		const profileIndex = navigation.findIndex(
			(item) => item.to === '/profile'
		);
		expect(notificationIndex).toBeGreaterThanOrEqual(0);
		expect(profileIndex).toBeGreaterThan(notificationIndex);
	});

	it('shows "Meine Termine" directly before "Mein Profil" (#2328)', () => {
		const order = RouterConfigConsultant(settings).navigation.map(
			(item) => item.to
		);

		expect(order.slice(-3)).toEqual([
			'/notifications',
			'/booking/events',
			'/profile'
		]);
	});
});

describe('"My direct links" moved into the calendar list (*19)', () => {
	it('has no rail item any more, the old route stays for bookmarks', () => {
		const routerConfig = RouterConfigConsultant(settings);

		expect(routerConfig.navigation.map((item) => item.to)).not.toContain(
			'/direct-links'
		);
		expect(routerConfig.profileRoutes).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ path: '/direct-links', exact: true })
			])
		);
	});

	it('is not offered to askers', () => {
		const navigation = RouterConfigUser(settings, false).navigation;
		expect(navigation.map((item) => item.to)).not.toContain(
			'/direct-links'
		);
	});
});

describe('"My profile" rail icon', () => {
	// #981: the rail used an inlined `supervised_user_circle` glyph (adult with
	// a supervised child). A profile is always a single person — for the
	// counsellor who reported it and for askers alike — so both role configs
	// must point at the single-person design-system assets.
	it.each([
		['consultant', () => RouterConfigConsultant(settings)],
		['asker', () => RouterConfigUser(settings, false)]
	])('uses the single-person profile asset for %s', (_role, build) => {
		const profileItem = build().navigation.find(
			(item) => item.to === '/profile'
		);

		expect(profileItem).toBeDefined();
		expect(profileItem.icon).toBe(ProfileOutlineStub);
		expect(profileItem.iconHover).toBe(ProfileOutlineStub);
		expect(profileItem.iconFilled).toBe(ProfileFilledStub);
	});
});

describe('RouterConfigUser navigation', () => {
	it('does not hide My profile behind an Anonymous- username prefix (#1216)', () => {
		const source = readFileSync(
			join(process.cwd(), 'src/components/app/RouterConfig.tsx'),
			'utf8'
		);
		expect(source).not.toMatch(/startsWith\(\s*['"]Anonymous-['"]\s*\)/);

		const profileItem = RouterConfigUser(settings, false).navigation.find(
			(item) => item.to === '/profile'
		);

		expect(profileItem).toBeDefined();
		expect(profileItem.condition).toBeUndefined();
	});

	it('keeps the Activity Timeline rail item and route but hides it from askers', () => {
		const routerConfig = RouterConfigUser(settings, false);
		const timelineItem = routerConfig.navigation.find(
			(item) => item.to === '/notifications'
		);

		// The rail item must exist — this fails if the route is removed.
		expect(timelineItem).toBeDefined();

		// Askers (ASKER_DEFAULT authority) must not see the timeline …
		const askerData = { grantedAuthorities: ['ASKER_DEFAULT'] };
		vi.mocked(hasUserAuthority).mockReturnValue(true);
		expect(timelineItem.condition(askerData)).toBe(false);
		expect(hasUserAuthority).toHaveBeenCalledWith(
			'ASKER_DEFAULT',
			askerData
		);

		// … while non-asker users do.
		vi.mocked(hasUserAuthority).mockReturnValue(false);
		expect(
			timelineItem.condition({
				grantedAuthorities: ['CONSULTANT_DEFAULT']
			})
		).toBe(true);

		// The NotificationsCenter page itself stays reachable via its route
		// for everyone who has the rail item.
		const timelineRoute = routerConfig.profileRoutes.find(
			(route) => route.path === '/notifications'
		);
		expect(timelineRoute).toEqual(
			expect.objectContaining({ path: '/notifications', exact: true })
		);
		expect(
			timelineRoute.condition({
				grantedAuthorities: ['CONSULTANT_DEFAULT']
			})
		).toBe(true);
	});

	/* Frank (11 Dec, #2934): advice seekers have no Activity Timeline. On Dev
	   a seeker still opened /notifications by typing the URL. Without the
	   route the catch-all sends them to their chats. */
	describe('Activity Timeline route', () => {
		const timelineRoute = () =>
			RouterConfigUser(settings, false).profileRoutes.find(
				(route) => route.path === '/notifications'
			);
		const holds = (authority: string) =>
			vi
				.mocked(hasUserAuthority)
				.mockImplementation(
					(asked: string, user: any) =>
						asked === authority &&
						user?.grantedAuthorities?.includes(authority)
				);
		afterEach(() => {
			vi.mocked(hasUserAuthority).mockReset();
			vi.mocked(hasUserAuthority).mockReturnValue(false);
		});

		it('is not registered for a registered advice seeker', () => {
			holds('ASKER_DEFAULT');
			expect(
				timelineRoute().condition({
					grantedAuthorities: ['ASKER_DEFAULT']
				})
			).toBe(false);
		});

		it('is not registered for an anonymous live-chat guest', () => {
			holds('ANONYMOUS_DEFAULT');
			expect(
				timelineRoute().condition({
					grantedAuthorities: ['ANONYMOUS_DEFAULT']
				})
			).toBe(false);
		});

		it('stays for anyone else, with the same rule as the rail item', () => {
			holds('ASKER_DEFAULT');
			const routerConfig = RouterConfigUser(settings, false);
			const railItem = routerConfig.navigation.find(
				(item) => item.to === '/notifications'
			);
			expect(timelineRoute().condition({ grantedAuthorities: [] })).toBe(
				true
			);
			expect(railItem.condition).toBe(timelineRoute().condition);
		});
	});
});

describe('RouterConfigConsultant chat info', () => {
	it('routes an asker group by chat ID independently of a case with the same number', () => {
		const details = RouterConfigUser(settings, true).detailRoutes.flatMap(
			(route: Parameters<typeof toV7Paths>[0]) =>
				toV7Paths(route).map((path) => ({ path }))
		);
		const base = '/sessions/user/view';

		expect(matchRoutes(details, `${base}/chat/41`)?.at(-1)?.params).toEqual(
			{
				chatId: '41'
			}
		);
		expect(
			matchRoutes(details, `${base}/session/41`)?.at(-1)?.params
		).toEqual({ sessionId: '41' });
	});

	it('routes a consultant group by chat ID independently of a case with the same number', () => {
		const consultant = RouterConfigConsultant(settings);
		const detailRoutes = consultant.detailRoutes.flatMap(
			(route: Parameters<typeof toV7Paths>[0]) =>
				toV7Paths(route).map((path) => ({ path }))
		);
		const base = '/sessions/consultant/sessionView';

		expect(
			matchRoutes(detailRoutes, `${base}/chat/41`)?.at(-1)?.params
		).toEqual({
			chatId: '41'
		});
		expect(
			matchRoutes(detailRoutes, `${base}/session/41`)?.at(-1)?.params
		).toEqual({ sessionId: '41' });
		expect(
			matchRoutes(detailRoutes, `${base}/room/41`)?.at(-1)?.params
		).toEqual({
			groupId: 'room',
			sessionId: '41'
		});
		expect(
			RouterConfigUser(settings, true).detailRoutes
		).not.toContainEqual(
			expect.objectContaining({ path: `${base}/chat/:chatId` })
		);
	});

	it('provides a group info dialog route for participating askers', () => {
		const config = RouterConfigUser(settings, true);
		expect(config.dialogRoutes).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					path: '/sessions/user/view/:groupId/:sessionId/groupChatInfo'
				})
			])
		);
	});
	it('places chat info in the dialog routes instead of replacing the session', () => {
		const config = RouterConfigConsultant(settings);
		const path =
			'/sessions/consultant/sessionView/:groupId/:sessionId/groupChatInfo';
		expect(config.dialogRoutes.some((route) => route.path === path)).toBe(
			true
		);
		expect(
			config.userProfileRoutes.some((route) => route.path === path)
		).toBe(false);
	});
});
