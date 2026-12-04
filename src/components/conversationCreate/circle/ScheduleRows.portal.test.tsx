// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { ScheduleRows } from './ScheduleRows';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

afterEach(cleanup);

const value = {
	startDate: '2026-12-03',
	startTime: '10:00',
	duration: 60,
	repeatCount: 1,
	interval: 'WEEKLY' as const,
	modality: 'VIDEO' as const
};

const openMenuOf = (rowLabel: RegExp) => {
	const row = screen
		.getAllByRole('button')
		.find((button) => rowLabel.test(button.textContent ?? ''));
	expect(row).toBeTruthy();
	fireEvent.click(row!);
	return screen.getByRole('listbox');
};

/*
 * Review on #2612: in the invitation dialog the Dauer and Medium menus were
 * portalled to the body, under the dialog's backdrop and outside its focus
 * trap. Inside a modal they now open in the modal's own root.
 */
describe('ScheduleRows menus', () => {
	it('open inside the dialog that holds the rows', () => {
		render(
			<div className="MuiDialog-root" data-testid="dialog">
				<ScheduleRows
					rows={['duration', 'medium']}
					value={value}
					onChange={vi.fn()}
					valuesAreChosen
				/>
			</div>
		);
		const dialog = screen.getByTestId('dialog');
		expect(dialog.contains(openMenuOf(/duration/i))).toBe(true);
	});

	it('open the repetition menu inside the dialog, so an interval can be picked (Dev, 2026-12-03)', () => {
		render(
			<div className="MuiDialog-root" data-testid="dialog">
				<ScheduleRows
					rows={['repeat']}
					value={value}
					onChange={vi.fn()}
					valuesAreChosen
				/>
			</div>
		);
		const dialog = screen.getByTestId('dialog');
		expect(dialog.contains(openMenuOf(/repeat|single/i))).toBe(true);
	});

	it('still open in the body outside a dialog', () => {
		const { container } = render(
			<ScheduleRows
				rows={['duration', 'medium']}
				value={value}
				onChange={vi.fn()}
				valuesAreChosen
			/>
		);
		const menu = openMenuOf(/duration/i);
		expect(container.contains(menu)).toBe(false);
		expect(document.body.contains(menu)).toBe(true);
	});
});

describe('ScheduleRows menus in a real dialog', () => {
	it('open inside the focus-trapped surface and keep the focus', async () => {
		const { Dialog } = await import('@mui/material');
		render(
			<Dialog open>
				<ScheduleRows
					rows={['duration', 'medium']}
					value={value}
					onChange={vi.fn()}
					valuesAreChosen
				/>
			</Dialog>
		);
		const menu = openMenuOf(/duration/i);
		expect(screen.getByRole('dialog').contains(menu)).toBe(true);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(menu.contains(document.activeElement)).toBe(true);
	});
});

/*
 * Review on #2612: the Tag menu holds a calendar, not options, and focus
 * stayed on its trigger; Escape there closed the whole invitation dialog.
 * Focus now moves to the chosen day, and Escape closes only the menu.
 */
describe('ScheduleRows date menu', () => {
	it('takes focus on the chosen day and gives it back on Escape', async () => {
		const outerEscape = vi.fn();
		render(
			<div
				className="MuiDialog-root"
				onKeyDown={(event) => {
					if (event.key === 'Escape') outerEscape();
				}}
			>
				<ScheduleRows
					rows={['date']}
					value={{ ...value, startDate: '2099-12-03' }}
					onChange={vi.fn()}
					valuesAreChosen
				/>
			</div>
		);
		const trigger = screen
			.getAllByRole('button')
			.find((button) => /2099/.test(button.textContent ?? ''))!;
		fireEvent.click(trigger);
		const menu = await screen.findByRole('dialog');
		await vi.waitFor(() =>
			expect(menu.contains(document.activeElement)).toBe(true)
		);
		expect(document.activeElement?.getAttribute('aria-selected')).toBe(
			'true'
		);

		fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(outerEscape).not.toHaveBeenCalled();
		expect(trigger.contains(document.activeElement)).toBe(true);
	});
});
