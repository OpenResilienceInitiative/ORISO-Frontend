import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import i18n from 'i18next';
import { I18nextProvider } from 'react-i18next';
import de from '../../../resources/i18n/de/common.json';
import deInformal from '../../../resources/i18n/de@informal/common.json';
import ManageHistoryOutlinedIcon from '@mui/icons-material/ManageHistoryOutlined';
import { ProfileCard } from '../ProfileCard';
import { AppointmentDelegationSettings } from './AppointmentDelegationSettings';
import type { AppointmentDelegationValue } from './appointmentDelegationModel';
import { CENTRE_NORD, CENTRE_SUED } from './appointmentDelegationStoryData';
import { expectInsideOutline } from '../../../../.storybook/outlineAssertions';
import '../profile.styles.scss';

/**
 * #2712 (ADR-023) "Termine verwalten lassen": who may cancel or re-propose
 * the counsellor's appointments when she drops out. A design proposal for
 * the product owner: the tile only, no backend yet. The stories hold the
 * value in memory and report every change through `onChange`.
 */
const Stateful = (
	props: React.ComponentProps<typeof AppointmentDelegationSettings>
) => {
	const [value, setValue] = useState<AppointmentDelegationValue>(props.value);
	return (
		<AppointmentDelegationSettings
			{...props}
			value={value}
			onChange={(centreId, rule) => {
				setValue((before) => ({ ...before, [centreId]: rule }));
				props.onChange(centreId, rule);
			}}
		/>
	);
};

/**
 * The product owner's copy is in du-form: the de@informal overlay, which the
 * app picks when the counsellor's account says `formalLanguage: false`.
 * Storybook's own i18n setup ships only the formal catalogue, so the tile
 * gets its own instance with the overlay on top of de. Nothing global is
 * changed; the "Formal German" story leaves it out.
 */
const informalI18n = i18n.createInstance();
void informalI18n.init({
	lng: 'de@informal',
	fallbackLng: { 'de@informal': ['de'], 'default': ['de'] },
	ns: ['common'],
	defaultNS: 'common',
	resources: {
		'de': { common: de },
		'de@informal': { common: deInformal }
	},
	interpolation: { escapeValue: false },
	initImmediate: false
});

const meta = {
	component: AppointmentDelegationSettings,
	args: {
		centres: [CENTRE_NORD],
		value: {},
		onChange: fn()
	},
	render: (args) => <Stateful {...args} />,
	decorators: [
		// The real profile card shell, at the width of one profile column.
		(Story) => (
			<div className="profile__cards" style={{ maxWidth: 1040 }}>
				<ProfileCard icon={ManageHistoryOutlinedIcon}>
					<Story />
				</ProfileCard>
			</div>
		),
		(Story, { parameters }) =>
			parameters.formal ? (
				<Story />
			) : (
				<I18nextProvider i18n={informalI18n}>
					<Story />
				</I18nextProvider>
			)
	]
} satisfies Meta<typeof AppointmentDelegationSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

const phone390 = { viewport: { value: 'phone390' } };
const dark = { scheme: 'dark' };

const WITH_EXCEPTIONS: AppointmentDelegationValue = {
	[CENTRE_NORD.id]: {
		mode: 'agency',
		excludedIds: ['u-bart', 'u-homer'],
		selectedIds: []
	}
};

const SELECTED_PEOPLE: AppointmentDelegationValue = {
	[CENTRE_NORD.id]: {
		mode: 'selected',
		excludedIds: [],
		selectedIds: ['u-herb', 'u-lisa']
	}
};

export const Default: Story = {
	name: 'Default — whole centre',
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByText(
				'Wer darf deine Termine absagen oder neu vorschlagen, wenn du ausfällst?'
			)
		).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: /Ganze Beratungsstelle/ })
		).toHaveAttribute('aria-pressed', 'true');
		await expect(
			canvas.getByRole('button', { name: /Ausgewählte Kolleg:innen/ })
		).toHaveAttribute('aria-pressed', 'false');
		// Everyone of the centre may, nobody is an exception yet.
		for (const person of CENTRE_NORD.colleagues) {
			await expect(
				canvas.getByRole('button', { name: person.name })
			).toHaveAttribute('aria-pressed', 'true');
		}
		await expect(
			canvas.getByTestId('appointment-delegation-count')
		).toHaveTextContent('Berechtigt: 10 von 10');
		await expect(
			canvas.getByTestId('appointment-delegation-note')
		).toHaveTextContent(/Den Inhalt deiner Fälle sehen sie dadurch nicht/);
	}
};

