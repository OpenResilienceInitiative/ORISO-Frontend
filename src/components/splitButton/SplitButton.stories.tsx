import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ReactComponent as CalendarIcon } from '../../resources/img/icons/calendar.svg';
import { ReactComponent as PersonsIcon } from '../../resources/img/icons/persons.svg';
import { SplitButton } from './SplitButton';

/**
 * The shared M3 split button. Ported from the Admin panel atom so both apps
 * render the same control; the create-conversation cards and the
 * Gesprächskreis settings rows are built on it.
 */

const meta = {
	title: 'Atoms/SplitButton',
	component: SplitButton,
	tags: ['autodocs'],
	parameters: {
		layout: 'centered',
		docs: {
			description: {
				component:
					'Main action segment plus a trailing chevron (menu) or a down/up pair (stepper). Variants: outlined (resting), tonal (chosen value), elevated (this row owns an open menu), primary (ready to fire).'
			}
		}
	}
} satisfies Meta<typeof SplitButton>;

export default meta;
type Story = StoryObj<typeof meta>;

const noop = () => undefined;

export const Outlined: Story = {
	args: {
		label: 'Thema / Fachbereich',
		icon: <CalendarIcon />,
		onClick: noop,
		onToggleMenu: noop,
		menuLabel: 'Liste öffnen'
	}
};

export const Tonal: Story = {
	args: { ...Outlined.args, label: '23. August 2026', variant: 'tonal' }
};

export const Elevated: Story = {
	args: {
		...Outlined.args,
		label: '19:00',
		variant: 'elevated',
		open: true
	}
};

export const Primary: Story = {
	args: {
		...Outlined.args,
		label: '2 Personen hinzugefügt',
		icon: <PersonsIcon />,
		variant: 'primary'
	}
};

export const Disabled: Story = {
	args: { ...Outlined.args, disabled: true }
};

export const MainDisabled: Story = {
	args: { ...Outlined.args, mainDisabled: true }
};

export const Stepper: Story = {
	args: {
		label: '4 h',
		icon: <CalendarIcon />,
		variant: 'tonal',
		onClick: noop,
		onDecrement: noop,
		onIncrement: noop,
		decrementLabel: 'Dauer verringern',
		incrementLabel: 'Dauer erhöhen'
	}
};

const InteractiveDemo = () => {
	const [open, setOpen] = useState(false);
	const [chosen, setChosen] = useState(false);
	return (
		<div style={{ width: 360 }}>
			<SplitButton
				fullWidth
				icon={<CalendarIcon />}
				label={chosen ? '23. August 2026' : 'Datum wählen'}
				variant={open ? 'elevated' : chosen ? 'tonal' : 'outlined'}
				open={open}
				onClick={() => setChosen((prev) => !prev)}
				onToggleMenu={() => setOpen((prev) => !prev)}
				menuLabel="Datumsliste öffnen oder schließen"
			/>
		</div>
	);
};

export const FullWidthRow: Story = {
	args: { label: '', onClick: noop },
	render: () => <InteractiveDemo />
};

/** `size="compact"`: the 40px M3 small split button (case-handover card). */
export const Compact: Story = {
	args: {
		label: 'Zugriff anfragen',
		size: 'compact',
		onClick: fn(),
		onToggleMenu: fn(),
		menuLabel: 'Weitere Optionen'
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const main = canvas.getByRole('button', { name: 'Zugriff anfragen' });
		await expect(main.getBoundingClientRect().height).toBe(40);
		await userEvent.click(main);
		await expect(args.onClick).toHaveBeenCalledTimes(1);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Weitere Optionen' })
		);
		await expect(args.onToggleMenu).toHaveBeenCalledTimes(1);
	}
};

const onSelectionChange = fn();

const SelectionDemo = ({ initiallyChecked }: { initiallyChecked: boolean }) => {
	const [checked, setChecked] = useState(initiallyChecked);
	return (
		<SplitButton
			size="compact"
			// Explicit variants: outlined = not chosen, primary = selected.
			variant={checked ? 'primary' : 'outlined'}
			label=""
			selection={{
				checked,
				label: 'Fall auswählen',
				onChange: (next) => {
					setChecked(next);
					onSelectionChange(next);
				}
			}}
			onToggleMenu={noop}
			menuLabel="Weitere Optionen"
		/>
	);
};

/** `selection`, unticked: outlined segment with an empty shared checkbox. */
export const SelectionUnselected: Story = {
	args: { label: '', onClick: noop },
	render: () => <SelectionDemo initiallyChecked={false} />,
	play: async ({ canvasElement }) => {
		onSelectionChange.mockClear();
		const checkbox = within(canvasElement).getByRole('checkbox', {
			name: 'Fall auswählen'
		});
		await expect(checkbox).not.toBeChecked();
		await expect(
			canvasElement.querySelector('.splitButton--outlined')
		).not.toBeNull();
		// The empty box must stay visible on a white card (live check FE#1725).
		const box = canvasElement.querySelector('.m3Checkbox__box')!;
		const token = document.createElement('span');
		token.style.color = 'var(--m3-on-surface-variant, #444748)';
		canvasElement.appendChild(token);
		await expect(getComputedStyle(box).borderTopColor).toBe(
			getComputedStyle(token).color
		);
		token.remove();
		await userEvent.click(checkbox);
		await expect(checkbox).toBeChecked();
		await expect(onSelectionChange).toHaveBeenCalledWith(true);
		await expect(
			canvasElement.querySelector('.splitButton--primary')
		).not.toBeNull();
	}
};

