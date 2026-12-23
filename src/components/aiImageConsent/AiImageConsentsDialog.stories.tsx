import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent } from 'storybook/test';
import { AiImageConsentsDialog } from './AiImageConsentsDialog';
import { phone390Globals } from '../message/messageStoryShell';

/**
 * #2976: "Einwilligungen" of one conversation, opened from its More menu
 * (see "Organisms/SessionMenu" › "Einwilligungen"). The switch gives or
 * revokes the AI image check consent of this room.
 */
const meta = {
	component: AiImageConsentsDialog,
	parameters: { layout: 'fullscreen' },
	args: {
		open: true,
		status: 'ready',
		bottomSheet: false,
		onChange: fn(),
		onClose: fn()
	}
} satisfies Meta<typeof AiImageConsentsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const ROOM = '!storybook-consents:example.org';

export const Given: Story = {
	args: {
		consent: {
			roomId: ROOM,
			consented: true,
			consentedAt: '2026-12-20T10:00:00Z',
			revokedAt: null
		}
	},
	play: async ({ args }) => {
		const toggle = await screen.findByRole('switch', {
			name: 'KI-Bildprüfung'
		});
		await expect(toggle).toBeChecked();
		await expect(screen.getByRole('status')).toHaveTextContent(
			'Erteilt am 20.12.2026'
		);
		await userEvent.click(toggle);
		await expect(args.onChange).toHaveBeenCalledWith(false);
	}
};

export const Revoked: Story = {
	args: {
		consent: {
			roomId: ROOM,
			consented: false,
			consentedAt: null,
			revokedAt: '2026-12-22T09:00:00Z'
		}
	},
	play: async ({ args }) => {
		const toggle = await screen.findByRole('switch', {
			name: 'KI-Bildprüfung'
		});
		await expect(toggle).not.toBeChecked();
		await userEvent.click(toggle);
		await expect(args.onChange).toHaveBeenCalledWith(true);
	}
};

export const NotGivenPhone: Story = {
	args: {
		bottomSheet: true,
		consent: {
			roomId: ROOM,
			consented: false,
			consentedAt: null,
			revokedAt: null
		}
	},
	globals: phone390Globals,
	play: async () => {
		await expect(await screen.findByRole('status')).toHaveTextContent(
			'Nicht erteilt'
		);
	}
};

export const LoadFailed: Story = {
	args: { consent: undefined, status: 'error' },
	play: async () => {
		await expect(await screen.findByRole('status')).toHaveTextContent(
			'Konnte nicht geladen werden'
		);
	}
};
