// @vitest-environment oriso-jsdom
/**
 * #2976: "Einwilligungen" is a row of the conversation's ⋮ menu where the AI
 * image check is on for the room's chat type. It shows the consent of this
 * room and lets the person revoke or give it.
 */
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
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
import { SessionMenu } from './SessionMenu';
import {
	apiGetMediaAiConsent,
	apiRevokeMediaAiConsent
} from '../../api/apiMediaAiConsent';
import { forgetMediaAiConsents } from '../aiImageConsent/mediaAiConsentStore';

const roomSettings = vi.hoisted(() => ({
	current: {} as Record<string, boolean>
}));
vi.mock('../../api/apiMediaAiConsent', () => ({
	apiGetMediaAiConsent: vi.fn(),
	apiGiveMediaAiConsent: vi.fn(),
	apiRevokeMediaAiConsent: vi.fn()
}));
// Browser-only animation renderers have no canvas in jsdom.
vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));
vi.mock('../../hooks/useSessionTenantSettings', () => ({
	useSessionTenantSettings: () => ({
		settings: roomSettings.current,
		isLoading: false
	})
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
const tenant = vi.hoisted(() => ({ current: null as unknown }));
vi.mock(
	'../../globalState/provider/TenantProvider',
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		useTenant: () => tenant.current
	})
);

const activeSession = {
	isSession: true,
	isGroup: false,
	isEnquiry: false,
	rid: '!practice-2:practice.invalid',
	consultant: { id: 'counsellor' },
	item: {
		id: -2,
		consultingType: 0,
		matrixRoomId: '!practice-2:practice.invalid',
		active: true,
		subscribed: true
	}
};

const counsellor = {
	userId: 'counsellor',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT]
};

const dispatch = vi.fn();

const Menu = ({
	callsInMenu = false,
	userData = counsellor,
	status = 2,
	onCreateAppointment,
	isSupervisor,
	sideRoomIds
}: {
	isSupervisor?: boolean;
	sideRoomIds?: { supervision?: string; team?: string };
	callsInMenu?: boolean;
	userData?: object;
	status?: number;
	onCreateAppointment?: () => void;
}) => (
	<MemoryRouter>
		<SessionTypeContext.Provider
			value={
				{
					type: SESSION_LIST_TYPES.MY_SESSION,
					path: '/sessions/consultant/sessionView'
				} as any
			}
		>
			<UserDataContext.Provider value={{ userData } as any}>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								...activeSession,
								item: { ...activeSession.item, status }
							},
							reloadActiveSession: vi.fn()
						} as any
					}
				>
					<ConsultingTypesContext.Provider
						value={
							{
								consultingTypes: [
									{ id: 0, isVideoCallAllowed: true }
								]
							} as any
						}
					>
						<SessionsDataContext.Provider
							value={{ dispatch } as any}
						>
							<ModalProvider>
								<SessionMenu
									hasUserInitiatedStopOrLeaveRequest={{
										current: false
									}}
									isAskerInfoAvailable
									callsInMenu={callsInMenu}
									onCreateAppointment={onCreateAppointment}
									isSupervisor={isSupervisor}
									sideRoomIds={sideRoomIds}
								/>
							</ModalProvider>
						</SessionsDataContext.Provider>
					</ConsultingTypesContext.Provider>
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		</SessionTypeContext.Provider>
	</MemoryRouter>
);

beforeEach(() => {
	const host = document.createElement('div');
	host.id = 'overlay';
	document.body.appendChild(host);
	vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(
		() => [{ width: 100, height: 40 }] as unknown as DOMRectList
	);
	dispatch.mockClear();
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
	tenant.current = null;
	roomSettings.current = {};
	forgetMediaAiConsents();
});

const ROOM = '!practice-2:practice.invalid';
const consentsRow = () =>
	document.querySelector<HTMLElement>('[data-cy="session-menu-consents"]');

