import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { CaseHandoverReason } from '../../api/apiCaseHandover';
import {
	CaseHandoverReasonList,
	type CaseHandoverReasonListProps
} from './CaseHandoverReasonList';
import { M3Dialog } from '../m3Dialog/M3Dialog';

// The three original consent modes; ASSIGNMENT_ENDED and ADVICE_REQUESTED carry only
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
					"MUI RadioGroup, Radio, ListItemButton and ListItemText composed for the existing reason-selection contract. Selection and read-only description share the same reason labels, consent marks and keyboard number shortcuts. Each reason shows how the advice seeker is asked with the Admin panel's sign (switch on = Opt-in, switch off = Opt-out, bell = informed, silent = no client notification), a short word on wide panes, and the full sentence as a dark tip on hover, keyboard focus or tap."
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

/**
 * A tap pins one reason's tip; moving on with the keyboard to another reason
 * shows the focused reason's tip, not the pinned one.
 */
export const ConsentMarkPinYieldsToKeyboard: Story = {
	args: { reasonCode: 'ADVICE_REQUESTED' },
	play: async ({ canvasElement, args }) => {
		const planned = consentOf(canvasElement, PLANNED);
		const advice = consentOf(canvasElement, ADVICE);
		await userEvent.click(planned.mark);
		await userEvent.unhover(planned.mark);
		await waitFor(() => expect(planned.tip).toBeVisible());
		// Tab enters the group on the checked reason.
		await userEvent.tab();
		await expect(advice.radio).toHaveFocus();
		await waitFor(() => expect(advice.tip).toBeVisible());
		await expect(planned.tip).not.toBeVisible();
		await expect(advice.radio).toBeChecked();
		await expect(args.onReasonSelect).not.toHaveBeenCalled();
	}
};

/**
 * Read-only explanation step on a narrow pane: the radios are disabled and
 * the short words hidden, so each sign is a button that names its mode and
 * opens the tip from the keyboard. Selection stays off.
 */
export const ReadOnlyConsentMarks: Story = {
	args: { interactive: false, reasonCode: 'ADVICE_REQUESTED' },
	decorators: ConsentMarksNarrow.decorators,
	play: async ({ canvas, canvasElement, args }) => {
		for (const option of canvas.getAllByRole('radio'))
			await expect(option).toBeDisabled();
		const planned = consentOf(canvasElement, PLANNED);
		await expect(planned.wrapper).toBeTruthy();
		const markButton = canvas.getByRole('button', { name: OPT_OUT_TEXT });
		await expect(canvas.getByRole('button', { name: OPT_IN_TEXT })).toBe(
			consentOf(canvasElement, ADVICE).wrapper.querySelector('button')
		);
		await expect(
			canvas.getAllByRole('button', { name: NONE_TEXT })
		).toHaveLength(2);

		// Keyboard: the first stop is the first sign; focus shows its tip.
		await userEvent.tab();
		await expect(markButton).toHaveFocus();
		await waitFor(() => expect(planned.tip).toBeVisible());
		await expect(markButton).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(planned.tip).not.toBeVisible());
		await expect(markButton).toHaveAttribute('aria-expanded', 'false');
		await userEvent.keyboard('{Enter}');
		await waitFor(() => expect(planned.tip).toBeVisible());
		await userEvent.keyboard(' ');
		await waitFor(() => expect(planned.tip).not.toBeVisible());

		// The pointer resting on one sign never blocks the focused one
		// (CodeRabbit on #2708): hover "Rat erbeten", tab to the first sign.
		const advice = consentOf(canvasElement, ADVICE);
		await userEvent.hover(advice.wrapper.querySelector('button')!);
		await waitFor(() => expect(advice.tip).toBeVisible());
		markButton.blur();
		await userEvent.tab();
		await expect(markButton).toHaveFocus();
		await waitFor(() => expect(planned.tip).toBeVisible());
		await expect(advice.tip).not.toBeVisible();
		await userEvent.unhover(advice.wrapper.querySelector('button')!);

		// A tap on the sign reveals the tip and still selects nothing.
		await userEvent.click(markButton);
		await expect(canvas.getByRole('radio', { name: ADVICE })).toBeChecked();
		await expect(args.onReasonSelect).not.toHaveBeenCalled();
	}
};

/**
 * Below 1200 px the reasons sit in a full-screen dialog (ADR-024 #7). Escape
 * on an open tip closes the tip only; the dialog stays (Shazia on #2708).
 */
export const TipEscapeInsideDialog: Story = {
	args: { reasonCode: '' },
	render: function TipEscapeInsideDialogRender(args) {
		const [open, setOpen] = useState(true);
		return (
			<>
				<span data-testid="dialog-state">
					{open ? 'open' : 'closed'}
				</span>
				<M3Dialog
					open={open}
					title="Grund der Übergabe"
					closeLabel="Schließen"
					onClose={() => setOpen(false)}
				>
					<ReasonListPlayground {...args} />
				</M3Dialog>
			</>
		);
	},
	play: async ({ canvasElement }) => {
		const body = canvasElement.ownerDocument.body;
		const radio = await within(body).findByRole('radio', { name: ADVICE });
		const row = radio.closest(
			'.caseHandoverReasonList__option'
		) as HTMLElement;
		const tip = row.querySelector(
			'[data-cy="case-handover-consent-tip"]'
		) as HTMLElement;
		radio.focus();
		await waitFor(() => expect(tip).toBeVisible());

		await userEvent.keyboard('{Escape}');

		await waitFor(() => expect(tip).not.toBeVisible());
		await expect(
			within(canvasElement).getByTestId('dialog-state').textContent
		).toBe('open');
		// With no tip open, Escape closes the dialog as usual.
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				within(canvasElement).getByTestId('dialog-state').textContent
			).toBe('closed')
		);
	}
};

/** What the recipient sees when a handover has no client notice. */
export const SilentHandover: Story = {
	args: { reasons: [{ ...reasons[0], clientConsent: 'SILENT' }, reasons[1]] },
	play: async ({ canvas, userEvent }) => {
		const silent = canvas.getByRole('radio', { name: PLANNED });
		await expect(silent).toHaveAccessibleDescription(
			/keine Nachricht|no message/i
		);
		await userEvent.click(silent);
		await expect(silent).toBeChecked();
		await expect(
			canvas.getAllByRole('radio')[1]
		).toHaveAccessibleDescription(NONE_TEXT);
	}
};