/** `selection`, ticked: filled primary segment, inverted ticked checkbox. */
export const SelectionSelected: Story = {
	args: { label: '', onClick: noop },
	render: () => <SelectionDemo initiallyChecked />,
	play: async ({ canvasElement }) => {
		onSelectionChange.mockClear();
		const checkbox = within(canvasElement).getByRole('checkbox', {
			name: 'Fall auswählen'
		});
		await expect(checkbox).toBeChecked();
		checkbox.focus();
		await userEvent.keyboard(' ');
		await expect(checkbox).not.toBeChecked();
		await expect(onSelectionChange).toHaveBeenCalledWith(false);
	}
};

const onLeadingChange = fn();
const onLeadingOpen = fn();

const LeadingSelectionDemo = () => {
	const [checked, setChecked] = useState(false);
	return (
		<div style={{ width: 360 }}>
			<SplitButton
				size="xsmall"
				fullWidth
				variant="tonal"
				label="Di 1. Dez 22:00–23:00"
				icon={<CalendarIcon />}
				mainOpensMenu={false}
				onClick={onLeadingOpen}
				onToggleMenu={() => undefined}
				menuLabel="Terminmenü"
				menuPopup="menu"
				leadingSelection={{
					checked,
					onChange: (next) => {
						setChecked(next);
						onLeadingChange(next);
					},
					label: 'Auswählen'
				}}
			/>
		</div>
	);
};

/**
 * Case selection on an appointment row: a checkbox segment in front of the
 * main button. The box selects; the date keeps its own action.
 */
export const LeadingSelection: Story = {
	args: { label: '', onClick: noop },
	parameters: { layout: 'padded' },
	render: () => <LeadingSelectionDemo />,
	play: async ({ canvasElement }) => {
		onLeadingChange.mockClear();
		onLeadingOpen.mockClear();
		const canvas = within(canvasElement);
		const box = canvas.getByRole('checkbox', { name: 'Auswählen' });
		await userEvent.click(box);
		await expect(box).toBeChecked();
		await expect(onLeadingChange).toHaveBeenCalledWith(true);
		await expect(onLeadingOpen).not.toHaveBeenCalled();
		await userEvent.click(
			canvas.getByRole('button', { name: /Di 1\. Dez/ })
		);
		await expect(onLeadingOpen).toHaveBeenCalledTimes(1);
		await expect(box).toBeChecked();
	}
};

const FIGMA_SIZES = [
	{ name: 'XSmall', figma: '32', size: 'xsmall' },
	{ name: 'Small', figma: '40', size: 'compact' },
	{ name: 'Medium', figma: '56', size: 'medium' }
] as const;
const VARIANTS = ['tonal', 'primary', 'outlined', 'elevated'] as const;

/**
 * Figma "Split button" (RTUi1rcrEWECXz8rNFmj7Q, 57994:15751). Large (96) and
 * XLarge (136) exist in Figma only; nothing in the app uses them yet.
 */
export const FigmaSizes: Story = {
	name: 'Figma sizes — XSmall, Small, Medium',
	args: { label: '', onClick: noop },
	parameters: { layout: 'padded' },
	render: () => (
		<div style={{ display: 'grid', gap: 16 }}>
			{FIGMA_SIZES.map(({ name, figma, size }) => (
				<div
					key={name}
					style={{
						display: 'flex',
						flexWrap: 'wrap',
						alignItems: 'center',
						gap: 12
					}}
				>
					<span style={{ width: 96, font: '500 12px/16px Inter' }}>
						{name} · {figma}px
					</span>
					{VARIANTS.map((variant) => (
						<SplitButton
							key={variant}
							size={size}
							variant={variant}
							label="Fr 30. Okt 18:00"
							icon={<CalendarIcon />}
							onClick={noop}
							onToggleMenu={noop}
							menuLabel={`${name} ${variant}`}
						/>
					))}
				</div>
			))}
		</div>
	),
	play: async ({ canvasElement }) => {
		const heightOf = (selector: string) =>
			canvasElement
				.querySelector<HTMLElement>(`${selector} .splitButton__main`)!
				.getBoundingClientRect().height;
		await expect(heightOf('.splitButton--xsmall')).toBe(32);
		await expect(heightOf('.splitButton--compact')).toBe(40);
		const label = canvasElement.querySelector<HTMLElement>(
			'.splitButton--xsmall .splitButton__main'
		)!;
		await expect(getComputedStyle(label).fontSize).toBe('14px');
	}
};
