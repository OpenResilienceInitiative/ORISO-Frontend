// @vitest-environment oriso-jsdom
/**
 * The appointment card's shortcuts: "Neuen Termin anlegen" after a
 * cancellation opens the room's own create dialog, only for whoever the room
 * lends it to; "Im Kalender öffnen" goes to that day in "Meine Termine".
 */
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	ActiveSessionContext,
	AUTHORITIES,
	UserDataContext
} from '../../globalState';
import { lendAppointmentCreate } from '../sessionsList/timeline/appointmentCreateBridge';
import {
	AppointmentNoticeCard,
	AppointmentNoticeMessage
} from './AppointmentNoticeMessage';
import {
	buildAppointmentNoticePayload,
	parseAppointmentNoticePayload,
	type AppointmentNotice
} from './appointmentNotice';

import * as reminders from '../../api/appointmentReminder';
import { TenantContext } from '../../globalState/provider/TenantProvider';
import type { TenantDataSettingsInterface } from '../../globalState/interfaces/TenantDataInterface';
import type { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options?.modality
				? `${key}|${String(options.modality)}`
				: options?.name
					? `${key}|${String(options.name)}`
					: key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

const SESSION = 4401;
const start = new Date(2026, 10, 18, 10, 0);
const end = new Date(2026, 10, 18, 11, 0);
const cancelled: AppointmentNotice = {
	kind: 'cancelled',
	slot: { start, end }
};
const booked: AppointmentNotice = { kind: 'created', slot: { start, end } };

const Location = () => {
	const { pathname, search } = useLocation();
	return <div data-testid="location">{`${pathname}${search}`}</div>;
};

const renderCard = (
	notice: AppointmentNotice,
	{
		viewer = 'consultant',
		readOnly = false,
		settings,
		tenantLoaded = true,
		conversationType = 'AGENCY_COUNSELLING',
		profile = {}
	}: {
		viewer?: 'consultant' | 'asker';
		readOnly?: boolean;
		settings?: Partial<TenantDataSettingsInterface>;
		tenantLoaded?: boolean;
		conversationType?: string;
		profile?: Partial<UserDataInterface>;
	} = {}
) =>
	render(
		<MemoryRouter initialEntries={['/sessions/consultant/sessionView']}>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: viewer,
							...profile,
							grantedAuthorities: [
								viewer === 'asker'
									? AUTHORITIES.ASKER_DEFAULT
									: AUTHORITIES.CONSULTANT_DEFAULT
							]
						}
					} as never
				}
			>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								item: { id: SESSION, conversationType },
								consultant: { id: 'c1' }
							}
						} as never
					}
				>
					<AppointmentNoticeCard
						notice={notice}
						sessionId={SESSION}
						byName="Bart Simpson"
						timestamp="12:00"
						readOnly={readOnly}
					/>
					<Location />
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>,
		{
			wrapper: ({ children }) => (
				<TenantContext.Provider
					value={
						{
							tenant: tenantLoaded
								? { id: 1, settings }
								: undefined
						} as never
					}
				>
					{children}
				</TenantContext.Provider>
			)
		}
	);

const createButton = () =>
	screen.queryByRole('button', {
		name: 'message.appointmentNotice.action.createNew'
	});
const calendarButton = () =>
	screen.queryByRole('button', {
		name: 'message.appointmentNotice.action.openCalendar'
	});

let giveBack: (() => void) | undefined;
afterEach(() => {
	giveBack?.();
	giveBack = undefined;
	cleanup();
});

describe('AppointmentNoticeCard — "Neuen Termin anlegen"', () => {
	it('opens the room’s create dialog after a cancellation', () => {
		const open = vi.fn();
		giveBack = lendAppointmentCreate(SESSION, { open, hasUpcoming: false });
		renderCard(cancelled);
		act(() => createButton()!.click());
		expect(open).toHaveBeenCalledTimes(1);
	});

	it('appears when the room lends the dialog and goes when it takes it back', () => {
		renderCard(cancelled);
		expect(createButton()).toBeNull();
		act(() => {
			giveBack = lendAppointmentCreate(SESSION, {
				open: vi.fn(),
				hasUpcoming: false
			});
		});
		expect(createButton()).not.toBeNull();
		act(() => giveBack!());
		giveBack = undefined;
		expect(createButton()).toBeNull();
	});

	it('is not offered once a new appointment is booked', () => {
		giveBack = lendAppointmentCreate(SESSION, {
			open: vi.fn(),
			hasUpcoming: true
		});
		renderCard(cancelled);
		expect(createButton()).toBeNull();
	});

	it('is not offered for another conversation’s dialog', () => {
		giveBack = lendAppointmentCreate(SESSION + 1, {
			open: vi.fn(),
			hasUpcoming: false
		});
		renderCard(cancelled);
		expect(createButton()).toBeNull();
	});

	it('is not offered to the advice seeker', () => {
		// The room lends its dialog only to the conversation's counsellor.
		renderCard(cancelled, { viewer: 'asker' });
		expect(createButton()).toBeNull();
		expect(calendarButton()).toBeNull();
	});

	it('is not offered in a read-only preview', () => {
		giveBack = lendAppointmentCreate(SESSION, {
			open: vi.fn(),
			hasUpcoming: false
		});
		renderCard(cancelled, { readOnly: true });
		expect(createButton()).toBeNull();
	});
});

