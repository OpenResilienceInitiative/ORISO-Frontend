// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { StandingAccessPreference } from './StandingAccessPreference';
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
afterEach(cleanup);
/* Product owner, 2 Dec 2026: "always ask" means every handover waits for the
   advice seeker's own yes. Turning it on asks first. */
const switchOn = async () => {
	fireEvent.click(screen.getByRole('switch'));
	fireEvent.click(
		within(screen.getByRole('dialog')).getByRole('button', {
			name: 'caseHandover.alwaysAskConfirm.confirm'
		})
	);
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};
it('asks before turning "always ask" on and keeps it off when cancelled', async () => {
	const save = vi.fn(async (value: boolean) => value);
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={false}
			onSave={save}
		/>
	);
	const toggle = screen.getByRole('switch');
	fireEvent.click(toggle);
	const dialog = screen.getByRole('dialog', {
		name: /caseHandover\.alwaysAskConfirm\.title/
	});
	expect(
		within(dialog).getByText('caseHandover.alwaysAskConfirm.description')
	).toBeTruthy();
	expect(save).not.toHaveBeenCalled();
	fireEvent.click(within(dialog).getByRole('button', { name: 'app.cancel' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(save).not.toHaveBeenCalled();
	expect(toggle.matches(':checked')).toBe(false);
});
it('saves "always ask" only after the confirmation', async () => {
	const save = vi.fn(async (value: boolean) => value);
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={false}
			onSave={save}
		/>
	);
	await switchOn();
	expect(save).toHaveBeenCalledWith(true);
	await screen.findByRole('status');
});
it('does not ask again while the confirmed change is still saving', async () => {
	const save = vi.fn(() => new Promise<boolean>(() => undefined));
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={false}
			onSave={save}
		/>
	);
	await switchOn();
	fireEvent.click(screen.getByRole('switch'));
	expect(screen.queryByRole('dialog')).toBeNull();
	expect(save).toHaveBeenCalledOnce();
});
it('turns "always ask" off without asking', async () => {
	const save = vi.fn(async (value: boolean) => value);
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={true}
			onSave={save}
		/>
	);
	fireEvent.click(screen.getByRole('switch'));
	expect(screen.queryByRole('dialog')).toBeNull();
	expect(save).toHaveBeenCalledWith(false);
	await screen.findByRole('status');
});
it('keeps the saved value until readback confirms the new conversation preference', async () => {
	let complete!: (saved: boolean) => void;
	const save = vi.fn(
		() =>
			new Promise<boolean>((resolve) => {
				complete = resolve;
			})
	);
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={false}
			onSave={save}
		/>
	);
	await switchOn();
	expect(save).toHaveBeenCalledWith(true);
	expect(screen.getByRole('switch').matches(':checked')).toBe(false);
	expect(screen.getByRole('switch').matches(':disabled')).toBe(true);
	await act(async () => complete(true));
	expect(screen.getByRole('switch').matches(':checked')).toBe(true);
	expect(screen.getByRole('status').textContent).toBe(
		'caseHandover.standingPreference.saved'
	);
});
it('does not claim success when saving fails and allows retry', async () => {
	const save = vi
		.fn()
		.mockRejectedValueOnce(new Error('offline'))
		.mockResolvedValue(true);
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={false}
			onSave={save}
		/>
	);
	await switchOn();
	await screen.findByRole('alert');
	expect(screen.getByRole('switch').matches(':checked')).toBe(false);
	await switchOn();
	await screen.findByRole('status');
	expect(screen.getByRole('switch').matches(':checked')).toBe(true);
});
it('reports rejected readback instead of a fabricated saved preference', async () => {
	const completed = vi.fn();
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={false}
			onSave={async () => false}
			onSaved={completed}
		/>
	);
	await switchOn();
	await screen.findByRole('alert');
	expect(screen.getByRole('switch').matches(':checked')).toBe(false);
	expect(completed).not.toHaveBeenCalled();
});
it('does not apply a previous conversation save to a newly displayed conversation', async () => {
	let complete!: (saved: boolean) => void;
	const completed = vi.fn();
	const save = () =>
		new Promise<boolean>((resolve) => {
			complete = resolve;
		});
	const view = render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={false}
			onSave={save}
			onSaved={completed}
		/>
	);
	await switchOn();
	view.rerender(
		<StandingAccessPreference
			conversationId="two"
			alwaysAsk={false}
			onSave={save}
			onSaved={completed}
		/>
	);
	await act(async () => complete(true));
	expect(screen.getByRole('switch').matches(':checked')).toBe(false);
	expect(screen.queryByRole('status')).toBeNull();
	expect(completed).not.toHaveBeenCalled();
});
it('reading a persisted preference does not save or approve an individual request', () => {
	const save = vi.fn();
	render(
		<StandingAccessPreference
			conversationId="one"
			alwaysAsk={true}
			onSave={save}
		/>
	);
	expect(screen.getByRole('switch').matches(':checked')).toBe(true);
	expect(save).not.toHaveBeenCalled();
});
it('still reports successful readback when the caller reloads the persisted input', async () => {
	const completed = vi.fn();
	const Host = () => {
		const [value, setValue] = React.useState(false);
		return (
			<StandingAccessPreference
				conversationId="one"
				alwaysAsk={value}
				onSave={async (requested) => {
					setValue(requested);
					return requested;
				}}
				onSaved={completed}
			/>
		);
	};
	render(<Host />);
	await switchOn();
	await screen.findByRole('status');
	expect(completed).toHaveBeenCalledWith(true);
});
