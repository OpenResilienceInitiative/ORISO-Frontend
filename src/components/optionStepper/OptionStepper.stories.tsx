import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { OptionStepper } from './OptionStepper';
import {
	QUIET_CHOICES,
	stepQuietChoice,
	type QuietChoice
} from '../call/knockFallback/knockFallback';
import { phone390Globals } from '../message/messageStoryShell';

const label = (option: QuietChoice) =>
	option === 'today'
		? 'Heute nicht mehr'
		: option === 0
			? 'Aus'
			: `${option} Min.`;

/** The stepper with its own state, as a form would hold it. */
const Stepper = ({ custom = true }: { custom?: boolean }) => {
	const [value, setValue] = useState<QuietChoice>(0);
	return (
		<div style={{ maxWidth: 360, padding: 24 }}>
			<OptionStepper<QuietChoice>
				label="Störungen verhindern"
				hint="So lange klopft diese Person nur ohne Ton an."
				value={value}
				options={QUIET_CHOICES}
				format={label}
				step={stepQuietChoice}
				lessLabel="Kürzer"
				moreLabel="Länger"
				onChange={setValue}
				custom={
					custom
						? {
								label: 'Minuten eingeben',
								parse: (text) => {
									const minutes = Number(text);
									return Number.isInteger(minutes) &&
										minutes > 0
										? minutes
										: null;
								}
							}
						: undefined
				}
				fieldTestId="option-stepper-value"
			/>
		</div>
	);
};

/**
 * − / list / + (Frank, 8 Dec 2026, after the calendar's stepper): one step
 * with the buttons, any value from the list, or typed minutes. Shared by the
 * Direkteinladung validity (`ValidityStepper`) and "Störungen verhindern"
 * when a counsellor declines a knock (B14).
 */
const meta = {
	title: 'Components/Form/Option stepper',
	component: Stepper,
	parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof Stepper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Steps: Story = {
	name: '− and + step through the list',
	play: async ({ canvas }) => {
		const value = canvas.getByTestId('option-stepper-value');
		await expect(value).toHaveTextContent('Aus');
		await expect(
			canvas.getByRole('button', { name: 'Kürzer' })
		).toBeDisabled();
		await userEvent.click(canvas.getByRole('button', { name: 'Länger' }));
		await userEvent.click(canvas.getByRole('button', { name: 'Länger' }));
		await expect(value).toHaveTextContent('15 Min.');
	}
};

export const TypedMinutes: Story = {
	name: 'Pick from the list or type minutes',
	play: async ({ canvasElement, canvas }) => {
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		const page = within(canvasElement.ownerDocument.body);
		const field = await page.findByRole('spinbutton', {
			name: 'Minuten eingeben'
		});
		await userEvent.type(field, '45{Enter}');
		await expect(
			canvas.getByTestId('option-stepper-value')
		).toHaveTextContent('45 Min.');
	}
};

export const Phone: Story = {
	name: 'Phone 390',
	globals: phone390Globals
};