describe('AppointmentNoticeCard — "Im Kalender öffnen"', () => {
	it.each(['consultant', 'asker'] as const)(
		'takes the %s to the appointment’s day',
		(viewer) => {
			renderCard(booked, { viewer });
			act(() => calendarButton()!.click());
			expect(screen.getByTestId('location').textContent).toBe(
				'/booking/events?date=2026-11-18'
			);
		}
	);

	it('is not offered on a cancellation', () => {
		renderCard(cancelled);
		expect(calendarButton()).toBeNull();
	});
});

describe('AppointmentNoticeMessage', () => {
	it('shows a move as old (struck) → new', () => {
		const { container } = render(
			<AppointmentNoticeMessage
				locale="de-DE"
				notice={{
					kind: 'moved',
					slot: {
						start: new Date(2026, 10, 18, 13, 0),
						end: new Date(2026, 10, 18, 14, 0)
					},
					previous: { start, end }
				}}
			/>
		);
		const previous = screen.getByTestId('appointment-notice-previous');
		expect(previous.tagName).toBe('DEL');
		expect(previous.textContent).toContain('10:00–11:00');
		expect(
			screen.getByTestId('appointment-notice-slot').textContent
		).toContain('13:00–14:00');
		expect(
			container.querySelector('[data-cy="appointment-notice-moved"]')
		).not.toBeNull();
	});

	it('strikes through a cancelled slot, also from an old sentence', () => {
		render(
			<AppointmentNoticeMessage
				notice={{
					kind: 'cancelled',
					slotText: 'Mi 18. Nov 10:00–11:00'
				}}
			/>
		);
		const slot = screen.getByTestId('appointment-notice-slot');
		expect(slot.tagName).toBe('DEL');
		expect(slot.textContent).toBe('Mi 18. Nov 10:00–11:00');
	});

	it('names the event and who changed it', () => {
		render(
			<AppointmentNoticeMessage notice={booked} byName="Bart Simpson" />
		);
		expect(
			screen.getAllByText('message.appointmentNotice.title.created')
				.length
		).toBeGreaterThan(0);
		expect(
			screen.getByText('message.appointmentNotice.by|Bart Simpson')
		).toBeTruthy();
		expect(
			screen.getByTestId('appointment-notice-icon-created')
		).toBeTruthy();
	});
});

describe('AppointmentNoticeCard — "Zum Kalender hinzufügen" (#2733)', () => {
	const addButton = () =>
		screen.queryByRole('button', { name: 'groupChat.calendar.add' });

	it.each(['consultant', 'asker'] as const)(
		'offers Google, Outlook and Apple to the %s with a neutral title',
		async (viewer) => {
			renderCard(booked, { viewer });
			await act(async () => addButton()!.click());
			const google = screen
				.getByText('groupChat.calendar.google')
				.closest('a')!;
			const outlook = screen
				.getByText('groupChat.calendar.outlook')
				.closest('a')!;
			expect(google.getAttribute('href')).toContain(
				'calendar.google.com'
			);
			expect(google.getAttribute('target')).toBe('_blank');
			expect(outlook.getAttribute('href')).toContain('outlook.live.com');
			expect(
				screen.getByText('groupChat.calendar.downloadApple')
			).toBeTruthy();
			// The neutral default, never a topic.
			expect(google.getAttribute('href')).toContain(
				'text=groupChat.calendar.defaultTitle'
			);
			expect(
				screen.getByText('groupChat.calendar.privateHint')
			).toBeTruthy();
		}
	);

	it('is not offered on a cancellation or in a read-only preview', () => {
		renderCard(cancelled);
		expect(addButton()).toBeNull();
		cleanup();
		renderCard(booked, { readOnly: true });
		expect(addButton()).toBeNull();
	});

	it('is not offered for an old notice without its times', () => {
		renderCard({ kind: 'created', slotText: 'Mi 18. Nov 10:00–11:00' });
		expect(addButton()).toBeNull();
	});
});

