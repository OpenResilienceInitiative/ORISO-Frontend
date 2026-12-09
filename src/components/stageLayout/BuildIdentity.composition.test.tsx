// @vitest-environment oriso-jsdom
import * as React from 'react';
import { render, cleanup, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, it, expect, vi } from 'vite-plus/test';
import {
	AgencySpecificContext,
	LocaleContext,
	UserDataContext
} from '../../globalState';
import { StageLayout } from './StageLayout';
import { AuthenticatedBuildIdentityBoundary } from '../app/BuildIdentity';
import { GroupEntryRoom } from '../groupChat/entryRoom/GroupEntryRoom';
import { GroupWaitingRoom } from '../groupChat/entryRoom/GroupWaitingRoom';
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({
		urls: { toLogin: '/login', toRegistration: '/registration' }
	})
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, fallback?: string) => fallback ?? key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));
vi.mock('../registration/infoDrawer/InfoDrawer', () => ({
	InfoDrawer: () => null
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));
vi.mock('../stage/stage', () => ({ Stage: () => <div /> }));
afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});
const wrap = (child: React.ReactNode, initialPath = '/') => (
	<MemoryRouter initialEntries={[initialPath]}>
		<LocaleContext.Provider value={{ selectableLocales: [] } as any}>
			<AgencySpecificContext.Provider
				value={{ specificAgency: null } as any}
			>
				{child}
			</AgencySpecificContext.Provider>
		</LocaleContext.Provider>
	</MemoryRouter>
);
it('public build-only label owns exactly one identity without requiring legal links or release', () => {
	vi.stubEnv('REACT_APP_PLATFORM_VERSION', '');
	vi.stubEnv(
		'REACT_APP_BUILD_COMMIT',
		'abcdef0123456789abcdef0123456789abcdef01'
	);
	const { container } = render(
		wrap(
			<StageLayout stage={<div />}>
				<p>Public content</p>
			</StageLayout>
		)
	);
	expect(container.querySelectorAll('[data-build-commit]').length).toBe(1);
	expect(screen.getByTestId('build-identity').textContent).toBe('abcdef0');
});
it('authenticated waiting-room composition has one identity', () => {
	vi.stubEnv('REACT_APP_PLATFORM_VERSION', 'v2.0.6');
	vi.stubEnv(
		'REACT_APP_BUILD_COMMIT',
		'abcdef0123456789abcdef0123456789abcdef01'
	);
	// Exact ownership composition: AuthenticatedApp ready branch renders Routing
	// under its authenticated identity boundary. /groups/:chatId/entry resolves GroupEntryRoom,
	// which on successful loading renders this real GroupWaitingRoom subtree.
	// Authentication, fetching, router dispatch, CSS and browser layout are not executed here.
	const { container } = render(
		wrap(
			<AuthenticatedBuildIdentityBoundary>
				<GroupWaitingRoom
					plannedStart={null}
					eventId={42}
					rules={[]}
					active={false}
					onJoin={() => {}}
					nowMs={0}
				/>
			</AuthenticatedBuildIdentityBoundary>
		)
	);
	expect(container.querySelectorAll('[data-build-commit]')).toHaveLength(1);
});

