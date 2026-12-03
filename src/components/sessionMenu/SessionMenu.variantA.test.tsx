// @vitest-environment oriso-jsdom
/**
 * Chat-room menu "Chatraum Einstellungen", Variant A (Frank, 2 Dec 2026):
 * one flat list in three named sections, no foldable groups; "Rat einholen"
 * and an unavailable Supervision row are hidden, not greyed out; Archivieren
 * is one line; Datenschutz and Impressum are a footer line of text links.
 */
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import {
	SupervisionPanelContext,
	type SupervisionPanelContextValue
} from '../supervisionPanel/SupervisionPanelContext';
import { SessionMenu } from './SessionMenu';

vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../hooks/useSessionTenantSettings', () => ({
	useSessionTenantSettings: () => ({ settings: {}, isLoading: false })
}));
vi.mock('../../hooks/useNotificationSettings', () => ({
	useNotificationSettings: () => ({ settings: {}, updateSettings: vi.fn() })
}));
vi.mock('../../hooks/useMatrixRoomUsers', () => ({
	useMatrixRoomUsers: () => ({ users: [], moderators: [] })
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({ releaseToggles: {} })
}));
vi.mock('../profile/NotificationSettings/NotificationConfigDialog', () => ({
	NotificationConfigDialog: () => null
}));
vi.mock('../furtherCounselling/RecommendFurtherCounsellingDialog', () => ({
	RecommendFurtherCounsellingDialog: () => null
}));
vi.mock('../../api/apiCaseHandover', () => ({
	apiCreateCaseHandoverOffer: vi.fn(),
	apiGetCaseHandoverReasons: vi.fn().mockResolvedValue([]),
	apiGetCaseHandoverRecipients: vi.fn().mockResolvedValue([]),
	apiGetCaseHandoverRequestStatus: vi.fn(),
	apiGetCaseHandoverStatus: vi.fn().mockResolvedValue(null),
	apiWithdrawCaseHandoverOffer: vi.fn()
}));
const modal = vi.hoisted(() => ({
	props: null as null | Record<string, unknown>
}));
vi.mock('../legalLinks/LegalLinkModal', () => ({
	LegalLinkModal: (props: Record<string, unknown>) => {
		modal.props = props;
		return null;
	}
}));

const counsellor = {
	userId: 'counsellor',
	userName: 'counsellor',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT]
};

const session = {
	isSession: true,
	isGroup: false,
	isEnquiry: false,
	rid: '!room1:m.test',
	agency: { id: 3, name: 'Beratungsstelle Mitte' },
	consultant: { id: 'counsellor' },
	item: {
		id: 1,
		consultingType: 0,
		matrixRoomId: '!room1:m.test',
		status: 2,
		topic: { id: 7, name: 'Schulden', description: '' }
	}
};

const legalLinks = [
	{
		label: 'legal.privacy.label',
		getUrl: () => '/datenschutz',
		url: '/datenschutz',
		registration: true
	},
	{
		label: 'legal.imprint.label',
		getUrl: () => '/impressum',
		url: '/impressum',
		registration: true
	}
];

const supervision = (available: boolean): SupervisionPanelContextValue => ({
	visible: true,
	available,
	isExpanded: false,
	unreadCount: 0,
	expand: vi.fn()
});

const renderMenu = ({
	isAskerInfoAvailable = true,
	supervisionAvailable = false
}: {
	isAskerInfoAvailable?: boolean;
	supervisionAvailable?: boolean;
} = {}) => {
	render(
		<MemoryRouter>
			<ModalProvider>
				<SessionTypeContext.Provider
					value={
						{
							type: SESSION_LIST_TYPES.MY_SESSION,
							path: '/sessions/consultant/sessionView'
						} as any
					}
				>
					<UserDataContext.Provider
						value={{ userData: counsellor } as any}
					>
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
									value={
										{
											dispatch: vi.fn(),
											sessions: []
										} as any
									}
								>
									<LegalLinksContext.Provider
										value={legalLinks as any}
									>
										<SupervisionPanelContext.Provider
											value={supervision(
												supervisionAvailable
											)}
										>
											<SessionMenu
												hasUserInitiatedStopOrLeaveRequest={{
													current: false
												}}
												isAskerInfoAvailable={
													isAskerInfoAvailable
												}
												bannedUsers={[]}
											/>
										</SupervisionPanelContext.Provider>
									</LegalLinksContext.Provider>
								</SessionsDataContext.Provider>
							</ConsultingTypesContext.Provider>
						</ActiveSessionContext.Provider>
					</UserDataContext.Provider>
				</SessionTypeContext.Provider>
			</ModalProvider>
		</MemoryRouter>
	);
	fireEvent.click(screen.getAllByRole('button', { name: 'app.menu' })[0]);
	return document.getElementById('flyout')!;
};

