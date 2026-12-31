import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { AcceptBlockedNotice } from './AcceptBlockedNotice';
import './session.styles.scss';

/**
 * Takes the place of "Accept" on a waiting live chat the counsellor cannot
 * accept right now (#3138). The request itself stays visible. The guest reads
 * the normal "closed" text and never this reason.
 */
const meta = {
	component: AcceptBlockedNotice,
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('status')).toBeVisible();
		await expect(canvas.queryByRole('button')).toBeNull();
	}
} satisfies Meta<typeof AcceptBlockedNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LegalTextsMissing: Story = {
	args: { reason: 'CENTRE_LEGAL_TEXTS_MISSING' }
};

export const CentreInactive: Story = {
	args: { reason: 'CENTRE_INACTIVE' }
};

export const AgreementNotConfirmed: Story = {
	args: { reason: 'DPA_NEW_COUNSELLING_NOT_ALLOWED' }
};

export const UnknownReason: Story = {
	args: { reason: 'A_REASON_OF_A_NEWER_SERVER' }
};
