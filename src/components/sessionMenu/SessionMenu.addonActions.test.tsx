// @vitest-environment oriso-jsdom
/**
 * Where the session header is compact (phone, narrow pane), the counsellor's
 * add-on header actions become rows of ⋮ and their badges add up on it.
 */
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within
} from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	ActiveSessionContext,
	AUTHORITIES,
	ConsultingTypesContext,
	ModalProvider,
	SessionsDataContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { useCaseAddonApps } from '../../addons/addonRegistry';
import { AddonAppInSlot } from '../../addons/addonRegistry';
import { AvailableAddon } from '../../addons/addonTypes';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { SessionMenu } from './SessionMenu';

vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('focus-trap-react', () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { count?: number }) =>
			options?.count != null ? `${key}:${options.count}` : key
	})
}));
vi.mock('../../hooks/useSessionTenantSettings', () => ({
	useSessionTenantSettings: () => ({ settings: {}, isLoading: false })
}));
vi.mock('../../hooks/useNotificationSettings', () => ({
	useNotificationSettings: () => ({
		settings: {},
		updateSettings: vi.fn()
	})
}));
vi.mock('../../hooks/useMatrixRoomUsers', () => ({
	useMatrixRoomUsers: () => ({ users: [] })
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({ releaseToggles: { enableNewNotifications: true } })
}));
vi.mock('../../addons/addonRegistry', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../addons/addonRegistry')>()),
	useCaseAddonApps: vi.fn()
}));

const addon: AvailableAddon = {
	name: 'digisucht-tools',
	version: '1.0.0',
	entry: '/e.js',
	apiBase: '/api',
	apps: [
		{
			id: 'tools',
			title: { de: 'Tools' },
			slots: ['consultant.session'],
			badge: 1
		},
		{
			id: 'documentation',
			title: { de: 'Dokumentation' },
			slots: ['consultant.session'],
			badge: 2
		}
	]
};
const headerApps: AddonAppInSlot[] = addon.apps.map((app) => ({ addon, app }));

const session = {
	isSession: true,
	isGroup: false,
	isEnquiry: false,
	rid: '!session:test',
	item: {
		id: 4711,
		agencyId: 5,
		consultingType: 0,
		matrixRoomId: '!session:test',
		status: 2,
		active: true,
		subscribed: true
	}
};

const counsellor = {
	userId: 'counsellor',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT]
};

const Search = () => (
	<output data-testid="search">{useLocation().search}</output>
);

const Menu = ({ addonActionsInMenu }: { addonActionsInMenu: boolean }) => (
	<MemoryRouter
		initialEntries={['/sessions/consultant/sessionView/session/4711']}
	>
		<SessionTypeContext.Provider
			value={
				{
					type: SESSION_LIST_TYPES.MY_SESSION,
					path: '/sessions/consultant/sessionView'
				} as any
			}
		>
			<UserDataContext.Provider value={{ userData: counsellor } as any}>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: session,
							reloadActiveSession: vi.fn()
						} as any
					}
				>
					<ConsultingTypesContext.Provider
						value={{ consultingTypes: [{ id: 0 }] } as any}
					>
						<SessionsDataContext.Provider
							value={{ dispatch: vi.fn() } as any}
						>
							<ModalProvider>
								<SessionMenu
									hasUserInitiatedStopOrLeaveRequest={{
										current: false
									}}
									addonActionsInMenu={addonActionsInMenu}
								/>
								<Search />
							</ModalProvider>
						</SessionsDataContext.Provider>
					</ConsultingTypesContext.Provider>
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		</SessionTypeContext.Provider>
	</MemoryRouter>
);

const menuButton = () => document.getElementById('iconV')!;
const headerActionRows = () =>
	Array.from(
		document.querySelectorAll<HTMLButtonElement>('[data-addon-menu-entry]')
	).filter((row) => row.dataset.addonAction?.startsWith('digisucht-tools/'));

beforeEach(() => {
	vi.mocked(useCaseAddonApps).mockImplementation((slot) =>
		slot === 'consultant.session' ? headerApps : []
	);
	vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(
		() => [{ width: 100, height: 40 }] as unknown as DOMRectList
	);
	window.matchMedia = ((query: string) => ({
		matches: false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
		addListener() {},
		removeListener() {}
	})) as any;
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('SessionMenu: add-on header actions on a compact header', () => {
	it('keeps them out of the menu while the header has room', () => {
		render(<Menu addonActionsInMenu={false} />);
		expect(headerActionRows()).toHaveLength(0);
		expect(
			document.querySelector('[data-cy="session-menu-badge"]')
		).toBeNull();
		expect(menuButton().getAttribute('aria-label')).toBe('app.menu');
	});

	it('lists each app with its title and count', () => {
		render(<Menu addonActionsInMenu />);
		fireEvent.click(menuButton());
		const rows = headerActionRows();
		expect(rows).toHaveLength(2);
		expect(rows[0].textContent).toContain('Tools');
		expect(
			within(rows[0]).getByRole('img', { name: 'addons.badge:1' })
		).toBeTruthy();
		expect(rows[1].textContent).toContain('Dokumentation');
		expect(
			within(rows[1]).getByRole('img', { name: 'addons.badge:2' })
		).toBeTruthy();
	});

	it('sums the badges on ⋮ and names them in its label', () => {
		render(<Menu addonActionsInMenu />);
		const badges = document.querySelectorAll(
			'[data-cy="session-menu-badge"]'
		);
		expect(badges).toHaveLength(2);
		badges.forEach((badge) => expect(badge.textContent).toBe('3'));
		expect(menuButton().getAttribute('aria-label')).toBe(
			'app.menu, Tools: addons.badge:1, Dokumentation: addons.badge:2'
		);
	});

	it('opens the app beside the chat like the header button does', () => {
		render(<Menu addonActionsInMenu />);
		fireEvent.click(menuButton());
		fireEvent.click(headerActionRows()[1]);
		expect(screen.getByTestId('search').textContent).toBe(
			'?addon=digisucht-tools%2Fdocumentation%2Fconsultant.session'
		);
	});
});
