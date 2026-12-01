import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ProfileValueRow } from './ProfileValueRow';
import './profile.styles';

/**
 * ORISO-Frontend#2558 B3 ("Karten v2"): one value in a profile card, with a
 * text button "Ändern" next to it instead of a pencil in the card corner.
 * Used by Kontaktdaten (Kontakt-Link), Private Daten, Anzeigename and the
 * advice seeker's names per conversation.
 */
const InCard = (Story: React.ComponentType) => (
	<div className="profile__cards" style={{ maxWidth: 640 }}>
		<section className="profile__item profile__card">
			<div className="profile__card__body">
				<Story />
			</div>
		</section>
	</div>
);

const meta = {
	title: 'Profile/ProfileValueRow',
	component: ProfileValueRow,
	decorators: [InCard],
	args: {
		label: 'Anzeigename',
		value: 'Blinky Stinky',
		onEdit: fn()
	}
} satisfies Meta<typeof ProfileValueRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const phone390 = { viewport: { value: 'phone390' } };
const dark = { scheme: 'dark' };

export const WithValue: Story = {
	play: async ({ args, canvasElement }) => {
		const button = within(canvasElement).getByRole('button', {
			name: 'Anzeigename ändern'
		});
		await expect(button).toHaveTextContent('Ändern');
		await userEvent.click(button);
		await expect(args.onEdit).toHaveBeenCalledTimes(1);
	}
};

export const Empty: Story = {
	name: 'Empty: "Festlegen"',
	args: {
		label: 'Öffentlicher Kontakt-Link',
		value: '',
		emptyText: 'Noch kein eigener Name aktiv'
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText('Noch kein eigener Name aktiv')
		).toBeTruthy();
		await expect(canvas.getByRole('button')).toHaveTextContent('Festlegen');
	}
};

export const ReadOnly: Story = {
	name: 'Read-only (no button)',
	args: {
		label: 'Benutzername',
		value: 'blinky_fish_sep21',
		onEdit: undefined
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole('button')).toBeNull();
	}
};

export const WithDetail: Story = {
	name: 'Advice seeker: topic and agency',
	args: {
		label: 'Schulden',
		labelDetail: 'Caritas Schuldnerberatung Köln',
		value: '',
		emptyText: 'Ihr Benutzername wird angezeigt',
		actionAriaLabel: 'Namen für Schulden ändern'
	}
};

export const LongValuePhone390: Story = {
	name: 'Phone 390 px, long e-mail',
	args: {
		label: 'E-Mail-Adresse',
		value: 'blinky.fish.with.a.very.long.address@caritas-beratung.example.org'
	},
	globals: phone390
};

export const Phone390Dark: Story = {
	name: 'Phone 390 px, dark',
	args: { label: 'E-Mail-Adresse', value: 'blinky.fish@trail.ist' },
	globals: { ...phone390, ...dark }
};

export const DesktopDark: Story = {
	name: 'Desktop, dark',
	globals: dark
};
