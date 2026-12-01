import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { OrisoPersonSelect, type OrisoPersonOption } from './OrisoPersonSelect';
import { SPRINGFIELD_COLLEAGUES } from './personSelectStoryData';

const Picker = ({
	initial = '',
	options = SPRINGFIELD_COLLEAGUES,
	error = false,
	disabled = false
}: {
	initial?: string;
	options?: OrisoPersonOption[];
	error?: boolean;
	disabled?: boolean;
}) => {
	const [value, setValue] = React.useState(initial);
	return (
		<Box sx={{ width: 480, maxWidth: '100%', p: 2 }}>
			<OrisoPersonSelect
				label="Kolleg:in auswählen"
				options={options}
				value={value}
				onChange={setValue}
				error={error}
				disabled={disabled}
				helperText={
					error ? 'Bitte eine Kolleg:in auswählen.' : undefined
				}
				data-testid="person-select"
			/>
			<output data-testid="person-select-value" hidden>
				{value}
			</output>
		</Box>
	);
};

const meta = {
	title: 'Components/Form/OrisoPersonSelect',
	component: OrisoPersonSelect,
	tags: ['autodocs'],
	parameters: {
		layout: 'centered',
		docs: {
			description: {
				component:
					'The one person picker for every "which person?" field (handover, appointments, supervision, internal chats). Type part of a name, username or e-mail; each row shows the avatar and a second line, so two people of the same name can be told apart. Keyboard: type, ↑/↓, Enter, Escape. Built on MUI Autocomplete with the shared form tokens.'
			}
		}
	},
	args: {
		label: 'Kolleg:in auswählen',
		options: SPRINGFIELD_COLLEAGUES,
		value: '',
		onChange: () => undefined
	}
} satisfies Meta<typeof OrisoPersonSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { render: () => <Picker /> };

export const Selected: Story = {
	render: () => <Picker initial="u-hugo-2" />
};

/** Typing filters word by word across name, second line and hidden keywords. */
export const SearchAndPickByKeyboard: Story = {
	render: () => <Picker />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(document.body);
		const input = canvas.getByRole('combobox', {
			name: 'Kolleg:in auswählen'
		});
		await userEvent.click(input);
		await userEvent.type(input, 'hugo');
		await waitFor(() =>
			expect(body.getAllByTestId('person-select-option')).toHaveLength(2)
		);
		// The two Hugos differ by their second line.
		await expect(
			body.getByText('hugo.simpson · Beratungsstelle Nord')
		).toBeVisible();
		await expect(
			body.getByText('hugo.simpson.trail · Beratungsstelle Süd')
		).toBeVisible();

		await userEvent.keyboard('{ArrowDown}{Enter}');
		await waitFor(() =>
			expect(canvas.getByTestId('person-select-value').textContent).toBe(
				'u-hugo-2'
			)
		);
		await expect(input).toHaveValue('Hugo Simpson');
	}
};

/** An e-mail finds the person even though the list never prints it. */
export const SearchByEmail: Story = {
	render: () => <Picker />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(document.body);
		const input = canvas.getByRole('combobox');
		await userEvent.click(input);
		await userEvent.type(input, 'hugo.trail@');
		await waitFor(() =>
			expect(body.getAllByTestId('person-select-option')).toHaveLength(1)
		);
		await expect(
			body.getByText('hugo.simpson.trail · Beratungsstelle Süd')
		).toBeVisible();
	}
};

export const NoMatch: Story = {
	render: () => <Picker />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const input = canvas.getByRole('combobox');
		await userEvent.click(input);
		await userEvent.type(input, 'zzz');
		await expect(
			await within(document.body).findByText(
				'Keine passende Person gefunden'
			)
		).toBeVisible();
	}
};

export const WithError: Story = { render: () => <Picker error /> };

export const Disabled: Story = {
	render: () => <Picker initial="u-lisa" disabled />
};

export const OpenDark: Story = {
	name: 'Open, dark',
	globals: { scheme: 'dark' },
	render: () => <Picker initial="u-marge-2" />,
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole('combobox'));
	}
};

export const OpenHighContrast: Story = {
	name: 'Open, high contrast',
	globals: { contrast: 'high' },
	render: () => <Picker initial="u-marge-2" />,
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole('combobox'));
	}
};
