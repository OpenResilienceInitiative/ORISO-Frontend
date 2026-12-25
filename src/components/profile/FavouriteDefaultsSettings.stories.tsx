import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { NotificationsContext, UserDataContext } from '../../globalState';
import { FavouriteDefaultsSettings } from './FavouriteDefaultsSettings';
import type { UiPreferences } from '../../utils/uiPreferences';
import './profile.styles';

/**
 * ORISO-Frontend#2558 E1: "Meine Standards". Per area one favourite: the
 * calendar view, the format of a new Gesprächskreis and the filter
 * "Meine Gespräche" opens with. Stored on the account (UserService), so it
 * follows the counsellor to every browser.
 */
const withAccount =
	(initial: UiPreferences | null, addNotification = fn()) =>
	(Story: React.ComponentType) => {
		const Frame = () => {
			const [uiPreferences, setPrefs] = useState(initial);
			const value = {
				userData: {
					userId: 'storybook-consultant',
					grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
					uiPreferences
				},
				reloadUserData: async () => setPrefs((p) => ({ ...p }))
			};
			return (
				<UserDataContext.Provider value={value as never}>
					<NotificationsContext.Provider
						value={{ addNotification } as never}
					>
						<div
							className="profile__cards"
							style={{ maxWidth: 640 }}
						>
							<section className="profile__item profile__card">
								<div className="profile__card__body">
									<Story />
								</div>
							</section>
						</div>
					</NotificationsContext.Provider>
				</UserDataContext.Provider>
			);
		};
		return <Frame />;
	};

const meta = {
	title: 'Profile/FavouriteDefaultsSettings',
	component: FavouriteDefaultsSettings,
	args: { save: fn().mockResolvedValue(undefined) }
} satisfies Meta<typeof FavouriteDefaultsSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

const phone390 = { viewport: { value: 'phone390' } };
const dark = { scheme: 'dark' };

export const NothingSet: Story = {
	name: 'Nothing set yet',
	decorators: [withAccount(null)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText('Wie bisher (Liste)')).toBeTruthy();
		await expect(canvas.getByText('Wie zuletzt verwendet')).toBeTruthy();
		await expect(canvas.getByText('Allen Gesprächen')).toBeTruthy();
	}
};

export const FavouritesSet: Story = {
	name: 'Favourites set',
	decorators: [
		withAccount({
			calendarView: 'week',
			circleFormat: 'VIDEO',
			listFilter: 'unread'
		})
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText('Woche')).toBeTruthy();
		await expect(canvas.getByText('Video')).toBeTruthy();
		await expect(canvas.getByText('Ungelesen')).toBeTruthy();
	}
};

export const Phone390: Story = {
	name: 'Phone 390 px',
	decorators: [
		withAccount({
			calendarView: 'month',
			circleFormat: 'TEXT',
			listFilter: null
		})
	],
	globals: phone390
};

export const Phone390Dark: Story = {
	name: 'Phone 390 px, dark',
	decorators: [
		withAccount({
			calendarView: 'month',
			circleFormat: 'TEXT',
			listFilter: null
		})
	],
	globals: { ...phone390, ...dark }
};

export const DesktopDark: Story = {
	name: 'Desktop, dark',
	decorators: [
		withAccount({
			calendarView: 'week',
			circleFormat: 'VIDEO',
			listFilter: 'unread'
		})
	],
	globals: dark
};
