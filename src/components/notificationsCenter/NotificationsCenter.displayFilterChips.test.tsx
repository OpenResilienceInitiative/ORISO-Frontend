// @vitest-environment jsdom
/**
 * #594 — a dedicated family chip opens its kind's raw rows, so its badge has
 * to count those same rows, not the display-filtered "Alle" view.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { Context as ResponsiveContext } from 'react-responsive';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiFetchUserDrafts } from '../../api/apiUserDrafts';
import { NotificationsContext, UserDataContext } from '../../globalState';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import de from '../../resources/i18n/de/common.json';
import { DEFAULT_DISPLAY_FILTER } from '../../utils/displayFilter/model';
import { NotificationsCenter } from './NotificationsCenter';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: vi.fn()
}));
vi.mock('../../api/apiUserDrafts', () => ({ apiFetchUserDrafts: vi.fn() }));
// The profile hides missed calls from "Alle"; the Calls kind itself is shown.
vi.mock('../../hooks/useDisplayFilter', async () => {
	const { DEFAULT_DISPLAY_FILTER: defaults } = await vi.importActual<
		typeof import('../../utils/displayFilter/model')
	>('../../utils/displayFilter/model');
	const effective = { ...defaults, hiddenEventTypes: ['call.missed'] };
	return {
		useDisplayFilter: () => ({
			effective,
			override: null,
			global: effective,
			canWrite: false,
			readOnly: false,
			writeFailed: false,
			setSection: () => false,
			resetSection: () => false,
			setGlobal: () => false
		})
	};
});

const event = (
	id: string,
	eventType: string,
	title: string
): NotificationFeedItem => ({
	id,
	type: 'info',
	eventType,
	category: 'system',
	title,
	text: title,
	createdAt: '2026-11-29T08:00:00Z',
	readAt: null,
	params: {}
});

const feed = [
	event('request-1', 'request.new', 'request'),
	event('missed-1', 'call.missed', 'missed call')
];

const renderCenter = async () => {
	const i18n = createInstance();
	await i18n.init({
		lng: 'de',
		returnEmptyString: true,
		resources: { de: { translation: de } }
	});
	return render(
		<I18nextProvider i18n={i18n}>
			<ResponsiveContext.Provider value={{ width: 1440 }}>
				<MemoryRouter initialEntries={['/notifications']}>
					<UserDataContext.Provider
						value={
							{
								userData: {
									userId: 'counsellor',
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
									notificationFeed: feed,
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
						</NotificationsContext.Provider>
					</UserDataContext.Provider>
				</MemoryRouter>
			</ResponsiveContext.Provider>
		</I18nextProvider>
	);
};

// The list column only — the selected row's title repeats in the detail pane.
const list = () =>
	within(document.querySelector<HTMLElement>('.notificationsCenter__list')!);
const missedCall = () => list().queryAllByText('Verpasster Anruf');
const request = () => list().queryAllByText('Neue Klient:innen-Anfrage');

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(apiFetchUserDrafts).mockResolvedValue({
		items: [],
		page: 0,
		perPage: 200
	});
});
afterEach(cleanup);

it('guards the fixture: the default filter hides no event type', () => {
	expect(DEFAULT_DISPLAY_FILTER.hiddenEventTypes ?? []).toEqual([]);
});

it('counts the unread missed call on the Calls chip and opens that same row', async () => {
	await renderCenter();

	// "Alle": the per-type filter keeps the missed call out of the list…
	expect(request()).not.toHaveLength(0);
	expect(missedCall()).toHaveLength(0);
	// …but the Calls chip already says one unread row waits behind it.
	const calls = screen.getByRole('button', { name: 'Anrufe (1)' });
	expect(calls.getAttribute('aria-pressed')).toBe('false');

	await userEvent.click(calls);

	expect(
		screen
			.getByRole('button', { name: 'Anrufe (1)' })
			.getAttribute('aria-pressed')
	).toBe('true');
	expect(missedCall()).not.toHaveLength(0);
	expect(request()).toHaveLength(0);
});
