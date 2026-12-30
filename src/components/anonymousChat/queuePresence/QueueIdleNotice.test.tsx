// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { minutes?: number }) =>
			options?.minutes === undefined ? key : `${key}:${options.minutes}`
	})
}));

const { QueueIdleNotice } = await import('./QueueIdleNotice');

afterEach(() => cleanup());

const props = {
	minutesLeft: 12,
	muted: false,
	onClose: vi.fn(),
	onToggleMute: vi.fn()
};

/* Staging demo, Dec 2026: the waiting page's snackbar asks whether the guest
   is still there, says they are inactive, or that they are back — and can
   switch the sounds off. */
describe('the waiting page’s notice', () => {
	it('asks whether the guest is still there', () => {
		render(<QueueIdleNotice {...props} notice="ping" />);
		expect(screen.getByText('liveChat.queue.idlePing')).toBeTruthy();
	});

	it('says the guest is inactive, with the minutes left', () => {
		render(<QueueIdleNotice {...props} notice="inactive" />);
		expect(screen.getByText('liveChat.queue.idleInactive:12')).toBeTruthy();
	});

	it('says the guest is active again', () => {
		render(<QueueIdleNotice {...props} notice="back" />);
		expect(screen.getByText('liveChat.queue.backActive')).toBeTruthy();
	});

	/* Review on #2956 (11 Dec 2026): the spoken last-minute warning is gone,
	   so the words must be on the page and read out at once. */
	it('warns in words, as an alert, one minute before the access is deleted', () => {
		render(<QueueIdleNotice {...props} notice="lastMinute" />);
		const alert = screen.getByRole('alert');
		expect(alert.textContent).toContain('liveChat.queue.idleLastMinute');
	});

	it('switches the sounds off, and on again', () => {
		const onToggleMute = vi.fn();
		const view = render(
			<QueueIdleNotice
				{...props}
				notice="ping"
				onToggleMute={onToggleMute}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'liveChat.queue.soundOff' })
		);
		expect(onToggleMute).toHaveBeenCalledTimes(1);

		view.rerender(
			<QueueIdleNotice
				{...props}
				notice="ping"
				muted
				onToggleMute={onToggleMute}
			/>
		);
		expect(
			screen.getByRole('button', { name: 'liveChat.queue.soundOn' })
		).toBeTruthy();
	});

	it('is marked, so a touch on it is not taken for the guest coming back', () => {
		const { container } = render(
			<QueueIdleNotice {...props} notice="ping" />
		);
		expect(
			container.querySelector('[data-queue-idle-notice]')
		).not.toBeNull();
	});

	it('says nothing otherwise', () => {
		const { container } = render(
			<QueueIdleNotice {...props} notice={null} />
		);
		expect(container.textContent).toBe('');
	});
});
