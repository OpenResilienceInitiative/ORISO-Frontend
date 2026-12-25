import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
	SupervisorDialog,
	type SupervisorDialogCopy
} from './SupervisorDialog';
import { SPRINGFIELD_COLLEAGUES } from '../form/personSelectStoryData';

const COPY: SupervisorDialogCopy = {
	title: {
		add: 'Request supervision',
		change: 'Change supervisor',
		handover: 'Hand over consultation'
	},
	description: {
		add: 'Invite an experienced colleague to this case.',
		change: 'Replace the current supervisor.',
		handover: 'Offer this consultation to another eligible colleague.'
	},
	currentHeading: 'Current supervision',
	noneYet: 'No supervisor has been assigned.',
	personLabel: {
		add: 'Select supervisor',
		change: 'Select new supervisor',
		handover: 'Select colleague'
	},
	reasonLabel: {
		add: 'Reason for supervision',
		change: 'Reason for change',
		handover: 'Reason for handover'
	},
	reasonPlaceholder: 'Briefly describe the reason.',
	reasonError: 'Select a reason.',
	reasonEmptyOption: 'Select reason …',
	explanation: {
		add: 'A supervisor can support you in a separate team space.',
		change: 'The new supervisor replaces the previous one.',
		handover:
			'The selected colleague decides first. If policy requires it, the client is asked afterwards. Until all required decisions are complete, the current counsellor remains responsible.'
	},
	handoverPending:
		'The request is sent to the selected colleague first and takes effect only after every required decision.',
	confirm: {
		add: 'Request supervision',
		change: 'Request change',
		handover: 'Send handover offer'
	},
	cancel: 'Cancel',
	close: 'Close',
	emptyOption: 'Please select …'
};

const meta = {
	title: 'Chat/Organisms/SupervisorDialog',
	component: SupervisorDialog,
	args: {
		mode: 'handover',
		copy: COPY,
		candidates: [],
		onSelect: () => undefined,
		onReasonChange: () => undefined,
		onConfirm: () => undefined,
		onClose: () => undefined
	},
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'The shared M3 supervisor dialog. Its handover mode is connected from the case owner profile and submits a recipient-first offer; client consent follows only when the selected policy requires it.'
			}
		}
	}
} satisfies Meta<typeof SupervisorDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const HandoverDialog = () => {
	const [selectedId, setSelectedId] = React.useState('');
	const [reason, setReason] = React.useState('');
	return (
		<SupervisorDialog
			mode="handover"
			copy={COPY}
			candidates={[
				{ id: 'c-1', name: 'Jonas Lehmann' },
				{ id: 'c-2', name: 'Ayse Demir' }
			]}
			reasons={[
				{ code: 'COUNSELLOR_ON_HOLIDAY', label: 'Planned absence' },
				{ code: 'OTHER_EMERGENCY', label: 'Other urgent reason' }
			]}
			selectedId={selectedId}
			reason={reason}
			onSelect={setSelectedId}
			onReasonChange={setReason}
			onConfirm={() => undefined}
			onClose={() => undefined}
		/>
	);
};

/**
 * MUI puts a `data-testid` handed to `Select` on the OutlinedInput ROOT, not on
 * the `role="combobox"` display inside it — and the menu opens from a handler on
 * that display. Clicking the root therefore does nothing, which is what made the
 * first version of this play function fail in CI. Address the combobox inside the
 * test id, the way `OrisoFormControls.stories` and `OrisoSelect.test` do.
 */
const openSelect = async (root: HTMLElement) => {
	await userEvent.click(within(root).getByRole('combobox'));
};

const chooseOption = async (
	canvas: ReturnType<typeof within>,
	name: string
) => {
	await userEvent.click(await canvas.findByRole('option', { name }));
	// The menu closes through a transition and its backdrop keeps swallowing
	// real clicks until it unmounts, so wait it out before touching the next
	// field.
	await waitFor(() =>
		expect(canvas.queryByRole('listbox')).not.toBeInTheDocument()
	);
};

export const HandoverRecipientFirst: Story = {
	render: () => <HandoverDialog />,
	play: async () => {
		const canvas = within(document.body);
		await expect(canvas.getByRole('dialog')).toBeInTheDocument();
		const confirm = canvas.getByTestId('supervisor-dialog-confirm');
		await expect(confirm).toBeDisabled();

		await openSelect(canvas.getByTestId('supervisor-dialog-person'));
		await chooseOption(canvas, 'Jonas Lehmann');

		// The reasons are chips, one press (Frank, 1 Dec 2026, *2).
		await userEvent.click(
			canvas.getByRole('button', { name: 'Planned absence' })
		);
		await expect(
			canvas.getByRole('button', { name: 'Planned absence' })
		).toHaveAttribute('aria-pressed', 'true');

		await expect(confirm).toBeEnabled();
	}
};