export const WithExceptions: Story = {
	name: 'With exceptions',
	args: { value: WITH_EXCEPTIONS },
	play: async ({ args, canvas, userEvent }) => {
		const bart = await canvas.findByRole('button', {
			name: 'Bart Simpson'
		});
		await expect(bart).toHaveAttribute('aria-pressed', 'false');
		await expect(
			canvas.getByTestId('appointment-delegation-count')
		).toHaveTextContent('Berechtigt: 8 von 10');

		// Deselect Lisa: she becomes an exception.
		await userEvent.click(
			canvas.getByRole('button', { name: 'Lisa Simpson' })
		);
		await expect(
			canvas.getByRole('button', { name: 'Lisa Simpson' })
		).toHaveAttribute('aria-pressed', 'false');
		await expect(args.onChange).toHaveBeenLastCalledWith(CENTRE_NORD.id, {
			mode: 'agency',
			excludedIds: ['u-bart', 'u-homer', 'u-lisa'],
			selectedIds: []
		});
		// …and back in.
		await userEvent.click(
			canvas.getByRole('button', { name: 'Lisa Simpson' })
		);
		await expect(
			canvas.getByRole('button', { name: 'Lisa Simpson' })
		).toHaveAttribute('aria-pressed', 'true');
		await expect(
			canvas.getByTestId('appointment-delegation-count')
		).toHaveTextContent('Berechtigt: 8 von 10');
	}
};

export const SearchALongCentre: Story = {
	name: 'Search a long centre',
	args: { value: WITH_EXCEPTIONS },
	play: async ({ canvas, userEvent }) => {
		const search = await canvas.findByRole('searchbox', {
			name: 'Kolleg:in suchen'
		});
		await userEvent.type(search, 'simp');
		await expect(
			canvas.queryByRole('button', { name: 'Edna Krabappel' })
		).toBeNull();
		await expect(
			canvas.getByRole('button', { name: 'Hugo Simpson' })
		).toBeVisible();
		await userEvent.clear(search);
		await userEvent.type(search, 'xyz');
		await expect(canvas.getByRole('status')).toHaveTextContent(
			'Niemand gefunden.'
		);
	}
};

export const SelectedPeople: Story = {
	name: 'Selected colleagues',
	args: { value: SELECTED_PEOPLE },
	play: async ({ args, canvas, userEvent }) => {
		await expect(
			await canvas.findByRole('button', {
				name: /Ausgewählte Kolleg:innen/
			})
		).toHaveAttribute('aria-pressed', 'true');
		const lisa = canvas.getByTestId('appointment-delegation-chip-u-lisa');
		const removeLisa = canvas.getByRole('button', {
			name: 'Lisa Simpson entfernen'
		});
		// The remove button stays inside the chip's line.
		await expectInsideOutline(lisa, removeLisa);

		// Add Edna by keyboard through the shared person picker.
		const picker = canvas.getByRole('combobox', {
			name: 'Kolleg:in hinzufügen'
		});
		await userEvent.click(picker);
		await userEvent.type(picker, 'edna');
		await userEvent.keyboard('{Enter}');
		await expect(
			await canvas.findByTestId('appointment-delegation-chip-u-edna')
		).toBeVisible();
		await expect(args.onChange).toHaveBeenLastCalledWith(CENTRE_NORD.id, {
			mode: 'selected',
			excludedIds: [],
			selectedIds: ['u-herb', 'u-lisa', 'u-edna']
		});
		// The picker is empty again and keeps the focus for the next one.
		await waitFor(() =>
			expect(
				canvas.getByRole('combobox', { name: 'Kolleg:in hinzufügen' })
			).toHaveFocus()
		);
		await expect(
			canvas.getByRole('combobox', { name: 'Kolleg:in hinzufügen' })
		).toHaveValue('');
		await userEvent.keyboard('{Escape}');

		await userEvent.click(
			canvas.getByRole('button', { name: 'Lisa Simpson entfernen' })
		);
		await expect(
			canvas.queryByTestId('appointment-delegation-chip-u-lisa')
		).toBeNull();
	}
};

export const SelectedNobodyYet: Story = {
	name: 'Selected colleagues, nobody yet',
	args: {
		value: {
			[CENTRE_NORD.id]: {
				mode: 'selected',
				excludedIds: [],
				selectedIds: []
			}
		}
	},
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByText(
				'Noch niemand ausgewählt – bis dahin darf niemand deine Termine verwalten.'
			)
		).toBeVisible();
	}
};

export const SwitchingKeepsBothLists: Story = {
	name: 'Switching the choice keeps both lists',
	args: {
		value: {
			[CENTRE_NORD.id]: {
				mode: 'agency',
				excludedIds: ['u-bart'],
				selectedIds: ['u-herb']
			}
		}
	},
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Ausgewählte Kolleg:innen/
			})
		);
		await expect(
			canvas.getByTestId('appointment-delegation-chip-u-herb')
		).toBeVisible();
		await expect(
			canvas.getByText('Nur die Kolleg:innen, die du unten hinzufügst.')
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole('button', { name: /Ganze Beratungsstelle/ })
		);
		await expect(
			canvas.getByRole('button', { name: 'Bart Simpson' })
		).toHaveAttribute('aria-pressed', 'false');
	}
};

