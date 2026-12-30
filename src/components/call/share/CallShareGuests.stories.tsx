import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { CallShare } from './CallShare';
import { CallShareStage } from './callShareStage';
import type { CallGuest } from './callGuests';

/**
 * #1052: the guests of a running call inside the share surface, each with
 * "Entfernen" (UserService#1487, `guests/remove`). Removing takes the
 * guest's access to this call back: they leave at once and the link does
 * not let them in again.
 *
 * The list is who sits in the call's room without being part of its
 * conversation. It is absent while the call has no guests, so the surface
 * looks as before then (see "Share call by link").
 */

const LINK = 'https://dev.oriso.example/call/join?l=k7Qp2xK9mT';

const GUESTS: CallGuest[] = [
	{ matrixUserId: '@otter:oriso.example', name: 'Blauer Otter' },
	{ matrixUserId: '@fuchs:oriso.example', name: 'Stiller Fuchs' },
	// The room only knows the login: no name to show (ADR-002).
	{ matrixUserId: '@k7qp2:oriso.example', name: null }
];

const desktop1280Globals = { viewport: { value: 'desktop1280' } };
const phone320Globals = { viewport: { value: 'phone320' } };

const meta = {
	title: 'Components/Call/Share call by link/Guests',
	component: CallShare,
	parameters: { layout: 'fullscreen' },
	args: {
		link: LINK,
		layout: 'desktop',
		defaultOpen: true,
		onSettingsChange: fn(),
		onCopy: fn(),
		webShare: null,
		guests: GUESTS,
		onRemoveGuest: fn(async () => undefined)
	},
	render: (args) => (
		<CallShareStage
			layout={args.layout}
			shareButton={<CallShare {...args} />}
		/>
	)
} satisfies Meta<typeof CallShare>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Popover and sheet are portalled to `<body>`, outside the canvas. */
const guestSection = async (canvasElement: HTMLElement) => {
	const section = await within(canvasElement.ownerDocument.body).findByTestId(
		'call-share-guests'
	);
	await waitFor(() => expect(section).toBeVisible());
	return within(section);
};

export const GuestsInCall: Story = {
	name: 'Popover – guests in the call',
	globals: desktop1280Globals,
	play: async ({ canvasElement }) => {
		const guests = await guestSection(canvasElement);
		await expect(guests.getByText('Gäste im Anruf')).toBeVisible();
		await expect(guests.getByText('Blauer Otter')).toBeVisible();
		// Without a name the row says "Gast"; the button still names its row.
		await expect(
			guests.getByRole('button', {
				name: 'Gast aus dem Anruf entfernen'
			})
		).toBeVisible();
		await expect(guests.getAllByRole('listitem')).toHaveLength(3);
	}
};

export const AsksBeforeRemoving: Story = {
	name: 'Popover – asks before removing',
	globals: desktop1280Globals,
	play: async ({ args, canvasElement }) => {
		const guests = await guestSection(canvasElement);
		await userEvent.click(
			guests.getByRole('button', {
				name: 'Blauer Otter aus dem Anruf entfernen'
			})
		);
		const question = guests.getByRole('group', {
			name: 'Blauer Otter aus dem Anruf entfernen?'
		});
		await expect(question).toBeVisible();
		// The answer is next: keyboard users land on it.
		await expect(
			within(question).getByRole('button', { name: 'Entfernen' })
		).toHaveFocus();
		await expect(args.onRemoveGuest).not.toHaveBeenCalled();
	}
};

export const Removed: Story = {
	name: 'Popover – guest removed',
	globals: desktop1280Globals,
	play: async ({ args, canvasElement }) => {
		const guests = await guestSection(canvasElement);
		await userEvent.click(
			guests.getByRole('button', {
				name: 'Stiller Fuchs aus dem Anruf entfernen'
			})
		);
		await userEvent.click(
			guests.getByRole('button', { name: 'Entfernen' })
		);
		await expect(args.onRemoveGuest).toHaveBeenCalledWith(GUESTS[1]);
		await expect(await guests.findByRole('status')).toHaveTextContent(
			'Stiller Fuchs wurde aus dem Anruf entfernt.'
		);
	}
};

export const RemoveFailed: Story = {
	name: 'Popover – removing failed',
	globals: desktop1280Globals,
	args: {
		onRemoveGuest: fn(async () => {
			throw new Error('NO_MATCH');
		})
	},
	play: async ({ canvasElement }) => {
		const guests = await guestSection(canvasElement);
		await userEvent.click(
			guests.getByRole('button', {
				name: 'Blauer Otter aus dem Anruf entfernen'
			})
		);
		await userEvent.click(
			guests.getByRole('button', { name: 'Entfernen' })
		);
		await expect(await guests.findByRole('status')).toHaveTextContent(
			'Blauer Otter konnte nicht entfernt werden.'
		);
		// The guest stays listed and can be tried again.
		await expect(guests.getByText('Blauer Otter')).toBeVisible();
	}
};

export const Phone320Guests: Story = {
	name: 'Phone 320 – guests in the call',
	globals: phone320Globals,
	args: { layout: 'phone' },
	play: async ({ canvasElement }) => {
		const guests = await guestSection(canvasElement);
		const root = canvasElement.ownerDocument.documentElement;
		await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
		await userEvent.click(
			guests.getByRole('button', {
				name: 'Stiller Fuchs aus dem Anruf entfernen'
			})
		);
		await expect(
			guests.getByRole('button', { name: 'Abbrechen' })
		).toBeVisible();
		await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
	}
};
