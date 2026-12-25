import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { isAskerDisplayNameTypingAllowed } from '../../utils/askerAccountPolicy';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
	AskerDisplayNameField,
	type AskerDisplayNameFieldProps
} from './AskerDisplayNameField';

const ControlledField = (args: AskerDisplayNameFieldProps) => {
	const [value, setValue] = React.useState(args.value);
	return (
		<Box sx={{ width: 'min(360px, calc(100vw - 32px))' }}>
			<AskerDisplayNameField
				{...args}
				value={value}
				onChange={(next) => {
					setValue(next);
					args.onChange(next);
				}}
			/>
		</Box>
	);
};
const meta = {
	title: 'Components/Form/Asker display name',
	component: AskerDisplayNameField,
	tags: ['autodocs'],
	parameters: { layout: 'centered' },
	args: { value: 'freundliche Katze Mika', editable: true, onChange: fn() },
	render: ControlledField
} satisfies Meta<typeof AskerDisplayNameField>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Editable: Story = {
	play: async ({ canvasElement }) => {
		const input = within(canvasElement).getByRole('textbox');
		await expect(input).toHaveAttribute('autocomplete', 'off');
		await expect(input).toHaveAttribute('data-1p-ignore', 'true');
		await expect(input).toHaveAttribute('data-lpignore', 'true');
		await expect(input).toHaveAttribute('data-bwignore', 'true');
		await userEvent.clear(input);
		await userEvent.type(input, 'My session alias');
		await expect(input).toHaveValue('My session alias');
	}
};
export const GeneratedOnly: Story = {
	args: { editable: false },
	play: async ({ canvasElement }) => {
		const input = within(canvasElement).getByRole('textbox');
		await expect(input).toHaveAttribute('autocomplete', 'off');
		await userEvent.type(input, 'Cannot type this');
		await expect(input).toHaveValue('freundliche Katze Mika');
		await expect(input).toHaveAttribute('readonly');
	}
};
export const Saving: Story = { args: { disabled: true } };

export const LiveChatWithoutPolicy: Story = {
	args: {
		value: 'katze_mika_1234',
		editable: isAskerDisplayNameTypingAllowed({}, 'LIVE_CHAT'),
		onChange: fn()
	},
	play: async ({ canvas, userEvent, args }) => {
		const input = canvas.getByRole('textbox');
		await userEvent.click(input);
		await userEvent.keyboard('{Control>}a{/Control}Wunschname');
		await expect(input).toHaveAttribute('readonly');
		await expect(input).toHaveValue(args.value);
		await expect(args.onChange).not.toHaveBeenCalled();
	}
};

export const LiveChatWithTypingEnabled: Story = {
	args: {
		value: 'katze_mika_1234',
		editable: isAskerDisplayNameTypingAllowed(
			{ featureDisplayNameEditableLiveChatEnabled: true },
			'LIVE_CHAT'
		),
		onChange: fn()
	},
	play: async ({ canvas, userEvent, args }) => {
		const input = canvas.getByRole('textbox');
		await userEvent.click(input);
		await userEvent.keyboard('{Control>}a{/Control}Wunschname');
		await expect(input).toHaveValue('Wunschname');
		await expect(args.onChange).toHaveBeenCalled();
	}
};