describe('SessionMenu "Einwilligungen" (#2976)', () => {
	it('is absent while the AI image check is off', () => {
		render(<Menu />);
		expect(consentsRow()).toBeNull();
	});

	it('is absent when the check is on only for another chat type', () => {
		roomSettings.current = {
			featureMediaAiScanEnabled: false,
			featureMediaAiScanGroupChatsEnabled: true
		};
		render(<Menu />);
		expect(consentsRow()).toBeNull();
	});

	it('shows the consent of this room and revokes it', async () => {
		roomSettings.current = {
			featureMediaAiScanEnabled: false,
			featureMediaAiScanOneOnOneChatsEnabled: true
		};
		vi.mocked(apiGetMediaAiConsent).mockResolvedValue({
			roomId: ROOM,
			consented: true,
			consentedAt: '2026-12-20T10:00:00Z',
			revokedAt: null
		});
		vi.mocked(apiRevokeMediaAiConsent).mockResolvedValue({
			roomId: ROOM,
			consented: false,
			consentedAt: null,
			revokedAt: '2026-12-22T10:00:00Z'
		});
		render(<Menu />);

		expect(screen.getByText('aiImageConsent.menu')).toBeTruthy();
		fireEvent.click(consentsRow()!);

		const toggle = await screen.findByRole<HTMLInputElement>('switch', {
			name: 'aiImageConsent.consents.aiImageCheck'
		});
		await waitFor(() => expect(toggle.checked).toBe(true));
		expect(apiGetMediaAiConsent).toHaveBeenCalledWith(ROOM);

		fireEvent.click(toggle);

		await waitFor(() =>
			expect(apiRevokeMediaAiConsent).toHaveBeenCalledWith(ROOM)
		);
		await waitFor(() => expect(toggle.checked).toBe(false));
	});

	it('reads the client room of a supervisor under the client chat’s switch', () => {
		roomSettings.current = {
			featureMediaAiScanEnabled: false,
			featureMediaAiScanSupervisionChatsEnabled: true
		};
		const view = render(<Menu isSupervisor />);
		expect(consentsRow()).toBeNull();

		view.unmount();
		roomSettings.current = {
			featureMediaAiScanEnabled: false,
			featureMediaAiScanOneOnOneChatsEnabled: true
		};
		render(<Menu isSupervisor />);
		expect(consentsRow()).not.toBeNull();
	});

	it('also revokes the consent given in the side rooms', async () => {
		roomSettings.current = {
			featureMediaAiScanEnabled: false,
			featureMediaAiScanSupervisionChatsEnabled: true,
			featureMediaAiScanTeamDiscussionsEnabled: true
		};
		const given = (roomId: string, consented: boolean) => ({
			roomId,
			consented,
			consentedAt: '2026-12-20T10:00:00Z',
			revokedAt: null
		});
		vi.mocked(apiGetMediaAiConsent).mockImplementation(async (roomId) =>
			given(roomId, true)
		);
		vi.mocked(apiRevokeMediaAiConsent).mockImplementation(async (roomId) =>
			given(roomId, false)
		);
		render(
			<Menu sideRoomIds={{ supervision: '!super:x', team: '!team:x' }} />
		);
		fireEvent.click(consentsRow()!);

		// The client room's own switch is off: only the side rooms are listed.
		expect(await screen.findAllByRole('switch')).toHaveLength(2);
		const supervision = screen.getByRole<HTMLInputElement>('switch', {
			name: /chatStage.menu.supervisionChat/
		});
		await waitFor(() => expect(supervision.checked).toBe(true));
		fireEvent.click(supervision);

		await waitFor(() => expect(supervision.checked).toBe(false));
		expect(apiRevokeMediaAiConsent).toHaveBeenCalledWith('!super:x');
		expect(
			screen.getByRole<HTMLInputElement>('switch', {
				name: /chatStage.menu.teamChat/
			}).checked
		).toBe(true);
	});
});
