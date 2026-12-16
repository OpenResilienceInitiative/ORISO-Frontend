// @vitest-environment oriso-jsdom
/**
 * FE#513 — the "+" add affordance must never render as a dead decorative
 * element: it is either an interactive button or a real disabled button with
 * an honest tooltip/label.
 */
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ChatroomMainInteractionIcon } from './ChatroomMainInteractionIcon';

describe('ChatroomMainInteractionIcon', () => {
	afterEach(cleanup);

	it('renders an interactive add button when a click handler is provided', () => {
		const onAddClick = vi.fn();
		render(
			<ChatroomMainInteractionIcon
				type="nearby"
				showAddIcon
				addLabel="Supervisor verwalten"
				onAddClick={onAddClick}
			/>
		);
		const button = screen.getByRole('button', {
			name: 'Supervisor verwalten'
		});
		expect(button.hasAttribute('disabled')).toBe(false);
		fireEvent.click(button);
		expect(onAddClick).toHaveBeenCalledTimes(1);
	});

	it('anchors the interactive add button for product tours, but not the disabled one', () => {
		const { rerender } = render(
			<ChatroomMainInteractionIcon
				type="nearby"
				showAddIcon
				addLabel="Supervisor verwalten"
				onAddClick={vi.fn()}
			/>
		);
		expect(
			screen
				.getByRole('button', { name: 'Supervisor verwalten' })
				.getAttribute('data-tour-target')
		).toBe('session-supervisor-add');

		rerender(
			<ChatroomMainInteractionIcon
				type="nearby"
				showAddIcon
				addLabel="Supervisor verwalten"
			/>
		);
		expect(
			screen
				.getByRole('button', { name: 'Supervisor verwalten' })
				.hasAttribute('data-tour-target')
		).toBe(false);
	});

	it('anchors case handover inside the plus button when that action is available', () => {
		const { container } = render(
			<ChatroomMainInteractionIcon
				type="nearby"
				showAddIcon
				addLabel="Hinzufügen oder übergeben"
				handoverAvailable
				onAddClick={vi.fn()}
			/>
		);
		const plus = screen.getByRole('button', {
			name: 'Hinzufügen oder übergeben'
		});
		const handover = container.querySelector(
			'[data-tour-target="case-handover-offer-trigger"]'
		);
		expect(handover).not.toBeNull();
		expect(plus.contains(handover)).toBe(true);
		expect(plus.getAttribute('data-tour-target')).toBe(
			'session-supervisor-add'
		);
	});

	it('renders a disabled button with an honest tooltip when no handler is provided', () => {
		render(
			<ChatroomMainInteractionIcon
				type="nearby"
				showAddIcon
				addLabel="Supervision wird vom Beratungsteam verwaltet"
			/>
		);
		const button = screen.getByRole('button', {
			name: 'Supervision wird vom Beratungsteam verwaltet'
		});
		expect(button.hasAttribute('disabled')).toBe(true);
		expect(button.getAttribute('title')).toBe(
			'Supervision wird vom Beratungsteam verwaltet'
		);
	});

	it('renders no add affordance at all when showAddIcon is false', () => {
		render(<ChatroomMainInteractionIcon type="nearby" />);
		expect(screen.queryByRole('button')).toBeNull();
	});

	it('keeps the active look while pending and ignores clicks', () => {
		const onAddClick = vi.fn();
		render(
			<ChatroomMainInteractionIcon
				type="nearby"
				showAddIcon
				addPending
				addLabel="Supervisor verwalten"
				onAddClick={onAddClick}
			/>
		);
		const button = screen.getByRole('button', {
			name: 'Supervisor verwalten'
		});
		expect(button.getAttribute('aria-disabled')).toBe('true');
		expect(button.getAttribute('aria-busy')).toBe('true');
		expect(button.className).not.toContain('--disabled');
		fireEvent.click(button);
		expect(onAddClick).not.toHaveBeenCalled();
	});
});
