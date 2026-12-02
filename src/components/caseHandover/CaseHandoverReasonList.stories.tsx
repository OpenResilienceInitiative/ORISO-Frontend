import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { CaseHandoverReason } from '../../api/apiCaseHandover';
import {
	CaseHandoverReasonList,
	type CaseHandoverReasonListProps
} from './CaseHandoverReasonList';

// All three consent modes; ASSIGNMENT_ENDED and ADVICE_REQUESTED carry only
// the legacy flag (false reads as NONE, true as OPT_IN).
const reasons: CaseHandoverReason[] = [
	{
		code: 'PLANNED_ABSENCE',
		label: 'Planned absence',
		clientConsent: 'OPT_OUT',
		clientConsentRequired: false
	},
	{
		code: 'UNPLANNED_ABSENCE',
		label: 'Unplanned absence',
		clientConsent: 'NONE',
		clientConsentRequired: false
	},
	{
		code: 'ASSIGNMENT_ENDED',
		label: 'Assignment ended',
		clientConsentRequired: false
	},
	{
		code: 'ADVICE_REQUESTED',
		label: 'Advice requested',
		clientConsentRequired: true
	}
];

const ADVICE = /Rat erbeten|Advice requested|Conseil demandé/;
const PLANNED = /Geplant abwesend|Planned absence|Absence planifiée/;
const OPT_IN_TEXT =
	/Opt-in: Die ratsuchende Person muss vor der Übergabe zustimmen\.|Opt-in: The client must agree before the handover\./;
const OPT_OUT_TEXT =
	/Opt-out: Übergabe sofort\. Die ratsuchende Person wird informiert und kann widersprechen\.|Opt-out: Handover right away\. The client is informed and can object\./;
const NONE_TEXT =
	/Informiert: Die ratsuchende Person erfährt von der Übergabe, kann aber nicht widersprechen \(Teil der Nutzungsbedingungen\)\.|Informed: The client learns about the handover but cannot object \(part of the terms of use\)\./;

/** The consent mark and tip of the row whose radio is named `name`. */
const consentOf = (canvasElement: HTMLElement, name: RegExp) => {
	const radio = within(canvasElement).getByRole('radio', { name });
	const row = radio.closest('.caseHandoverReasonList__option') as HTMLElement;
	return {
		radio,
		wrapper: row.querySelector(
			'.caseHandoverReasonList__consent'
		) as HTMLElement,
		mark: row.querySelector(
			'[data-cy="case-handover-consent-mark"]'
		) as HTMLElement,
		tip: row.querySelector(
			'[data-cy="case-handover-consent-tip"]'
		) as HTMLElement
	};
};
function ReasonListPlayground(props: CaseHandoverReasonListProps) {
	const [reasonCode, setReasonCode] = useState(props.reasonCode);
	return (
		<CaseHandoverReasonList
			{...props}
			reasonCode={reasonCode}
			onReasonSelect={(code) => {
				setReasonCode(code);
				props.onReasonSelect(code);
			}}
		/>
	);
}
const meta = {
	title: 'Organisms/CaseHandover/ReasonList',
	component: CaseHandoverReasonList,
	tags: ['autodocs'],
	args: { reasons, reasonCode: '', interactive: true, onReasonSelect: fn() },
	render: ReasonListPlayground,
	parameters: {
		docs: {
			description: {
				component:
					"MUI RadioGroup, Radio, ListItemButton and ListItemText composed for the existing reason-selection contract. Selection and read-only description share the same reason labels, consent marks and keyboard number shortcuts. Each reason shows how the advice seeker is asked with the Admin panel's sign (switch on = Opt-in, switch off = Opt-out, silent = Informiert: told, cannot object), a short word on wide panes, and the full sentence as a dark tip on hover, keyboard focus or tap."
			}
		}
	}
} satisfies Meta<typeof CaseHandoverReasonList>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SelectWithPointerAndKeyboard: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			Array.from(
				canvasElement.querySelectorAll('kbd'),
				(hint) => hint.textContent
			)
		).toEqual(['1', '2', '3', '4']);
		const advice = canvas.getByRole('radio', {
			name: /Rat erbeten|Advice requested|Conseil demandé/
		});
		await userEvent.click(advice);
		await expect(advice).toBeChecked();
		await expect(args.onReasonSelect).toHaveBeenCalledWith(
			'ADVICE_REQUESTED'
		);
		advice.focus();
		await userEvent.keyboard('1');
		await expect(
			canvas.getByRole('radio', {
				name: /Geplant abwesend|Planned absence|Absence planifiée/
			})
		).toBeChecked();
		await expect(args.onReasonSelect).toHaveBeenCalledWith(
			'PLANNED_ABSENCE'
		);
	}
};
export const ReadOnlyDescription: Story = {
	args: { interactive: false, reasonCode: 'ADVICE_REQUESTED' },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const advice = canvas.getByRole('radio', {
			name: /Rat erbeten|Advice requested|Conseil demandé/
		});
		await expect(advice).toBeChecked();
		for (const option of canvas.getAllByRole('radio'))
			await expect(option).toBeDisabled();
		await userEvent.click(
			canvas.getByText(/Rat erbeten|Advice requested|Conseil demandé/)
		);
		await expect(args.onReasonSelect).not.toHaveBeenCalled();
	}
};