describe('AppointmentNoticeMessage — "Teilen" (#2733)', () => {
	const shareButton = () =>
		screen.queryByRole('button', {
			name: 'message.appointmentNotice.action.share'
		});

	it('opens the phone’s share sheet with the neutral title and time only', async () => {
		const share = vi.fn().mockResolvedValue(undefined);
		render(
			<AppointmentNoticeMessage
				notice={booked}
				canShare
				webShare={share}
			/>
		);
		await act(async () => shareButton()!.click());
		expect(share).toHaveBeenCalledWith({
			title: 'groupChat.calendar.defaultTitle',
			text: 'message.appointmentNotice.share.text'
		});
	});

	it('copies the text when the browser has no share sheet', async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.assign(navigator, { clipboard: { writeText } });
		render(
			<AppointmentNoticeMessage
				notice={booked}
				canShare
				webShare={null}
			/>
		);
		await act(async () => shareButton()!.click());
		expect(writeText).toHaveBeenCalledTimes(1);
		expect(screen.getByRole('status').textContent).toBe(
			'message.appointmentNotice.share.copied'
		);
	});

	it('says so when copying fails', async () => {
		Object.assign(navigator, {
			clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) }
		});
		render(
			<AppointmentNoticeMessage
				notice={booked}
				canShare
				webShare={null}
			/>
		);
		await act(async () => shareButton()!.click());
		expect(screen.getByRole('alert').textContent).toBe(
			'message.appointmentNotice.share.copyError'
		);
	});

	it('is quiet when the person closes the share sheet', async () => {
		const abort = Object.assign(new Error('closed'), {
			name: 'AbortError'
		});
		const writeText = vi.fn();
		Object.assign(navigator, { clipboard: { writeText } });
		render(
			<AppointmentNoticeMessage
				notice={booked}
				canShare
				webShare={vi.fn().mockRejectedValue(abort)}
			/>
		);
		await act(async () => shareButton()!.click());
		expect(writeText).not.toHaveBeenCalled();
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('offers no share on a cancellation or in a read-only preview', () => {
		render(<AppointmentNoticeMessage notice={cancelled} canShare />);
		expect(shareButton()).toBeNull();
		cleanup();
		renderCard(booked, { readOnly: true });
		expect(shareButton()).toBeNull();
	});
});

describe('AppointmentNoticeCard — "Erinnerung" from the ⋮ (#2733)', () => {
	it('does not offer a personal reminder on a group notice', async () => {
		const notice = {
			kind: 'created' as const,
			slot: { start: new Date(Date.now() + 86400000) },
			groupAppointment: true
		};
		renderCard(notice, { viewer: 'asker' });
		const menu = screen.queryByRole('button', {
			name: 'message.menu.open'
		});
		if (menu) await act(async () => menu.click());
		expect(
			screen.queryByRole('menuitem', {
				name: 'message.appointmentReminder.title'
			})
		).toBeNull();
	});
	it('opens a saved reminder after reload using a neutral menu and reads only on selection', async () => {
		const resolve = vi
			.spyOn(reminders, 'resolveReminderKey')
			.mockResolvedValue('7/abc');
		const read = vi
			.spyOn(reminders.appointmentReminderApi, 'get')
			.mockResolvedValue({
				appointmentKey: '7/abc',
				start: '2030-01-01',
				leadMinutes: 15,
				channels: ['email']
			});
		try {
			renderCard(
				{
					kind: 'created',
					slot: { start: new Date(Date.now() + 86400000) }
				},
				{ viewer: 'asker' }
			);
			await act(async () =>
				screen
					.getByRole('button', { name: 'message.menu.open' })
					.click()
			);
			expect(resolve).not.toHaveBeenCalled();
			expect(read).not.toHaveBeenCalled();
			await act(async () =>
				screen
					.getByRole('menuitem', {
						name: 'message.appointmentReminder.title'
					})
					.click()
			);
			expect(
				screen.getByTestId('appointment-reminder-remove')
			).toBeTruthy();
			expect(read).toHaveBeenCalledTimes(1);
		} finally {
			resolve.mockRestore();
			read.mockRestore();
		}
	});

	it('keeps the ⋮ off on a cancellation and in a preview', () => {
		renderCard(cancelled);
		expect(
			screen.queryByRole('button', { name: 'message.menu.open' })
		).toBeNull();
		cleanup();
		renderCard(booked, { readOnly: true });
		expect(
			screen.queryByRole('button', { name: 'message.menu.open' })
		).toBeNull();
	});
});

