import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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
		// Enter takes the value and the popup stays closed (it reopened
		// before: the same Enter clicked the field button).
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());
	}
};

/**
 * Keyboard only: Enter opens, the arrows move, Enter picks; Escape and Tab
 * close the list and the focus goes back to the field (review, 9 Dec 2026).
 */
export const Keyboard: Story = {
	name: 'Keyboard: arrows, Enter, Escape, Tab',
	play: async ({ canvasElement, canvas }) => {
		const page = within(canvasElement.ownerDocument.body);
		const field = canvas.getByRole('button', {
			name: /Störungen verhindern/
		});
		await expect(field).toHaveAttribute('aria-haspopup', 'dialog');
		field.focus();
		await userEvent.keyboard('{Enter}');
		await page.findByRole('listbox');
		await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());
		await expect(
			canvas.getByTestId('option-stepper-value')
		).toHaveTextContent('15 Min.');

		await userEvent.keyboard('{Enter}');
		await page.findByRole('listbox');
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());
		await waitFor(() => expect(field).toHaveFocus());

		// Tab goes from the list to the typed minutes (Codex review), and
		// Tab from there leaves the popup.
		await userEvent.keyboard('{Enter}');
		await page.findByRole('listbox');
		await userEvent.tab();
		await waitFor(() =>
			expect(
				page.getByRole('spinbutton', { name: 'Minuten eingeben' })
			).toHaveFocus()
		);
		await userEvent.tab();
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());
	}
};

/**
 * Shift+Tab from typed minutes goes back to the list and keeps the popup
 * open, also when the current value is not in the list (Codex and
 * CodeRabbit review, 9 Dec 2026).
 */
export const KeyboardBackToList: Story = {
	name: 'Keyboard: Shift+Tab back to the list keeps it open',
	play: async ({ canvasElement, canvas }) => {
		const page = within(canvasElement.ownerDocument.body);
		// A value that is not in the list: 45 minutes.
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		await userEvent.type(
			await page.findByRole('spinbutton', { name: 'Minuten eingeben' }),
			'45{Enter}'
		);
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());

		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		await page.findByRole('listbox');
		await userEvent.tab();
		const typed = page.getByRole('spinbutton', {
			name: 'Minuten eingeben'
		});
		await waitFor(() => expect(typed).toHaveFocus());
		await userEvent.type(typed, '20');
		await userEvent.tab({ shift: true });
		// Back in the list, still open, nothing taken yet.
		await waitFor(() =>
			expect(
				page.getByRole('listbox').contains(document.activeElement)
			).toBe(true)
		);
		await expect(
			canvas.getByTestId('option-stepper-value')
		).toHaveTextContent('45 Min.');
		// Shift+Tab from the list leaves the popup and discards the typed
		// minutes, as Escape does (review, 9 Dec 2026).
		await userEvent.tab({ shift: true });
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		await expect(
			await page.findByRole('spinbutton', { name: 'Minuten eingeben' })
		).toHaveValue(null);
	}
};

/** A typed value counts when the field is left, not only on Enter. */
export const TypedMinutesOnBlur: Story = {
	name: 'Typed minutes count on leaving the field',
	play: async ({ canvasElement, canvas }) => {
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		const page = within(canvasElement.ownerDocument.body);
		const typed = await page.findByRole('spinbutton', {
			name: 'Minuten eingeben'
		});
		await userEvent.type(typed, '25');
		await userEvent.tab();
		await waitFor(() =>
			expect(
				canvas.getByTestId('option-stepper-value')
			).toHaveTextContent('25 Min.')
		);
	}
};

/** Escape throws a typed value away (CodeRabbit review). */
export const TypedMinutesEscape: Story = {
	name: 'Escape cancels typed minutes',
	play: async ({ canvasElement, canvas }) => {
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		const page = within(canvasElement.ownerDocument.body);
		const typed = await page.findByRole('spinbutton', {
			name: 'Minuten eingeben'
		});
		await userEvent.type(typed, '99');
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());
		await expect(
			canvas.getByTestId('option-stepper-value')
		).toHaveTextContent('Aus');
		// The popup is a named dialog, as the field announces. Reopening right
		// after Escape races the popover's enter transition, so the visibility
		// check retries instead of sampling one frame (flaked ~1 in 8 on dev).
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		await waitFor(async () =>
			expect(
				await page.findByRole('dialog', {
					name: 'Störungen verhindern'
				})
			).toBeVisible()
		);
	}
};

/** A click beside the popup throws typed minutes away too (CodeRabbit). */
export const TypedMinutesDismissed: Story = {
	name: 'Clicking beside the popup discards typed minutes',
	play: async ({ canvasElement, canvas }) => {
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		await userEvent.type(
			await page.findByRole('spinbutton', { name: 'Minuten eingeben' }),
			'33'
		);
		const backdrop = canvasElement.ownerDocument.querySelector<HTMLElement>(
			'.MuiPopover-root .MuiBackdrop-root'
		);
		await expect(backdrop).not.toBeNull();
		if (backdrop) await userEvent.click(backdrop);
		await waitFor(() => expect(page.queryByRole('listbox')).toBeNull());
		await expect(
			canvas.getByTestId('option-stepper-value')
		).toHaveTextContent('Aus');
		await userEvent.click(canvas.getByTestId('option-stepper-value'));
		await expect(
			await page.findByRole('spinbutton', { name: 'Minuten eingeben' })
		).toHaveValue(null);
	}
};

export const Phone: Story = {
	name: 'Phone 390',
	globals: phone390Globals
};
