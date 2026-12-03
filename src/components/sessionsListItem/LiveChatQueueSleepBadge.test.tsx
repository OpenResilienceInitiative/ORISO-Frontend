// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { time?: string }) =>
			options?.time ? `${key}:${options.time}` : key
	})
}));

const { LiveChatQueueSleepBadge } = await import('./LiveChatQueueSleepBadge');

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('a waiting live-chat guest on the counsellor’s queue card', () => {
	it('shows nothing while the guest is awake', () => {
		const { container } = render(
			<LiveChatQueueSleepBadge
				presence={{ asleep: false, secondsUntilRemoved: 880 }}
			/>
		);
		expect(container.textContent).toBe('');
	});

	it('shows nothing for an entry without presence', () => {
		const { container } = render(<LiveChatQueueSleepBadge />);
		expect(container.textContent).toBe('');
	});

	it('shows a sleeping guest with the time the place is still held, counting down', () => {
		vi.useFakeTimers();
		render(
			<LiveChatQueueSleepBadge
				presence={{ asleep: true, secondsUntilRemoved: 754 }}
			/>
		);
		const badge = screen.getByText(/liveChat.queue.asleep/);
		expect(badge.textContent).toContain('liveChat.queue.asleep:12:34');
		act(() => {
			vi.advanceTimersByTime(2000);
		});
		expect(badge.textContent).toContain('liveChat.queue.asleep:12:32');
	});

	it('does not announce every second to screen readers', () => {
		const { container } = render(
			<LiveChatQueueSleepBadge
				presence={{ asleep: true, secondsUntilRemoved: 600 }}
			/>
		);
		expect(container.querySelector('output')).toBeNull();
		expect(container.querySelector('[aria-live="polite"]')).toBeNull();
		expect(container.querySelector('[role="status"]')).toBeNull();
	});
});
