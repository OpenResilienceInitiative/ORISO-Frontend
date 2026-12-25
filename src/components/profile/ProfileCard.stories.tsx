import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { ReactComponent as ProfileIcon } from '../../resources/img/icons/profil_outline.svg';
import { ProfileCard } from './ProfileCard';
import './profile.styles';

const body = (title: string) => (
	<>
		<h3 className="headline headline--5">{title}</h3>
		<p className="text text__standard--primary">
			Inhalt der Einstellungskarte.
		</p>
	</>
);

const meta = {
	title: 'Components/Profile/ProfileCard',
	component: ProfileCard,
	tags: ['autodocs'],
	args: { icon: ProfileIcon, children: body('Anzeigename') },
	decorators: [
		(Story) => (
			<div className="profile" style={{ maxWidth: 900, padding: 16 }}>
				<div className="profile__cards">
					<Story />
				</div>
			</div>
		)
	]
} satisfies Meta<typeof ProfileCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithIcon: Story = {
	play: async ({ canvas }) => {
		const card = canvas.getByTestId('profile-card');
		await expect(card.querySelector('.profile__card__icon')).toBeVisible();
	}
};

/** `boxed={false}` without an icon: the content brings its own surface. */
export const Bare: Story = {
	args: { icon: undefined, boxed: false },
	play: async ({ canvas }) => {
		await expect(canvas.queryByTestId('profile-card')).toBeNull();
		await expect(canvas.getByRole('heading', { level: 3 })).toBeVisible();
	}
};

export const FullWidth: Story = {
	args: { fullWidth: true },
	play: async ({ canvas }) => {
		await expect(canvas.getByTestId('profile-card')).toHaveClass(
			'profile__card--fullWidth'
		);
	}
};

/** A short card keeps its own height beside a long one. */
export const NaturalHeight: Story = {
	globals: { viewport: { value: 'desktop1440' } },
	render: (args) => (
		<>
			<ProfileCard {...args} />
			<ProfileCard {...args}>
				{body('Passwort')}
				{body('Zwei-Faktor-Authentifizierung')}
				{body('Sprache')}
			</ProfileCard>
		</>
	),
	play: async ({ canvas }) => {
		const [short, long] = canvas.getAllByTestId('profile-card');
		await expect(short.offsetHeight).toBeLessThan(long.offsetHeight);
	}
};
