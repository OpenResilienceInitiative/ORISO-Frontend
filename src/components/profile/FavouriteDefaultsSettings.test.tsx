// @vitest-environment oriso-jsdom
import * as React from 'react';
import { createContext } from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { NotificationsContext, UserDataContext } from '../../globalState';
import { FavouriteDefaultsSettings } from './FavouriteDefaultsSettings';

vi.mock('../../globalState', () => ({
	UserDataContext: createContext(null),
	NotificationsContext: createContext(null),
	NOTIFICATION_TYPE_ERROR: 'error'
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

const reload = vi.fn().mockResolvedValue(undefined);
const notify = vi.fn();
const mount = (save, uiPreferences = null) =>
	render(
		<UserDataContext.Provider
			value={
				{ userData: { uiPreferences }, reloadUserData: reload } as never
			}
		>
			<NotificationsContext.Provider
				value={{ addNotification: notify } as never}
			>
				<FavouriteDefaultsSettings save={save} />
			</NotificationsContext.Provider>
		</UserDataContext.Provider>
	);

const choose = (label: string, option: string) => {
	fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
	fireEvent.click(
		within(screen.getByRole('listbox')).getByRole('option', {
			name: option
		})
	);
};

describe('Meine Standards (#2558 E1)', () => {
	it('saves a chosen calendar view on the account and reloads user data', async () => {
		const save = vi.fn().mockResolvedValue(undefined);
		mount(save);
		choose('profile.favourites.calendarView', 'calendar.views.month');
		await waitFor(() =>
			expect(save).toHaveBeenCalledWith('calendarView', 'month')
		);
		await waitFor(() => expect(reload).toHaveBeenCalled());
	});

	it('clears a favourite with the "none" entry', async () => {
		const save = vi.fn().mockResolvedValue(undefined);
		mount(save, { circleFormat: 'VIDEO' });
		choose(
			'profile.favourites.circleFormat',
			'profile.favourites.circleFormatLast'
		);
		await waitFor(() =>
			expect(save).toHaveBeenCalledWith('circleFormat', null)
		);
	});

	it('shows the system message and the old value when saving fails', async () => {
		const save = vi.fn().mockRejectedValue(new Error('503'));
		mount(save, { listFilter: 'unread' });
		choose(
			'profile.favourites.listFilter',
			'sessionList.toolbar.chips.liveChat'
		);
		await waitFor(() =>
			expect(notify).toHaveBeenCalledWith(
				expect.objectContaining({ notificationType: 'error' })
			)
		);
		await waitFor(() =>
			expect(
				screen.getByRole('combobox', {
					name: 'profile.favourites.listFilter'
				}).textContent
			).toContain('sessionList.toolbar.chips.unread')
		);
	});

	it('keeps the stored value and shows no error when only the re-read fails', async () => {
		const save = vi.fn().mockResolvedValue(undefined);
		reload.mockRejectedValueOnce(new Error('GET failed'));
		mount(save, { listFilter: 'unread' });
		choose(
			'profile.favourites.listFilter',
			'sessionList.toolbar.chips.liveChat'
		);
		await waitFor(() => expect(reload).toHaveBeenCalled());
		await waitFor(() =>
			expect(
				screen.getByRole('combobox', {
					name: 'profile.favourites.listFilter'
				}).textContent
			).toContain('sessionList.toolbar.chips.liveChat')
		);
		expect(notify).not.toHaveBeenCalled();
	});

	it('keeps a field locked until its own save settles', async () => {
		let finishCalendar: () => void = () => undefined;
		const save = vi.fn((key: string) =>
			key === 'calendarView'
				? new Promise<void>((resolve) => {
						finishCalendar = resolve;
					})
				: Promise.resolve()
		);
		mount(save);
		choose('profile.favourites.calendarView', 'calendar.views.month');
		choose(
			'profile.favourites.circleFormat',
			'groupChat.create.modality.options.video'
		);
		await waitFor(() =>
			expect(save).toHaveBeenCalledWith('circleFormat', 'VIDEO')
		);
		const calendar = () =>
			screen.getByRole('combobox', {
				name: 'profile.favourites.calendarView'
			});
		await waitFor(() =>
			expect(calendar().getAttribute('aria-disabled')).toBe('true')
		);
		finishCalendar();
		await waitFor(() =>
			expect(calendar().getAttribute('aria-disabled')).toBeNull()
		);
	});

	it('goes back to the last confirmed choice when a later save fails', async () => {
		const save = vi
			.fn()
			.mockResolvedValueOnce(undefined)
			.mockRejectedValueOnce(new Error('503'));
		reload.mockRejectedValueOnce(new Error('GET failed'));
		mount(save, { listFilter: 'unread' });
		const filter = () =>
			screen.getByRole('combobox', {
				name: 'profile.favourites.listFilter'
			});
		choose(
			'profile.favourites.listFilter',
			'sessionList.toolbar.chips.liveChat'
		);
		await waitFor(() => expect(reload).toHaveBeenCalled());
		await waitFor(() =>
			expect(filter().getAttribute('aria-disabled')).toBeNull()
		);
		choose(
			'profile.favourites.listFilter',
			'profile.favourites.listFilterAll'
		);
		await waitFor(() => expect(notify).toHaveBeenCalled());
		await waitFor(() =>
			expect(filter().textContent).toContain(
				'sessionList.toolbar.chips.liveChat'
			)
		);
	});
});