const visibleSectionLabels = (flyout: HTMLElement) =>
	Array.from(
		flyout.querySelectorAll<HTMLElement>(
			'.chatMenuDropdown__labelledSection:not([hidden]) > .chatMenuDropdown__groupLabel'
		)
	).map((label) => label.textContent);

beforeEach(() => {
	const host = document.createElement('div');
	host.id = 'overlay';
	document.body.appendChild(host);
	vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(
		() => [{ width: 100, height: 40 }] as unknown as DOMRectList
	);
	modal.props = null;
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
	document.getElementById('overlay')?.remove();
});

describe('SessionMenu — Variant A (Frank, 2 Dec 2026)', () => {
	it('shows the three section labels in order and no foldable group', () => {
		const flyout = renderMenu();
		expect(visibleSectionLabels(flyout)).toEqual([
			'sessionMenu.section.withPerson',
			'sessionMenu.section.colleagues',
			'sessionMenu.section.thisChat'
		]);
		expect(flyout.querySelector('[aria-expanded]')).toBeNull();
		expect(
			flyout.querySelector('.chatMenuDropdown__groupToggle')
		).toBeNull();
		expect(flyout.textContent).not.toContain('sessionMenu.group.');
	});

	it('puts each row into its section', () => {
		renderMenu({ supervisionAvailable: true });
		const section = (name: string) =>
			screen.getByRole('group', { name: `sessionMenu.section.${name}` });
		expect(section('withPerson').textContent).toContain(
			'chatFlyout.askerProfil'
		);
		expect(section('colleagues').textContent).toContain(
			'supervision.panel.title'
		);
		expect(section('colleagues').textContent).toContain(
			'furtherCounselling.menu.recommend'
		);
		expect(section('thisChat').textContent).toContain(
			'profile.notifications.config.title'
		);
		expect(section('thisChat').textContent).toContain('chatFlyout.archive');
	});

	it('leaves out a section label whose section has no row', () => {
		const flyout = renderMenu({ isAskerInfoAvailable: false });
		expect(visibleSectionLabels(flyout)).toEqual([
			'sessionMenu.section.colleagues',
			'sessionMenu.section.thisChat'
		]);
	});

	it('hides "Rat einholen" while the advice request is switched off', () => {
		const flyout = renderMenu();
		expect(
			flyout.querySelector('[data-cy="session-menu-request-advice"]')
		).toBeNull();
		expect(flyout.textContent).not.toContain('sessionMenu.requestAdvice');
	});

	it('hides Supervision while it is unavailable, shows it when available', () => {
		const flyout = renderMenu({ supervisionAvailable: false });
		expect(
			flyout.querySelector('[data-cy="session-menu-supervision-panel"]')
		).toBeNull();
		cleanup();
		const again = renderMenu({ supervisionAvailable: true });
		const row = again.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-supervision-panel"]'
		);
		expect(row).not.toBeNull();
		expect(row!.disabled).toBe(false);
	});

	it('shows Archivieren as one line, without a description', () => {
		const flyout = renderMenu();
		const archive = Array.from(
			flyout.querySelectorAll<HTMLElement>('.chatMenuDropdown__item')
		).find((row) => row.textContent === 'chatFlyout.archive');
		expect(archive).toBeDefined();
		expect(
			archive!.querySelector('.chatMenuDropdown__itemDescription')
		).toBeNull();
	});

	it('shows Datenschutz and Impressum as footer links that open the legal modal', () => {
		const flyout = renderMenu();
		const footer = screen.getByRole('group', {
			name: 'sessionMenu.legalFooter'
		});
		// The footer is the card's last part, after every section.
		expect(flyout.lastElementChild).toBe(footer);
		const links = Array.from(footer.querySelectorAll('button')).map(
			(link) => link.textContent
		);
		expect(links).toEqual([
			'chatFlyout.dataProtection',
			'legal.imprint.label'
		]);
		expect(footer.querySelector('svg')).toBeNull();
		// No legal row is left in the item list.
		expect(
			Array.from(flyout.querySelectorAll('.chatMenuDropdown__item')).some(
				(row) => /legal\./.test(row.textContent ?? '')
			)
		).toBe(false);
		fireEvent.click(
			screen.getByRole('button', { name: 'legal.imprint.label' })
		);
		expect(modal.props).toMatchObject({
			title: 'legal.imprint.label',
			url: '/impressum'
		});
	});
});
