import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent } from 'storybook/test';
import {
	AiImageConsentRow,
	AiImageConsentsDialog
} from './AiImageConsentsDialog';
import { phone390Globals } from '../message/messageStoryShell';

/**
 * #2976: "Einwilligungen" of one conversation, opened from its More menu
 * (see "Organisms/SessionMenu" › "Einwilligungen"). The switch gives or
 * revokes the AI image check consent of this room; a conversation with a
 * supervision or team room lists one row per room.
 */
const meta = {
	component: AiImageConsentRow,
	parameters: { layout: 'fullscreen' },
	args: {
		consent: undefined,
		status: 'ready',
		onChange: fn()
	},
	render: (row) => (
		<AiImageConsentsDialog open bottomSheet={false} onClose={fn()}>
			<AiImageConsentRow {...row} />
		</AiImageConsentsDialog>
	)
} satisfies Meta<typeof AiImageConsentRow>;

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
	render: (row) => (
		<AiImageConsentsDialog open bottomSheet onClose={fn()}>
			<AiImageConsentRow {...row} />
		</AiImageConsentsDialog>
	),
	args: {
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
	args: { consent: undefined, status: 'error', onRetry: fn() },
	play: async ({ args }) => {
		await expect(await screen.findByRole('status')).toHaveTextContent(
			'Konnte nicht geladen werden'
		);
		await expect(screen.getByRole('switch')).toBeDisabled();
		await userEvent.click(
			screen.getByRole('button', { name: 'Erneut versuchen' })
		);
		await expect(args.onRetry).toHaveBeenCalled();
	}
};

/** A supervised case: the consent of each room is revoked on its own. */
export const SeveralRooms: Story = {
	render: ({ onChange }) => (
		<AiImageConsentsDialog open bottomSheet={false} onClose={fn()}>
			<AiImageConsentRow
				label="Beratungschat"
				status="ready"
				consent={{
					roomId: ROOM,
					consented: false,
					consentedAt: null,
					revokedAt: null
				}}
				onChange={fn()}
			/>
			<AiImageConsentRow
				label="Supervisionschat"
				status="ready"
				consent={{
					roomId: '!storybook-supervision:example.org',
					consented: true,
					consentedAt: '2026-12-20T10:00:00Z',
					revokedAt: null
				}}
				onChange={onChange}
			/>
		</AiImageConsentsDialog>
	),
	play: async ({ args }) => {
		await expect(
			await screen.findByRole('switch', {
				name: 'KI-Bildprüfung – Beratungschat'
			})
		).not.toBeChecked();
		const supervision = screen.getByRole('switch', {
			name: 'KI-Bildprüfung – Supervisionschat'
		});
		await expect(supervision).toBeChecked();
		await userEvent.click(supervision);
		await expect(args.onChange).toHaveBeenCalledWith(false);
	}
};
