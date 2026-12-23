import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { GuestAccessExpiredNotice } from './GuestAccessExpiredNotice';
import './session.styles.scss';

/**
 * ORISO-Frontend#2974: takes the composer's place once the access of a
 * direct-link guest expired. The counsellor keeps reading and archiving the
 * chat; nobody writes in it, because the guest never reads an answer.
 */
const meta = {
	component: GuestAccessExpiredNotice
} satisfies Meta<typeof GuestAccessExpiredNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('status')).toHaveTextContent(
			'Nur lesen: Der Gastzugang ist abgelaufen.'
		);
		await expect(canvas.queryByRole('button')).toBeNull();
	}
};

export const Dark: Story = {
	globals: { scheme: 'dark' }
};

export const Phone: Story = {
	globals: { viewport: { value: 'phone390' } }
};