export const SeveralCentres: Story = {
	name: 'Several centres — one section each',
	args: {
		centres: [CENTRE_NORD, CENTRE_SUED],
		value: {
			[CENTRE_NORD.id]: {
				mode: 'agency',
				excludedIds: ['u-homer'],
				selectedIds: []
			},
			[CENTRE_SUED.id]: {
				mode: 'selected',
				excludedIds: [],
				selectedIds: ['u-ned']
			}
		}
	},
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole('heading', { name: 'Beratungsstelle Nord' })
		).toBeVisible();
		await expect(
			canvas.getByRole('heading', { name: 'Beratungsstelle Süd' })
		).toBeVisible();
		await expect(
			canvas.getByText(
				'Du arbeitest in mehreren Beratungsstellen. Für jede gilt eine eigene Einstellung.'
			)
		).toBeVisible();
		const sued = canvas.getByRole('region', {
			name: 'Beratungsstelle Süd'
		});
		await expect(sued).toHaveTextContent('Ned Flanders');
		// Süd has four colleagues: short enough, no search field.
		await expect(
			canvas.getAllByRole('searchbox', { name: 'Kolleg:in suchen' })
		).toHaveLength(1);
	}
};

export const NoColleagues: Story = {
	name: 'Centre without other colleagues',
	args: {
		centres: [{ id: 'agency-solo', name: 'Außenstelle', colleagues: [] }]
	},
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByText(
				'In dieser Beratungsstelle gibt es noch keine weiteren Kolleg:innen.'
			)
		).toBeVisible();
	}
};

export const Saving: Story = {
	name: 'Disabled while saving',
	args: { value: WITH_EXCEPTIONS, disabled: true },
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole('button', { name: 'Lisa Simpson' })
		).toBeDisabled();
	}
};

/**
 * Keyboard focus wears the shared ring (`control-focus-ring`, ADR-037), not
 * a copy of it: a surface that sets `--oriso-focus-ring-color` recolours the
 * ring on the exception chips and on the remove buttons too.
 */
export const KeyboardFocusRing: Story = {
	name: 'Keyboard focus — shared focus ring',
	args: {
		centres: [CENTRE_NORD, CENTRE_SUED],
		value: {
			[CENTRE_NORD.id]: {
				mode: 'agency',
				excludedIds: ['u-homer'],
				selectedIds: []
			},
			[CENTRE_SUED.id]: {
				mode: 'selected',
				excludedIds: [],
				selectedIds: ['u-ned']
			}
		}
	},
	play: async ({ canvas, canvasElement, userEvent }) => {
		const ring = 'rgb(0, 128, 0)';
		canvasElement.style.setProperty('--oriso-focus-ring-color', ring);
		const tabTo = async (target: HTMLElement) => {
			for (let step = 0; step < 60; step += 1) {
				if (target.ownerDocument.activeElement === target) return;
				await userEvent.tab();
			}
			throw new Error(`could not tab to ${target.textContent}`);
		};
		const chip = await canvas.findByRole('button', {
			name: 'Homer Simpson'
		});
		await tabTo(chip);
		await expect(getComputedStyle(chip).outlineColor).toBe(ring);
		await expect(getComputedStyle(chip).outlineWidth).toBe('2px');

		const remove = canvas.getByRole('button', {
			name: 'Ned Flanders entfernen'
		});
		await tabTo(remove);
		await waitFor(() =>
			expect(getComputedStyle(remove).outlineColor).toBe(ring)
		);
		canvasElement.style.removeProperty('--oriso-focus-ring-color');
	}
};

export const Formal: Story = {
	name: 'Formal German (Sie)',
	parameters: { formal: true },
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByText(
				'Wer darf Ihre Termine absagen oder neu vorschlagen, wenn Sie ausfallen?'
			)
		).toBeVisible();
	}
};

export const Phone390: Story = {
	name: 'Phone 390 px',
	args: { value: WITH_EXCEPTIONS },
	globals: phone390
};

export const Phone390Selected: Story = {
	name: 'Phone 390 px, selected colleagues',
	args: { value: SELECTED_PEOPLE },
	globals: phone390
};

export const Phone390Dark: Story = {
	name: 'Phone 390 px, dark',
	args: { value: WITH_EXCEPTIONS },
	globals: { ...phone390, ...dark }
};

export const DesktopDark: Story = {
	name: 'Desktop, dark',
	args: { value: WITH_EXCEPTIONS },
	globals: dark
};