describe('AppointmentNoticeCard — a group appointment’s notice (UserService#1845)', () => {
	const menu = () =>
		screen.queryByRole('button', { name: 'message.menu.open' });

	it('keeps individual reminder and rebooking actions off group notices', () => {
		giveBack = lendAppointmentCreate(SESSION, {
			open: vi.fn(),
			hasUpcoming: false
		});
		for (const kind of ['created', 'moved', 'cancelled'] as const) {
			renderCard({ kind, slot: { start, end }, groupAppointment: true });
			expect(menu()).toBeNull();
			expect(createButton()).toBeNull();
			cleanup();
		}
	});

	it('offers no personal reminder, where a 1:1 notice does', () => {
		// Only an upcoming appointment takes a reminder (#2733).
		const upcoming: AppointmentNotice = {
			kind: 'created',
			slot: { start: new Date(Date.now() + 86400000) }
		};
		renderCard(
			{ ...upcoming, groupAppointment: true },
			{ viewer: 'asker' }
		);
		expect(menu()).toBeNull();
		cleanup();
		renderCard(upcoming, { viewer: 'asker' });
		expect(menu()).not.toBeNull();
	});

	it('offers no 1:1 to book again after its cancellation, where a 1:1 notice does', () => {
		giveBack = lendAppointmentCreate(SESSION, {
			open: vi.fn(),
			hasUpcoming: false
		});
		renderCard({ ...cancelled, groupAppointment: true });
		expect(createButton()).toBeNull();
		cleanup();
		renderCard(cancelled);
		expect(createButton()).not.toBeNull();
	});
});

it('renders the new modality without a fictitious old time for a kind-only group update', () => {
	const payload = buildAppointmentNoticePayload({
		kind: 'moved',
		newModality: 'chat',
		groupAppointment: true,
		start,
		end,
		description: 'Group changed'
	});
	const notice = parseAppointmentNoticePayload(JSON.parse(payload));
	expect(notice).toBeTruthy();
	renderCard(notice!);
	expect(
		screen.getByText(
			'message.appointmentNotice.groupUpdated|calendar.kinds.chat'
		)
	).toBeTruthy();
	expect(screen.queryByTestId('appointment-notice-previous')).toBeNull();
	expect(
		screen.queryByText('message.appointmentNotice.title.moved')
	).toBeNull();
});

const optedIn = {
	email: 'person@example.org',
	emailNotifications: {
		emailNotificationsEnabled: true,
		settings: { appointmentNotificationEnabled: true }
	}
};
const mailOn = { featureSystemNotificationEmailsEnabled: true };
const mailOff = { featureSystemNotificationEmailsEnabled: false };
const agencyOff = {
	...mailOn,
	featureAskerEmailAgencyCounsellingEnabled: false
};
it.each([
	['consultant with tenant mail off', { settings: mailOff }, false],
	[
		'asker with tenant mail off',
		{ viewer: 'asker', settings: mailOff },
		false
	],
	['unresolved tenant', { tenantLoaded: false }, false],
	['loaded legacy tenant', { settings: {} }, true],
	['consultant independent of asker policy', { settings: agencyOff }, true],
	[
		'agency session disabled for asker',
		{ viewer: 'asker', settings: agencyOff },
		false
	],
	['agency session enabled for asker', { viewer: 'asker' }, true],
	[
		'self-help session enabled for asker',
		{ viewer: 'asker', conversationType: 'SELF_HELP', settings: agencyOff },
		true
	],
	[
		'global asker veto',
		{
			viewer: 'asker',
			conversationType: 'SELF_HELP',
			settings: { ...mailOn, featureAskerEmailEnabled: false }
		},
		false
	],
	['live chat', { viewer: 'asker', conversationType: 'LIVE_CHAT' }, false],
	['no address', { profile: { ...optedIn, email: '  ' } }, false],
	[
		'account email disabled',
		{
			profile: {
				...optedIn,
				emailNotifications: {
					...optedIn.emailNotifications,
					emailNotificationsEnabled: false
				}
			}
		},
		false
	],
	[
		'appointment opt-in missing',
		{
			profile: {
				...optedIn,
				emailNotifications: { emailNotificationsEnabled: true }
			}
		},
		false
	]
] as const)(
	'shows the permitted reminder channels: %s',
	async (_label, options, expected) => {
		renderCard(
			{
				kind: 'created',
				slot: { start: new Date(Date.now() + 86400000) }
			},
			{ settings: mailOn, profile: optedIn, ...options }
		);
		await act(async () =>
			screen.getByRole('button', { name: 'message.menu.open' }).click()
		);
		await act(async () => screen.getByRole('menuitem').click());
		expect(
			Boolean(
				screen.queryByRole('checkbox', {
					name: 'message.appointmentReminder.email'
				})
			)
		).toBe(expected);
		expect(
			screen.getByRole('checkbox', {
				name: 'message.appointmentReminder.push'
			})
		).toBeTruthy();
	}
);
