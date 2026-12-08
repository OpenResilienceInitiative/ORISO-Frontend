// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	RegistrationSelectionChip,
	RegistrationSelectionChips,
	registrationSelectionChipColors
} from './RegistrationSelectionChips';

afterEach(cleanup);

const chips = (onDelete = vi.fn()): RegistrationSelectionChip[] => [
	{
		key: 'topic',
		label: 'Allgemeine Sozialberatung',
		onDelete,
		deleteAriaLabel: 'Allgemeine Sozialberatung entfernen'
	},
	{
		key: 'zipcode',
		label: '10178',
		fixed: true,
		onDelete,
		deleteAriaLabel: '10178 entfernen'
	},
	{ key: 'agency', label: 'Beratungsstelle Westhafen' }
];

/** #2833: the footer chips are complete, readable and keep the full value. */
describe('RegistrationSelectionChips', () => {
	it('footer: shows the prefix and every pick with its full value', () => {
		render(
			<RegistrationSelectionChips
				chips={chips()}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel="Noch nichts ausgewählt"
			/>
		);

		expect(screen.getByText('Ausgewählt:')).toBeTruthy();
		for (const label of [
			'Allgemeine Sozialberatung',
			'10178',
			'Beratungsstelle Westhafen'
		]) {
			expect(screen.getByText(label)).toBeTruthy();
			// Tooltip and accessible name carry the value even when ellipsised.
			const chip = screen.getByTitle(label);
			expect(chip.getAttribute('aria-label')).toBe(
				`Ausgewählt: ${label}`
			);
		}
	});

	it('shows the prefix for one pick and lets it give way for more', () => {
		const { rerender } = render(
			<RegistrationSelectionChips
				chips={chips().slice(0, 1)}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel=""
			/>
		);
		expect(
			getComputedStyle(screen.getByText('Ausgewählt:')).display
		).not.toBe('none');
		rerender(
			<RegistrationSelectionChips
				chips={chips()}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel=""
			/>
		);
		expect(getComputedStyle(screen.getByText('Ausgewählt:')).display).toBe(
			'none'
		);
	});

	it('shows the topic picture only for a chip that carries one', () => {
		const topic = (icon?: string): RegistrationSelectionChip[] => [
			{ key: 'topic', label: 'Alkohol', icon }
		];
		render(
			<RegistrationSelectionChips
				chips={topic('/topic.svg')}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel=""
			/>
		);
		expect(document.querySelector('img[src="/topic.svg"]')).not.toBeNull();
		cleanup();

		render(
			<RegistrationSelectionChips
				chips={topic()}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel=""
			/>
		);
		expect(screen.getByTitle('Alkohol')).toBeTruthy();
		expect(document.querySelector('img')).toBeNull();
		expect(document.querySelector('.MuiChip-avatar')).toBeNull();
	});

	it('names the chip and announces how to remove it', () => {
		render(
			<RegistrationSelectionChips
				chips={chips()}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel=""
			/>
		);
		const chip = screen.getByRole('button', { name: 'Ausgewählt: 10178' });
		expect(chip.getAttribute('aria-description')).toBe('10178 entfernen');
		expect(chip.getAttribute('aria-keyshortcuts')).toBe('Delete Backspace');
		expect(
			screen
				.getByTitle('Beratungsstelle Westhafen')
				.getAttribute('aria-keyshortcuts')
		).toBeNull();
	});

	it('paints the label with the on-surface token, not the theme ink', () => {
		render(
			<RegistrationSelectionChips
				chips={chips()}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel=""
			/>
		);
		const label = screen.getByText('Allgemeine Sozialberatung');
		const chip = screen.getByTitle('Allgemeine Sozialberatung');
		expect(getComputedStyle(label).color).toBe(
			registrationSelectionChipColors.label
		);
		expect(getComputedStyle(chip).backgroundColor).toBe(
			registrationSelectionChipColors.container
		);
	});

	it.each([
		['footer', 'registration-footer-chips'],
		['header', 'registration-header-chips']
	] as const)('wraps the %s row instead of truncating', (placement, cy) => {
		render(
			<RegistrationSelectionChips
				chips={chips()}
				placement={placement}
				selectedPrefix="Ausgewählt"
				emptyLabel=""
			/>
		);
		const row = document.querySelector(`[data-cy="${cy}"]`) as HTMLElement;
		expect(getComputedStyle(row).flexWrap).toBe('wrap');
	});

	it('removes a pick via its labelled ×, a fixed pick has none', () => {
		const onDelete = vi.fn();
		render(
			<RegistrationSelectionChips
				chips={chips(onDelete)}
				placement="header"
				selectedPrefix=""
				emptyLabel=""
			/>
		);
		fireEvent.click(screen.getByLabelText('10178 entfernen'));
		expect(onDelete).toHaveBeenCalledTimes(1);
		expect(
			screen
				.getByTitle('Beratungsstelle Westhafen')
				.querySelector('.MuiChip-deleteIcon')
		).toBeNull();
		expect(screen.getByTitle('10178').getAttribute('aria-label')).toBe(
			'10178'
		);
	});

	it('footer without picks shows the empty label', () => {
		render(
			<RegistrationSelectionChips
				chips={[]}
				placement="footer"
				selectedPrefix="Ausgewählt"
				emptyLabel="Noch nichts ausgewählt"
			/>
		);
		expect(screen.getByText('Noch nichts ausgewählt')).toBeTruthy();
	});
});