const GERMAN_REASONS = [
	{ code: 'ADVICE_REQUESTED', label: 'Beratung gewünscht' },
	{ code: 'PLANNED_ABSENCE', label: 'Geplant abwesend' },
	{ code: 'UNPLANNED_ABSENCE', label: 'Ungeplant abwesend' },
	{ code: 'ASSIGNMENT_ENDED', label: 'Zuständigkeit beendet' }
];

/**
 * Frank's Dev list (1 Dec 2026): many colleagues, the same name twice. The
 * picker searches and shows a second line; the reason is one chip.
 */
const ManyColleaguesDialog = ({ showExplanation = false } = {}) => {
	const [explanation, setExplanation] = React.useState('');
	const [selectedId, setSelectedId] = React.useState('u-hugo-2');
	const [reason, setReason] = React.useState('PLANNED_ABSENCE');
	const required = reason === 'PLANNED_ABSENCE';
	const hasField =
		showExplanation && (required || reason === 'UNPLANNED_ABSENCE');
	return (
		<SupervisorDialog
			mode="handover"
			copy={{
				...COPY,
				title: { ...COPY.title, handover: 'Beratung übergeben' },
				description: {
					...COPY.description,
					handover:
						'Bieten Sie diese Beratung einer anderen berechtigten Kolleg:in an.'
				},
				personLabel: {
					...COPY.personLabel,
					handover: 'Kolleg:in auswählen'
				},
				reasonLabel: {
					...COPY.reasonLabel,
					handover: 'Grund für die Übergabe'
				},
				explanation: {
					...COPY.explanation,
					handover:
						'Die ausgewählte Person entscheidet zuerst. Falls nötig, wird danach die ratsuchende Person gefragt.'
				},
				handoverPending:
					'Bis alle erforderlichen Zustimmungen vorliegen, bleiben Sie zuständig.',
				confirm: { ...COPY.confirm, handover: 'Übergabe anbieten' },
				cancel: 'Abbrechen'
			}}
			candidates={SPRINGFIELD_COLLEAGUES.map((person) => ({
				id: person.id,
				name: person.name,
				detail: person.secondary,
				keywords: person.keywords
			}))}
			reasons={
				showExplanation
					? GERMAN_REASONS.filter(
							(entry) => entry.code !== 'ADVICE_REQUESTED'
						)
					: GERMAN_REASONS
			}
			selectedId={selectedId}
			reason={reason}
			explanationField={
				hasField
					? {
							label: required
								? 'Begründung (Pflicht)'
								: 'Begründung (optional)',
							value: explanation,
							required,
							onChange: setExplanation
						}
					: undefined
			}
			onSelect={setSelectedId}
			onReasonChange={(next) => {
				setReason(next);
				setExplanation('');
			}}
			onConfirm={() => undefined}
			onClose={() => undefined}
		/>
	);
};

export const HandoverExplanation: Story = {
	render: () => <ManyColleaguesDialog showExplanation />,
	play: async () => {
		const canvas = within(document.body);
		const confirm = canvas.getByTestId('supervisor-dialog-confirm');
		const field = canvas.getByRole('textbox', {
			name: /Begründung .*Pflicht/
		});
		await expect(field).toBeRequired();
		await userEvent.type(field, '  ');
		await expect(confirm).toBeDisabled();
		await userEvent.type(field, 'Urlaubsvertretung');
		await expect(confirm).toBeEnabled();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Ungeplant abwesend' })
		);
		await expect(
			canvas.getByRole('textbox', { name: /Begründung .*optional/ })
		).toHaveValue('');
		await expect(confirm).toBeEnabled();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Zuständigkeit beendet' })
		);
		await expect(
			canvas.queryByRole('textbox', { name: /Begründung/ })
		).toBeNull();
		await expect(confirm).toBeEnabled();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Geplant abwesend' })
		);
		await expect(confirm).toBeDisabled();
	}
};

export const HandoverManyColleagues: Story = {
	name: 'Handover, many colleagues (searchable)',
	render: () => <ManyColleaguesDialog />
};

export const HandoverManyColleaguesSearch: Story = {
	name: 'Handover, search "hugo"',
	render: () => <ManyColleaguesDialog />,
	play: async () => {
		const canvas = within(document.body);
		const input = canvas.getByRole('combobox', {
			name: 'Kolleg:in auswählen'
		});
		await userEvent.clear(input);
		await userEvent.type(input, 'hugo');
		await waitFor(() =>
			expect(canvas.getAllByTestId('person-select-option')).toHaveLength(
				2
			)
		);
	}
};

export const HandoverManyColleaguesDark: Story = {
	name: 'Handover, many colleagues, dark',
	globals: { scheme: 'dark' },
	render: () => <ManyColleaguesDialog />,
	play: HandoverManyColleaguesSearch.play
};
