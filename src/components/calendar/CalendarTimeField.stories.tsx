import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { CalendarTimeField } from './CalendarTimeField';

const Controlled = ({
	value,
	onChange,
	...props
}: React.ComponentProps<typeof CalendarTimeField>) => {
	const [time, setTime] = React.useState(value);
	return (
		<div style={{ width: 116 }}>
			<CalendarTimeField
				{...props}
				value={time}
				onChange={(next) => {
					setTime(next);
					onChange(next);
				}}
			/>
		</div>
	);
};

const meta = {
	component: CalendarTimeField,
	args: { label: 'Montag: Von', value: '14:00', onChange: fn() },
	render: (args) => <Controlled {...args} />
} satisfies Meta<typeof CalendarTimeField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 24-hour times, whatever the browser's own language is (#2557). */
export const Afternoon: Story = {
	play: async ({ args, canvas, userEvent }) => {
		const field = canvas.getByRole('textbox', { name: 'Montag: Von' });
		await expect(field).toHaveValue('14:00');
		await userEvent.clear(field);
		await userEvent.type(field, '1730');
		await userEvent.tab();
		await expect(field).toHaveValue('17:30');
		await expect(args.onChange).toHaveBeenLastCalledWith('17:30');
	}
};

export const SteppedByQuarterHour: Story = {
	play: async ({ args, canvas, userEvent }) => {
		const field = canvas.getByRole('textbox', { name: 'Montag: Von' });
		await userEvent.click(field);
		await userEvent.keyboard('{ArrowUp}');
		await expect(field).toHaveValue('14:15');
		await expect(args.onChange).toHaveBeenLastCalledWith('14:15');
	}
};

export const Invalid: Story = {
	args: { error: true },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('textbox', { name: 'Montag: Von' })
		).toHaveAttribute('aria-invalid', 'true');
	}
};

export const Disabled: Story = {
	args: { disabled: true },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('textbox', { name: 'Montag: Von' })
		).toBeDisabled();
	}
};

/** A button must never save the old time over text it could not read. */
export const Unreadable: Story = {
	play: async ({ args, canvas, userEvent }) => {
		const field = canvas.getByRole('textbox', { name: 'Montag: Von' });
		await userEvent.clear(field);
		await userEvent.type(field, 'nachmittags');
		await userEvent.tab();
		await expect(field).toHaveValue('');
		await expect(args.onChange).toHaveBeenLastCalledWith('');
	}
};

export const WholeHour: Story = {
	play: async ({ args, canvas, userEvent }) => {
		const field = canvas.getByRole('textbox', { name: 'Montag: Von' });
		await userEvent.clear(field);
		await userEvent.type(field, '17{Enter}');
		await expect(field).toHaveValue('17:00');
		await expect(args.onChange).toHaveBeenLastCalledWith('17:00');
	}
};

export const OnlyTheHourChanged: Story = {
	args: { value: '08:00' },
	play: async ({ args, canvas, userEvent }) => {
		const field = canvas.getByRole('textbox', { name: 'Montag: Von' });
		// Cursor behind "08": delete the 8, type 9.
		await userEvent.type(field, '{Backspace}9', {
			initialSelectionStart: 2,
			initialSelectionEnd: 2
		});
		await expect(field).toHaveValue('09:00');
		await expect(args.onChange).toHaveBeenLastCalledWith('09:00');
		// "09" selected, two digits typed over it.
		await userEvent.type(field, '17', {
			initialSelectionStart: 0,
			initialSelectionEnd: 2
		});
		await expect(field).toHaveValue('17:00');
		await expect(args.onChange).toHaveBeenLastCalledWith('17:00');
		await expect(args.onChange).not.toHaveBeenCalledWith('');
	}
};
