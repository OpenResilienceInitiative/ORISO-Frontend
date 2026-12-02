// @vitest-environment oriso-jsdom
/**
 * Global DND control — presentational contract: shows the options and reports
 * the chosen one; renders the active-until state when DND is set.
 */
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DoNotDisturbControlView } from './DoNotDisturbControl';
import { selectedDndOption } from './dndHelpers';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, opts?: Record<string, unknown>) =>
			opts && 'time' in opts ? `${key}:${opts.time}` : key
	})
}));

vi.mock('../../headline/Headline', () => ({
	Headline: ({ text }: { text: string }) => <h5>{text}</h5>
}));
vi.mock('../../text/Text', () => ({
	Text: ({ text }: { text: string }) => <p>{text}</p>
}));

describe('DoNotDisturbControlView', () => {
	afterEach(cleanup);

	it('renders all four options and reports the selected one', () => {
		const onSelect = vi.fn();
		render(<DoNotDisturbControlView dndUntil={null} onSelect={onSelect} />);

		['off', '1h', '8h', 'tomorrow'].forEach((option) =>
			expect(
				screen.getByText(`profile.notifications.dnd.option.${option}`)
			).toBeTruthy()
		);

		fireEvent.click(
			screen.getByText('profile.notifications.dnd.option.8h')
		);
		expect(onSelect).toHaveBeenCalledWith('8h');
	});

	it('shows the description when DND is off', () => {
		render(<DoNotDisturbControlView dndUntil={null} onSelect={vi.fn()} />);
		expect(
			screen.getByText('profile.notifications.dnd.description')
		).toBeTruthy();
	});

	it('shows the active-until line when DND is set in the future', () => {
		const future = new Date(Date.now() + 3600_000).toISOString();
		render(
			<DoNotDisturbControlView dndUntil={future} onSelect={vi.fn()} />
		);
		expect(
			screen.getByText(/profile\.notifications\.dnd\.activeUntil:/)
		).toBeTruthy();
	});

	// W11 / L-W1 (Dev flow test, 1 Dec 2026): the four options were bare
	// browser buttons and none was marked as chosen.
	it('marks "off" as the pressed option while DND is off', () => {
		render(<DoNotDisturbControlView dndUntil={null} onSelect={vi.fn()} />);
		const pressed = screen
			.getAllByRole('button')
			.filter((b) => b.getAttribute('aria-pressed') === 'true');
		expect(pressed.map((b) => b.textContent)).toEqual([
			'profile.notifications.dnd.option.off'
		]);
	});

	it('marks the chosen duration as pressed while DND is active', () => {
		const future = new Date(Date.now() + 8 * 3600_000).toISOString();
		render(
			<DoNotDisturbControlView
				dndUntil={future}
				choice={{ option: '8h', until: future }}
				onSelect={vi.fn()}
			/>
		);
		expect(
			screen
				.getByRole('button', {
					name: 'profile.notifications.dnd.option.8h'
				})
				.getAttribute('aria-pressed')
		).toBe('true');
		expect(
			screen
				.getByRole('button', {
					name: 'profile.notifications.dnd.option.off'
				})
				.getAttribute('aria-pressed')
		).toBe('false');
	});

	it('renders the options as the profile pills, not bare buttons', () => {
		const { container } = render(
			<DoNotDisturbControlView dndUntil={null} onSelect={vi.fn()} />
		);
		expect(
			container.querySelectorAll('.timelineSettings__pill').length
		).toBe(4);
	});
});

describe('selectedDndOption', () => {
	const now = new Date(2026, 11, 1, 14, 0, 0);

	it('is "off" without an active DND', () => {
		expect(selectedDndOption(null, now)).toBe('off');
		expect(
			selectedDndOption(new Date(2026, 11, 1, 13).toISOString(), now)
		).toBe('off');
	});

	it('keeps the option chosen on this device for the same end time', () => {
		const until = new Date(2026, 11, 1, 14, 30).toISOString();
		expect(selectedDndOption(until, now, { option: '8h', until })).toBe(
			'8h'
		);
	});

	it('recognises "until tomorrow morning" by its 08:00 end', () => {
		expect(
			selectedDndOption(new Date(2026, 11, 2, 8).toISOString(), now)
		).toBe('tomorrow');
	});

	it('falls back to the duration that still fits', () => {
		expect(
			selectedDndOption(new Date(2026, 11, 1, 14, 45).toISOString(), now)
		).toBe('1h');
		expect(
			selectedDndOption(new Date(2026, 11, 1, 21).toISOString(), now)
		).toBe('8h');
	});
});
