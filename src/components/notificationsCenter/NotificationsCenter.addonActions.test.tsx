// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { Context as ResponsiveContext } from 'react-responsive';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiFetchUserDrafts } from '../../api/apiUserDrafts';
import { useAddonRegistry } from '../../addons/addonRegistry';
import { NotificationsContext, UserDataContext } from '../../globalState';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import de from '../../resources/i18n/de/common.json';
import { parseEventActionParams } from './notificationActionTarget';
import { NotificationsCenter } from './NotificationsCenter';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: vi.fn()
}));
vi.mock('../../api/apiUserDrafts', () => ({ apiFetchUserDrafts: vi.fn() }));
vi.mock('../../addons/addonRegistry', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../addons/addonRegistry')>()),
	useAddonRegistry: vi.fn()
}));

const caseView = '/sessions/consultant/sessionView/session/42';
const panel = '?addon=documentation%2Fdocumentation%2Fconsultant.session';
const action = (label: string, answer: string) => ({
	label: { de: label },
	target: {
		appId: 'documentation',
		slot: 'consultant.session',
		params: { reminder: 'r-1', answer }
	}
});
const notification = (actions?: unknown[]): NotificationFeedItem => ({
	id: 'addon-1',
	type: 'info',
	eventType: 'ADDON_NOTIFICATION',
	category: 'system',
	title: 'Termin dokumentieren',
	text: 'Der Termin ist vorbei.',
	createdAt: '2026-12-08T09:00:00Z',
	readAt: null,
	sourceSessionId: '42',
	params: parseEventActionParams({
		addon: 'documentation',
		appId: 'documentation',
		slot: 'consultant.session',
		sessionId: 42,
		title: { de: 'Termin dokumentieren' },
		text: { de: 'Der Termin ist vorbei.' },
		...(actions ? { actions } : {})
	})
});
const withActions = notification([
	action('Ja, dokumentieren', 'yes'),
	action('Nein, hat nicht stattgefunden', 'no')
]);

const Location = () => (
	<output aria-label="Current route">
		{useLocation().pathname + useLocation().search}
	</output>
);
const currentRoute = () => screen.getByLabelText('Current route').textContent;

const renderCenter = async (event: NotificationFeedItem, width = 1440) => {
	const i18n = createInstance();
	await i18n.init({ lng: 'de', resources: { de: { translation: de } } });
	return render(
		<I18nextProvider i18n={i18n}>
			<ResponsiveContext.Provider value={{ width }}>
				<MemoryRouter initialEntries={['/notifications']}>
					<UserDataContext.Provider
						value={
							{
								userData: {
									userId: 'counsellor-1',
									grantedAuthorities: [
										'AUTHORIZATION_CONSULTANT_DEFAULT'
									]
								}
							} as never
						}
					>
						<NotificationsContext.Provider
							value={
								{
									notificationFeed: [event],
									markNotificationAsRead: vi.fn(),
									addNotification: vi.fn(),
									refreshNotificationFeed: vi.fn(),
									markAllNotificationsAsRead: vi.fn(),
									loadOlderNotifications: vi.fn(),
									hasOlderNotifications: false
								} as never
							}
						>
							<NotificationsCenter />
							<Location />
						</NotificationsContext.Provider>
					</UserDataContext.Provider>
				</MemoryRouter>
			</ResponsiveContext.Provider>
		</I18nextProvider>
	);
};

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(apiFetchUserDrafts).mockResolvedValue({
		items: [],
		page: 0,
		perPage: 200
	});
	vi.mocked(useAddonRegistry).mockReturnValue({
		addons: [
			{
				name: 'documentation',
				version: '0.1.0',
				entry: '/service/addons/documentation/ui/entry.js',
				apiBase: '/service/addons/documentation/api',
				apps: [
					{
						id: 'documentation',
						title: { de: 'Dokumentation' },
						slots: ['consultant.session']
					}
				]
			}
		],
		loaded: true,
		available: true
	});
});
afterEach(cleanup);

it('shows the add-on buttons instead of the generic one, the first as primary', async () => {
	await renderCenter(withActions);

	const yes = await screen.findAllByRole('button', {
		name: 'Ja, dokumentieren'
	});
	const no = screen.getAllByRole('button', {
		name: 'Nein, hat nicht stattgefunden'
	});
	expect(yes.length).toBeGreaterThan(0);
	expect(no[0].className).toMatch(/--secondary/);
	expect(yes[0].className).not.toMatch(/--secondary/);
	expect(
		screen.queryByRole('button', { name: 'Dokumentation öffnen' })
	).toBeNull();
	expect(screen.queryByRole('button', { name: 'Chat öffnen' })).toBeNull();
});

it('only navigates to the target slot and hands over the params', async () => {
	await renderCenter(withActions);

	await userEvent.click(
		(await screen.findAllByRole('button', { name: 'Ja, dokumentieren' }))[0]
	);

	await waitFor(() =>
		expect(currentRoute()).toBe(
			`${caseView}${panel}&addonParams=reminder%3Dr-1%26answer%3Dyes`
		)
	);
});

it('names the app on the default button of a notification without buttons', async () => {
	await renderCenter(notification());

	await userEvent.click(
		(
			await screen.findAllByRole('button', {
				name: 'Dokumentation öffnen'
			})
		)[0]
	);

	await waitFor(() => expect(currentRoute()).toBe(`${caseView}${panel}`));
});

it('falls back to "Öffnen" when the app is not in the registry', async () => {
	vi.mocked(useAddonRegistry).mockReturnValue({
		addons: [],
		loaded: true,
		available: true
	});
	await renderCenter(notification());

	expect(
		(await screen.findAllByRole('button', { name: 'Öffnen' })).length
	).toBeGreaterThan(0);
});

it('shows the buttons on the card on a phone instead of opening the app', async () => {
	await renderCenter(withActions, 390);

	await userEvent.click(
		screen.getByRole('button', { name: /Termin dokumentieren/ })
	);
	expect(currentRoute()).toBe('/notifications');

	const onCard = (
		await screen.findAllByRole('button', {
			name: 'Nein, hat nicht stattgefunden'
		})
	).find((button) => button.closest('.notificationsCenter__cardActions'));
	expect(onCard).toBeDefined();
	await userEvent.click(onCard as HTMLElement);
	await waitFor(() =>
		expect(currentRoute()).toBe(
			`${caseView}${panel}&addonParams=reminder%3Dr-1%26answer%3Dno`
		)
	);
});
