// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { CallShareGuests } from './CallShareGuests';

/* This project has no jest-dom matchers, so read the DOM directly. */

const otter = { matrixUserId: '@otter:x', name: 'Blauer Otter' };
const nameless = { matrixUserId: '@anon:x', name: null };

afterEach(cleanup);

it('draws nothing while the call has no guests', () => {
	const { container } = render(
		<CallShareGuests guests={[]} onRemove={vi.fn()} />
	);
	expect(container.innerHTML).toBe('');
});

it('lists every guest with a remove button named after them', () => {
	render(<CallShareGuests guests={[otter, nameless]} onRemove={vi.fn()} />);

	expect(screen.getByText('Blauer Otter')).toBeTruthy();
	expect(screen.getByText('calls.share.guests.unnamed')).toBeTruthy();
	expect(
		screen.getAllByRole('button', {
			name: 'calls.share.guests.removeNamed'
		})
	).toHaveLength(2);
});

it('asks before removing, and cancel removes nobody', async () => {
	const onRemove = vi.fn();
	render(<CallShareGuests guests={[otter]} onRemove={onRemove} />);

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
	expect(
		screen.getByRole('group', { name: 'calls.share.guests.confirm' })
	).toBeTruthy();
	expect(onRemove).not.toHaveBeenCalled();

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.cancel' })
	);
	expect(onRemove).not.toHaveBeenCalled();
	expect(screen.queryByRole('group')).toBeNull();
});

it('removes the guest on confirmation and says so', async () => {
	const onRemove = vi.fn().mockResolvedValue(undefined);
	const { rerender } = render(
		<CallShareGuests guests={[otter]} onRemove={onRemove} />
	);

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.remove' })
	);

	expect(onRemove).toHaveBeenCalledWith(otter);
	expect((await screen.findByRole('status')).textContent).toBe(
		'calls.share.guests.removed'
	);

	// The room reports the guest gone: the message stays, the row goes.
	rerender(<CallShareGuests guests={[]} onRemove={onRemove} />);
	expect(screen.queryByText('Blauer Otter')).toBeNull();
	expect(screen.getByRole('status').textContent).toBe(
		'calls.share.guests.removed'
	);
});

it('keeps the guest and says so when the server removed nobody', async () => {
	const onRemove = vi.fn().mockRejectedValue(new Error('NO_MATCH'));
	render(<CallShareGuests guests={[otter]} onRemove={onRemove} />);

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.remove' })
	);

	expect((await screen.findByRole('status')).textContent).toBe(
		'calls.share.guests.failed'
	);
	expect(screen.getByText('Blauer Otter')).toBeTruthy();
	// Back to the plain row, so the counsellor can try again.
	expect(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	).toBeTruthy();
});

it('sends one request however often the button is pressed', async () => {
	let finish: () => void = () => undefined;
	const onRemove = vi.fn(
		() => new Promise<void>((resolve) => (finish = resolve))
	);
	render(<CallShareGuests guests={[otter]} onRemove={onRemove} />);

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
	const confirm = screen.getByRole('button', {
		name: 'calls.share.guests.remove'
	});
	await userEvent.click(confirm);
	const busy = screen.getByRole('button', {
		name: 'calls.share.guests.removing'
	}) as HTMLButtonElement;
	expect(busy.disabled).toBe(true);
	await userEvent.click(busy);

	expect(onRemove).toHaveBeenCalledTimes(1);
	finish();
	await screen.findByText('calls.share.guests.removed');
});

/* Review of #3057: closing the question must not drop keyboard focus. */
it('returns focus to that guest\'s button after "Abbrechen"', async () => {
	render(<CallShareGuests guests={[otter, nameless]} onRemove={vi.fn()} />);
	const [, second] = screen.getAllByRole('button', {
		name: 'calls.share.guests.removeNamed'
	});

	await userEvent.click(second);
	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.cancel' })
	);

	expect(document.activeElement).toBe(
		screen.getAllByRole('button', {
			name: 'calls.share.guests.removeNamed'
		})[1]
	);
});

it("returns focus to that guest's button when removing failed", async () => {
	const onRemove = vi.fn().mockRejectedValue(new Error('NO_MATCH'));
	render(<CallShareGuests guests={[otter]} onRemove={onRemove} />);

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.remove' })
	);
	await screen.findByText('calls.share.guests.failed');

	expect(document.activeElement).toBe(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
});

it('moves focus to the status line after a removal, and keeps it when the row goes', async () => {
	const onRemove = vi.fn().mockResolvedValue(undefined);
	const { rerender } = render(
		<CallShareGuests guests={[otter]} onRemove={onRemove} />
	);

	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.removeNamed' })
	);
	await userEvent.click(
		screen.getByRole('button', { name: 'calls.share.guests.remove' })
	);
	const status = await screen.findByRole('status');
	await screen.findByText('calls.share.guests.removed');
	expect(document.activeElement).toBe(status);

	rerender(<CallShareGuests guests={[]} onRemove={onRemove} />);
	expect(document.activeElement).toBe(screen.getByRole('status'));
});

/* Review of #3057: the guest leaves while the question is open. */
it('drops the open question with its guest, and does not reopen it when they return', async () => {
	const onRemove = vi.fn();
	const { rerender } = render(
		<CallShareGuests guests={[otter, nameless]} onRemove={onRemove} />
	);
	await userEvent.click(
		screen.getAllByRole('button', {
			name: 'calls.share.guests.removeNamed'
		})[0]
	);
	expect(screen.getByRole('group')).toBeTruthy();

	rerender(<CallShareGuests guests={[nameless]} onRemove={onRemove} />);
	expect(screen.queryByRole('group')).toBeNull();

	rerender(
		<CallShareGuests guests={[otter, nameless]} onRemove={onRemove} />
	);
	expect(screen.queryByRole('group')).toBeNull();
	expect(onRemove).not.toHaveBeenCalled();
});