const apiState = vi.hoisted(() => ({
	list: vi.fn(),
	room: vi.fn()
}));
vi.mock('../../api', () => ({
	apiGetAskerSessionList: apiState.list,
	apiGetGroupChatInfo: vi.fn(() => Promise.resolve({ active: false })),
	apiPutGroupChat: vi.fn(),
	GROUP_CHAT_API: { JOIN: '/join' }
}));
vi.mock('../../api/apiGetChatRoomById', () => ({
	apiGetChatRoomById: apiState.room
}));
vi.mock('../groupChat/useGroupChatAuthorContent', () => ({
	useGroupChatAuthorContent: () => ({ hintMessage: '', rules: [] })
}));
beforeEach(() => {
	vi.stubEnv('REACT_APP_PLATFORM_VERSION', 'v2.0.6');
	vi.stubEnv(
		'REACT_APP_BUILD_COMMIT',
		'abcdef0123456789abcdef0123456789abcdef01'
	);
	apiState.list.mockReset();
	apiState.room.mockReset().mockResolvedValue({ sessions: [] });
});
const assertStageIdentity = () => {
	const identities = screen.getAllByTestId('build-identity');
	expect(identities).toHaveLength(1);
	expect(identities[0].getAttribute('data-build-commit')).toBe(
		'abcdef0123456789abcdef0123456789abcdef01'
	);
	expect(
		identities[0].closest('.stageLayout__footer--withIdentity')
	).not.toBeNull();
};
it('keeps a standalone waiting room identity without an authenticated owner', () => {
	render(
		wrap(
			<GroupWaitingRoom
				plannedStart={null}
				eventId={42}
				rules={[]}
				active={false}
				onJoin={() => {}}
				nowMs={0}
			/>
		)
	);
	assertStageIdentity();
});
it('omits the build label on an ordinary authenticated route', () => {
	render(
		wrap(
			<AuthenticatedBuildIdentityBoundary>
				<p>Ordinary route</p>
			</AuthenticatedBuildIdentityBoundary>
		)
	);
	expect(screen.queryByTestId('build-identity')).toBeNull();
});
it('leaves public ownership intact when an authenticated tree is unmounted', () => {
	const { unmount } = render(
		wrap(
			<AuthenticatedBuildIdentityBoundary>
				<StageLayout stage={<div />}>
					<p>Inside shell</p>
				</StageLayout>
			</AuthenticatedBuildIdentityBoundary>
		)
	);
	assertStageIdentity();
	unmount();
	render(
		wrap(
			<StageLayout stage={<div />}>
				<p>Public again</p>
			</StageLayout>
		)
	);
	assertStageIdentity();
});
// Real router dispatch, GroupEntryRoom state, GroupWaitingRoom and StageLayout;
// only network/author content and unrelated artwork/config are substituted.
it.each(['ready', 'missing', 'failed'] as const)(
	'keeps one identity across the actual entry route loading -> %s transition',
	async (state) => {
		let resolveList: (value: {
			sessions: Array<{ chat: { id: number; active: boolean } }>;
		}) => void;
		let rejectList: (reason: Error) => void;
		apiState.list.mockImplementation(
			() =>
				new Promise((resolve, reject) => {
					resolveList = resolve;
					rejectList = reject;
				})
		);
		// The entry room waits for the signed-in client before it loads (#1499).
		const client = {
			grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
		};
		const { container } = render(
			wrap(
				<UserDataContext.Provider value={{ userData: client } as any}>
					<AuthenticatedBuildIdentityBoundary>
						<Routes>
							<Route
								path="/groups/:chatId/entry"
								element={<GroupEntryRoom />}
							/>
						</Routes>
					</AuthenticatedBuildIdentityBoundary>
				</UserDataContext.Provider>,
				'/groups/42/entry'
			)
		);
		await waitFor(() =>
			expect(
				container.querySelector('[data-cy="group-entry-loading"]')
			).not.toBeNull()
		);
		// Loading already stands in the waiting-room frame (#1219), so the
		// stage owns the identity from the first frame on.
		assertStageIdentity();
		if (state === 'failed') rejectList(new Error('offline'));
		else
			resolveList({
				sessions:
					state === 'ready'
						? [{ chat: { id: 42, active: false } }]
						: []
			});
		await waitFor(() =>
			expect(
				container.querySelector(
					state === 'ready'
						? '[data-cy="group-entry-room"]'
						: '[data-cy="group-entry-missing"]'
				)
			).not.toBeNull()
		);
		if (state === 'ready') assertStageIdentity();
		else expect(screen.queryByTestId('build-identity')).toBeNull();
		expect(
			container.querySelectorAll('.stageLayout__footer--withIdentity')
		).toHaveLength(state === 'ready' ? 1 : 0);
	}
);

// F5: uniqueness alone missed the fixed shell footer behind the real Join bar.
it('places the single nested waiting identity in the stage footer outside its action bar', () => {
	render(
		wrap(
			<AuthenticatedBuildIdentityBoundary>
				<GroupWaitingRoom
					plannedStart={new Date('2026-09-17T12:00:00Z')}
					eventId={42}
					rules={[]}
					active={false}
					onJoin={() => {}}
					nowMs={0}
				/>
			</AuthenticatedBuildIdentityBoundary>
		)
	);
	assertStageIdentity();
	const identity = screen.getByTestId('build-identity');
	const bar = document.querySelector('[data-cy="registration-footer"]');
	expect(bar).not.toBeNull();
	expect(bar.contains(identity)).toBe(false);
	expect(bar.contains(screen.getByTestId('group-entry-join'))).toBe(true);
	expect(bar.contains(screen.getByTestId('group-entry-calendar'))).toBe(true);
});
it('shows the build label only while a stage is mounted, including StrictMode remounts', () => {
	const tree = (stage: boolean) =>
		wrap(
			<React.StrictMode>
				<AuthenticatedBuildIdentityBoundary>
					{stage ? (
						<StageLayout stage={<div />}>
							<p>Stage route</p>
						</StageLayout>
					) : (
						<p>Ordinary route</p>
					)}
				</AuthenticatedBuildIdentityBoundary>
			</React.StrictMode>
		);
	const { rerender } = render(tree(false));
	expect(screen.queryByTestId('build-identity')).toBeNull();
	rerender(tree(true));
	assertStageIdentity();
	rerender(tree(false));
	expect(screen.queryByTestId('build-identity')).toBeNull();
	expect(
		document.querySelector('.stageLayout__footer--withIdentity')
	).toBeNull();
	rerender(tree(true));
	assertStageIdentity();
});
