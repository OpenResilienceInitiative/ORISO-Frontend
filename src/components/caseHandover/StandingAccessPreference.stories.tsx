import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { useTranslation } from 'react-i18next';
import { StandingAccessPreference } from './StandingAccessPreference';
import { CaseHandoverSystemMessageCard } from './CaseHandoverClientCards';
import {
	MessageStoryShell,
	phone390Globals
} from '../message/messageStoryShell';
import '../message/message.styles.scss';

/** Fixture readback only; production persistence is supplied by the host. */
const Fixture = ({ fail = false }: { fail?: boolean }) => {
	const { t } = useTranslation();
	const [saved, setSaved] = useState(false);
	return (
		<MessageStoryShell>
			<CaseHandoverSystemMessageCard
				title={t('caseHandover.consent.info.title')}
			>
				<StandingAccessPreference
					conversationId="fixture"
					alwaysAsk={saved}
					onSave={async (requested) => {
						if (fail) throw new Error('Fixture failure');
						setSaved(requested);
						return requested;
					}}
				/>
			</CaseHandoverSystemMessageCard>
		</MessageStoryShell>
	);
};
/* Turning "always ask" on makes every handover wait for the advice seeker's
   own yes; the house M3Dialog asks first (product owner, 2 Dec 2026). */
const confirmAlwaysAsk = async (canvasElement: HTMLElement) => {
	const page = within(canvasElement.ownerDocument.body);
	await userEvent.click(
		await page.findByRole('button', { name: 'Ja, jedes Mal fragen' })
	);
	await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
};
const meta = {
	title: 'Chat/System messages/Consent preference',
	component: StandingAccessPreference,
	args: { conversationId: 'fixture', alwaysAsk: false },
	parameters: { layout: 'fullscreen' },
	tags: ['autodocs']
} satisfies Meta<typeof StandingAccessPreference>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SavedPreference: Story = {
	render: () => <Fixture />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const control = canvas.getByRole('switch');
		await expect(control).not.toBeChecked();
		await userEvent.click(control);
		await confirmAlwaysAsk(canvasElement);
		await waitFor(() => expect(control).toBeChecked());
		await waitFor(() => expect(canvas.getByRole('status')).toBeVisible());
		// Turning it off again does not ask.
		await userEvent.click(control);
		await expect(control).not.toBeChecked();
		await expect(
			within(canvasElement.ownerDocument.body).queryByRole('dialog')
		).toBeNull();
	}
};
export const Phone390: Story = { ...SavedPreference, globals: phone390Globals };
export const SaveFailure: Story = {
	render: () => <Fixture fail />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('switch'));
		await confirmAlwaysAsk(canvasElement);
		await waitFor(() => expect(canvas.getByRole('alert')).toBeVisible());
		await expect(canvas.getByRole('switch')).not.toBeChecked();
	}
};
/** "Abbrechen" keeps the agency setting and saves nothing. */
export const ConfirmBeforeAlwaysAsk: Story = {
	name: 'Turning "always ask" on asks first',
	globals: { locale: 'de' },
	args: { onSave: fn(async (requested: boolean) => requested) },
	render: (args) => (
		<MessageStoryShell>
			<StandingAccessPreference
				conversationId="fixture"
				alwaysAsk={false}
				onSave={args.onSave}
			/>
		</MessageStoryShell>
	),
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const control = canvas.getByRole('switch');
		await userEvent.click(control);
		const page = within(canvasElement.ownerDocument.body);
		const dialog = await page.findByRole('dialog', {
			name: /Wirklich jedes Mal selbst zustimmen\?/
		});
		await waitFor(() =>
			expect(
				dialog
					.closest('.MuiDialog-root')
					?.contains(canvasElement.ownerDocument.activeElement)
			).toBe(true)
		);
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Abbrechen' })
		);
		await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
		await expect(control).not.toBeChecked();
		await expect(args.onSave).not.toHaveBeenCalled();
		await waitFor(() => expect(control).toHaveFocus());
	}
};
