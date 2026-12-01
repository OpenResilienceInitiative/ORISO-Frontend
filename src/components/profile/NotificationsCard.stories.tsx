import * as React from 'react';
import { useLayoutEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { UserDataContext } from '../../globalState';
import { NotificationsCard } from './NotificationsCard';
import './profile.styles';

/**
 * ORISO-Frontend#2558 (Frank): one notifications card for counsellors:
 * e-mail, this browser, and the way to the panels in Anfragen and
 * Gespräche. A browser that blocks notifications says how to allow them.
 */
const counsellor = {
	userId: 'storybook-consultant',
	grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
	emailToggles: [{ name: 'NEW_CHAT_MESSAGE_FROM_ADVICE_SEEKER', state: true }]
};

/** Pretends the browser answers `permission` for this site. */
const withPermission =
	(permission: NotificationPermission) => (Story: React.ComponentType) => {
		const Frame = () => {
			const [ready, setReady] = useState(false);
			useLayoutEffect(() => {
				const original = Object.getOwnPropertyDescriptor(
					Notification,
					'permission'
				);
				Object.defineProperty(Notification, 'permission', {
					configurable: true,
					get: () => permission
				});
				setReady(true);
				return () => {
					if (original)
						Object.defineProperty(
							Notification,
							'permission',
							original
						);
				};
			}, []);
			if (!ready) return null;
			return (
				<UserDataContext.Provider
					value={
						{
							userData: counsellor,
							reloadUserData: () => Promise.resolve()
						} as never
					}
				>
					<div className="profile__cards" style={{ maxWidth: 640 }}>
						<section className="profile__item profile__card">
							<div className="profile__card__body">
								<Story />
							</div>
						</section>
					</div>
				</UserDataContext.Provider>
			);
		};
		return <Frame />;
	};

const meta = {
	title: 'Profile/NotificationsCard',
	component: NotificationsCard
} satisfies Meta<typeof NotificationsCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const phone390 = { viewport: { value: 'phone390' } };
const dark = { scheme: 'dark' };

export const Allowed: Story = {
	name: 'Browser allows notifications',
	decorators: [withPermission('granted')],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('heading', { name: 'Per E-Mail' })
		).toBeVisible();
		await expect(
			canvas.getByRole('heading', { name: 'In diesem Browser' })
		).toBeVisible();
		await expect(
			canvas.getByRole('link', { name: /Gespräche einstellen/ })
		).toHaveAttribute(
			'href',
			'/sessions/consultant/sessionView?panel=display'
		);
		await expect(
			canvas.queryByTestId('browser-notifications-denied')
		).toBeNull();
	}
};

export const BlockedByBrowser: Story = {
	name: 'Browser blocks notifications: steps + check again',
	decorators: [withPermission('denied')],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const notice = canvas.getByTestId('browser-notifications-denied');
		await expect(
			within(notice).getByText('In diesem Browser blockiert')
		).toBeVisible();
		await expect(within(notice).getAllByRole('listitem')).toHaveLength(3);
		await userEvent.click(
			within(notice).getByRole('button', { name: /Erneut prüfen/ })
		);
		// Still blocked: the notice stays.
		await expect(
			canvas.getByTestId('browser-notifications-denied')
		).toBeVisible();
	}
};

export const BlockedPhone390: Story = {
	name: 'Blocked, phone 390 px',
	decorators: [withPermission('denied')],
	globals: phone390
};

export const BlockedPhone390Dark: Story = {
	name: 'Blocked, phone 390 px, dark',
	decorators: [withPermission('denied')],
	globals: { ...phone390, ...dark }
};

export const AllowedDesktopDark: Story = {
	name: 'Allowed, desktop, dark',
	decorators: [withPermission('granted')],
	globals: dark
};