/**
 * PO decision 2 Dec 2026: one round sign per reason, the Admin panel's icon,
 * left of the shortcut. Hover or keyboard focus shows the sentence; a tap on
 * the sign toggles it and never selects the reason.
 */
export const ConsentMarks: Story = {
	args: { reasonCode: 'PLANNED_ABSENCE' },
	play: async ({ canvas, canvasElement, args, step }) => {
		await step('each row shows its mode as sign and word', async () => {
			const modes = Array.from(
				canvasElement.querySelectorAll<HTMLElement>(
					'.caseHandoverReasonList__consent'
				),
				(mark) => mark.dataset.consent
			);
			await expect(modes).toEqual(['OPT_OUT', 'NONE', 'NONE', 'OPT_IN']);
			for (const short of canvasElement.querySelectorAll(
				'.caseHandoverReasonList__consentShort'
			))
				await expect(short).toBeVisible();
			// The sign sits between the label and the shortcut number.
			const { mark } = consentOf(canvasElement, ADVICE);
			const row = mark.closest('.caseHandoverReasonList__option')!;
			const kbd = row.querySelector('kbd')!;
			const text = row.querySelector('.MuiListItemText-root')!;
			await expect(
				text.getBoundingClientRect().right
			).toBeLessThanOrEqual(mark.getBoundingClientRect().left);
			await expect(
				mark.getBoundingClientRect().right
			).toBeLessThanOrEqual(kbd.getBoundingClientRect().left);
		});

		await step('screen readers hear the mode with the reason', async () => {
			await expect(
				canvas.getByRole('radio', { name: ADVICE })
			).toHaveAccessibleDescription(OPT_IN_TEXT);
			await expect(
				canvas.getByRole('radio', { name: PLANNED })
			).toHaveAccessibleDescription(OPT_OUT_TEXT);
			await expect(
				canvas.getByRole('radio', {
					name: /Ungeplant abwesend|Unplanned absence|Absence imprévue/
				})
			).toHaveAccessibleDescription(NONE_TEXT);
		});

		await step('hover shows the tip, leaving hides it', async () => {
			const { mark, tip } = consentOf(canvasElement, ADVICE);
			await expect(tip).not.toBeVisible();
			await userEvent.hover(mark);
			await waitFor(() => expect(tip).toBeVisible());
			await expect(tip).toHaveTextContent(OPT_IN_TEXT);
			await userEvent.unhover(mark);
			await waitFor(() => expect(tip).not.toBeVisible());
		});

		await step('keyboard focus on the reason shows its tip', async () => {
			const { radio, tip } = consentOf(canvasElement, PLANNED);
			await userEvent.tab();
			await expect(radio).toHaveFocus();
			await waitFor(() => expect(tip).toBeVisible());
			await userEvent.keyboard('{Escape}');
			await waitFor(() => expect(tip).not.toBeVisible());
			radio.blur();
		});

		await step('tapping the sign does not select the reason', async () => {
			const { radio, mark, tip, wrapper } = consentOf(
				canvasElement,
				ADVICE
			);
			await userEvent.click(mark);
			await expect(radio).not.toBeChecked();
			// No tab stop: a tap leaves focus where it was.
			await expect(mark).not.toHaveFocus();
			await expect(
				canvas.getByRole('radio', { name: PLANNED })
			).toBeChecked();
			await expect(args.onReasonSelect).not.toHaveBeenCalled();
			await waitFor(() => expect(tip).toBeVisible());
			// The tip itself is inside the row's label too.
			await userEvent.click(tip);
			await expect(radio).not.toBeChecked();
			await expect(args.onReasonSelect).not.toHaveBeenCalled();
			// A second tap unpins it; Escape closes what hover still holds.
			await userEvent.click(mark);
			await userEvent.keyboard('{Escape}');
			await waitFor(() =>
				expect(wrapper).toHaveAttribute('data-open', 'false')
			);
		});
	}
};

/** Narrow pane (side panel, phone): the sign alone, its word stays in the tip. */
export const ConsentMarksNarrow: Story = {
	args: { reasonCode: 'ADVICE_REQUESTED' },
	decorators: [
		(StoryComponent) => (
			<div style={{ width: 360 }}>
				<StoryComponent />
			</div>
		)
	],
	play: async ({ canvasElement }) => {
		for (const short of canvasElement.querySelectorAll(
			'.caseHandoverReasonList__consentShort'
		))
			await expect(short).not.toBeVisible();
		for (const icon of canvasElement.querySelectorAll(
			'.caseHandoverReasonList__consentIcon'
		))
			await expect(icon).toBeVisible();
	}
};
