import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { ReadOnlyComposerNotice } from './ReadOnlyComposerNotice';
import './session.styles.scss';

/**
 * Takes the composer's place in a chat that is read-only for this viewer.
 * `CaseHandoverReadOnlyNotice` (co-access, Teamberatung) and
 * `DeletionLockedComposerNotice` (FE#2974, a chat waiting for its deletion)
 * both render it; they pass translated texts and one optional action.
 */
const meta = {
	component: ReadOnlyComposerNotice,
	args: {
		testId: 'read-only-notice',
		message: 'Sie können diesen Chat nur lesen.'
	}
} satisfies Meta<typeof ReadOnlyComposerNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MessageOnly: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('status')).toHaveTextContent(
			'Sie können diesen Chat nur lesen.'
		);
		await expect(canvas.queryByRole('button')).toBeNull();
	}
};

export const WithDetail: Story = {
	args: {
		message: 'Marge S. betreut diesen Fall.',
		detail: 'Ihre Anfrage zur Übernahme ist gestellt.',
		detailTestId: 'read-only-detail'
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('status')).toHaveTextContent(
			'Ihre Anfrage zur Übernahme ist gestellt.'
		);
	}
};

export const WithAction: Story = {
	args: {
		message: 'Sie haben diesen Chat gelöscht. Er wird am 25.12. entfernt.',
		action: {
			label: 'Rückgängig machen',
			onClick: fn(),
			testId: 'read-only-action'
		}
	},
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: 'Rückgängig machen' })
		);
		await expect(args.action?.onClick).toHaveBeenCalledOnce();
	}
};

export const ActionBusy: Story = {
	args: {
		message: 'Sie haben diesen Chat gelöscht. Er wird am 25.12. entfernt.',
		action: {
			label: 'Rückgängig machen',
			onClick: fn(),
			busy: true,
			testId: 'read-only-action'
		}
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('button')).toBeDisabled();
	}
};

export const WithActionDark: Story = {
	...WithAction,
	play: undefined,
	globals: { scheme: 'dark' }
};
