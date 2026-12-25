import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box, Stack, Typography } from '@mui/material';
import { SelectChangeEvent } from '@mui/material/Select';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { a11yExcept } from '../../../.storybook/a11yExceptions';
import i18n from '../../i18n';
import { OrisoMultiSelect, OrisoSelect } from './OrisoSelect';
import { OrisoTextarea } from './OrisoTextarea';
import {
	drawnOpacity,
	illegibleLabels
} from '../call/__storybook__/legibleText';

const options = [
	{ value: 'live-chat', label: 'Live Chat' },
	{ value: 'one-to-one', label: '1-1 Beratung' },
	{ value: 'internal', label: 'Internal' },
	{ value: 'supervision', label: 'Supervision' }
];

const languageOptions = [
	{ value: 'de', label: '(DE) German', disabled: true },
	{ value: 'en', label: '(EN) English' },
	{ value: 'fr', label: '(FR) French' },
	{ value: 'es', label: '(ES) Spanish' },
	{ value: 'it', label: '(IT) Italian' },
	{ value: 'pl', label: '(PL) Polish' },
	{ value: 'tr', label: '(TR) Turkish' },
	{ value: 'uk', label: '(UK) Ukrainian' }
];

const meta = {
	title: 'Components/Form/M3Controls',
	tags: ['autodocs'],
	parameters: {
		layout: 'centered',
		docs: {
			description: {
				component:
					'M3 ORISO MUI form controls for select, textarea, and multiselect. These share the same tokens as OrisoTextField.'
			}
		}
	}
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const SelectStory = () => {
	const [value, setValue] = React.useState('live-chat');

	return (
		<Box sx={{ width: 280 }}>
			<OrisoSelect
				label="Chat type"
				value={value}
				options={options}
				helperText="Supporting text"
				onChange={(event) => setValue(event.target.value)}
			/>
		</Box>
	);
};

const TextareaStory = () => {
	const [value, setValue] = React.useState(
		'This is a longer message for the textarea.'
	);

	return (
		<Box sx={{ width: 360 }}>
			<OrisoTextarea
				label="Message"
				value={value}
				minRows={4}
				helperText={`${value.length} / 500`}
				onChange={(event) => setValue(event.target.value)}
				fullWidth
			/>
		</Box>
	);
};

const MultiSelectStory = () => {
	const [value, setValue] = React.useState<string[]>([
		'live-chat',
		'internal'
	]);

	const handleChange = (event: SelectChangeEvent<string[]>) => {
		const nextValue = event.target.value;
		setValue(
			typeof nextValue === 'string' ? nextValue.split(',') : nextValue
		);
	};

	return (
		<Box sx={{ width: 360 }}>
			<OrisoMultiSelect
				label="Chat types"
				value={value}
				options={options}
				helperText="Select one or more options"
				onChange={handleChange}
			/>
		</Box>
	);
};

const StateMatrixStory = () => {
	const [selectValue, setSelectValue] = React.useState('live-chat');
	const [multiValue, setMultiValue] = React.useState<string[]>([
		'live-chat',
		'one-to-one'
	]);
	const [textareaValue, setTextareaValue] = React.useState('Textarea input');

	return (
		<Stack spacing={4} sx={{ width: 760 }}>
			<Typography variant="h6">M3 ORISO form controls</Typography>
			<Box
				sx={{
					display: 'grid',
					gridTemplateColumns: 'repeat(2, minmax(280px, 1fr))',
					gap: '32px 24px'
				}}
			>
				<OrisoSelect
					label="Select"
					value={selectValue}
					options={options}
					helperText="Supporting text"
					onChange={(event) => setSelectValue(event.target.value)}
				/>
				<OrisoSelect
					label="Select error"
					value=""
					options={options}
					error
					helperText="Supporting text"
				/>
				<OrisoTextarea
					label="Textarea"
					value={textareaValue}
					helperText="Supporting text"
					minRows={4}
					onChange={(event) => setTextareaValue(event.target.value)}
				/>
				<OrisoMultiSelect
					label="Multiselect"
					value={multiValue}
					options={options}
					helperText="Supporting text"
					onChange={(event) => {
						const nextValue = event.target.value;
						setMultiValue(
							typeof nextValue === 'string'
								? nextValue.split(',')
								: nextValue
						);
					}}
				/>
			</Box>
		</Stack>
	);
};

export const Select: Story = {
	render: () => <SelectStory />
};

export const SelectError: Story = {
	render: () => (
		<Box sx={{ width: 280 }}>
			<OrisoSelect
				label="Chat type"
				value=""
				options={options}
				error
				helperText="Please select a chat type"
			/>
		</Box>
	)
};

export const Textarea: Story = {
	render: () => <TextareaStory />
};

export const TextareaError: Story = {
	render: () => (
		<Box sx={{ width: 360 }}>
			<OrisoTextarea
				label="Message"
				value="Too short"
				minRows={4}
				error
				helperText="Please add more context"
				fullWidth
			/>
		</Box>
	)
};

const SearchableLanguagesStory = ({
	initialValue,
	disabled
}: {
	initialValue: string[];
	disabled?: boolean;
}) => {
	const [value, setValue] = React.useState(initialValue);

	const handleChange = (event: SelectChangeEvent<string[]>) => {
		const nextValue = event.target.value;
		const selectedValues =
			typeof nextValue === 'string' ? nextValue.split(',') : nextValue;
		setValue([
			'de',
			...selectedValues.filter((language) => language !== 'de')
		]);
	};

	return (
		<Box sx={{ width: 360 }}>
			<OrisoMultiSelect
				label="My languages"
				value={value}
				options={languageOptions}
				searchable
				disabled={disabled}
				helperText="German stays selected"
				onChange={handleChange}
			/>
		</Box>
	);
};

export const MultiSelect: Story = {
	render: () => <MultiSelectStory />
};

export const MultiSelectBrandContrast: Story = {
	...MultiSelect,
	globals: { scheme: 'light' },
	parameters: { orisoSeed: '#d80000' },
	play: async ({ canvas, canvasElement, userEvent }) => {
		const chip = await canvas.findByText('Live Chat', {
			selector: '.MuiChip-label'
		});
		await expect(illegibleLabels(chip)).toEqual([]);
		const combobox = canvas.getByRole('combobox', { name: 'Chat types' });
		combobox.focus();
		await userEvent.keyboard('{Enter}');
		const menu = await within(canvasElement.ownerDocument.body).findByRole(
			'listbox'
		);
		const option = within(menu).getByRole('option', {
			name: 'Live Chat',
			selected: true
		});
		await waitFor(() =>
			expect(
				within(menu).getByRole('option', {
					name: 'Internal',
					selected: true
				})
			).toHaveClass('Mui-focusVisible')
		);
		await waitFor(() => expect(drawnOpacity(option)).toBe(1));
		await expect(illegibleLabels(menu)).toEqual([]);
		const checkbox = option.querySelector('.MuiCheckbox-root.Mui-checked');
		if (!checkbox)
			throw new Error('Selected option has no checked indicator');
		await expect(getComputedStyle(checkbox).color).toBe(
			getComputedStyle(option).color
		);
	}
};

export const MultiSelectEmpty: Story = {
	render: () => <SearchableLanguagesStory initialValue={[]} />
};

export const MultiSelectFiltered: Story = {
	render: () => <SearchableLanguagesStory initialValue={['de']} />,
	parameters: {
		// #1338: MUI gives every Select child role="option", so the search
		// field's header reads as an option holding a text field. Moving the
		// search out of the list changes the menu; left for a product decision.
		a11y: a11yExcept({ 'nested-interactive': ['.MuiListSubheader-root'] })
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('combobox'));
		const search = await within(document.body).findByRole('textbox', {
			name: i18n.t('form.select.search')
		});
		await userEvent.type(search, 'fr');
	}
};

export const MultiSelectManySelected: Story = {
	render: () => (
		<SearchableLanguagesStory
			initialValue={['de', 'en', 'fr', 'es', 'it']}
		/>
	)
};

export const MultiSelectDisabled: Story = {
	render: () => (
		<SearchableLanguagesStory initialValue={['de', 'en']} disabled />
	)
};

export const StateMatrix: Story = {
	render: () => <StateMatrixStory />
};
