// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { KnockingPerson } from './callKnockModel';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, values?: Record<string, unknown>) =>
			values
				? `${key}(${Object.entries(values)
						.map(([name, value]) => `${name}=${value}`)
						.join(',')})`
				: key
	})
}));

const { CallKnockNotice } = await import('./CallKnockNotice');

afterEach(cleanup);

const NOW = new Date(2026, 11, 8, 14, 0).getTime();

const person = (over: Partial<KnockingPerson> = {}): KnockingPerson => ({
	id: 7,
	name: 'sonnenblume-27',
	medium: 'VIDEO',
	requestedAt: new Date(NOW - 20_000).toISOString(),
	...over
});

const setup = (
	people: KnockingPerson[] = [person()],
	declinePreference = { message: '', choice: 0 as const, emergency: false },
	blockSupported = false
) => {
	const onDecline = vi.fn();
	const onMute = vi.fn();
	const onNudge = vi.fn();
	render(
		<CallKnockNotice
			people={people}
			nowMs={NOW}
			onAdmit={vi.fn()}
			onAdmitAll={vi.fn()}
			onDecline={onDecline}
			onMute={onMute}
			onNudge={onNudge}
			declinePreference={declinePreference}
			emergencyNote
			blockSupported={blockSupported}
		/>
	);
	return { onDecline, onMute, onNudge };
};

describe('B14: the counsellor decides how to turn a knock down (Frank, 8 Dec 2026)', () => {
	it('"Ton aus" silences this knock at once; the notice stays', async () => {
		const { onMute, onDecline } = setup();
		await userEvent.click(
			screen.getByRole('button', { name: 'calls.knock.mute' })
		);
		expect(onMute).toHaveBeenCalledWith(7);
		expect(onDecline).not.toHaveBeenCalled();
		expect(screen.getByTestId('call-knock-notice')).toBeTruthy();
	});

	it('a muted person gets no reminder after a minute', () => {
		const { onNudge } = setup([
			person({
				muted: true,
				requestedAt: new Date(NOW - 90_000).toISOString()
			})
		]);
		expect(onNudge).not.toHaveBeenCalled();
	});

	it('"Ablehnen" opens the decline area first: nothing is sent by one click', async () => {
		const { onDecline } = setup();
		await userEvent.click(screen.getByTestId('call-knock-decline'));

		expect(onDecline).not.toHaveBeenCalled();
		const message = screen.getByRole('textbox', {
			name: 'calls.knock.messageLabel'
		});
		expect(message.getAttribute('placeholder')).toBe(
			'calls.knock.messagePlaceholder'
		);
		expect(screen.getByTestId('call-knock-quiet-value').textContent).toBe(
			'calls.knock.quietOff'
		);
	});

	it('a plain dismissal: "Aus" and no text decline without a block or message', async () => {
		const { onDecline } = setup();
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		await userEvent.click(screen.getByTestId('call-knock-decline-confirm'));

		expect(onDecline).toHaveBeenCalledWith(7, {
			message: '',
			choice: 0,
			emergency: false
		});
	});

	it('starts from the last text and minutes, and + / − step through the list', async () => {
		const { onDecline } = setup([person()], {
			message: 'Bin in 10 Minuten da',
			choice: 10,
			emergency: false
		} as never);
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		expect(
			(
				screen.getByRole('textbox', {
					name: 'calls.knock.messageLabel'
				}) as HTMLTextAreaElement
			).value
		).toBe('Bin in 10 Minuten da');

		await userEvent.click(
			screen.getByRole('button', { name: 'calls.knock.quietMore' })
		);
		await userEvent.click(
			screen.getByRole('button', { name: 'calls.knock.quietMore' })
		);
		expect(screen.getByTestId('call-knock-quiet-value').textContent).toBe(
			'calls.knock.quietMinutes(count=30)'
		);
		await userEvent.click(screen.getByTestId('call-knock-decline-confirm'));

		expect(onDecline).toHaveBeenCalledWith(7, {
			message: 'Bin in 10 Minuten da',
			choice: 30,
			emergency: false
		});
	});

	it('the list offers "heute nicht mehr", and a typed number is minutes', async () => {
		const { onDecline } = setup();
		await userEvent.click(screen.getByTestId('call-knock-decline'));

		await userEvent.click(screen.getByTestId('call-knock-quiet-value'));
		expect(
			screen.getByRole('option', { name: 'calls.knock.quietToday' })
		).toBeTruthy();
		await userEvent.type(
			screen.getByRole('spinbutton', { name: 'calls.knock.quietCustom' }),
			'20{Enter}'
		);
		expect(screen.getByTestId('call-knock-quiet-value').textContent).toBe(
			'calls.knock.quietMinutes(count=20)'
		);
		await userEvent.click(screen.getByTestId('call-knock-decline-confirm'));

		expect(onDecline).toHaveBeenCalledWith(7, {
			message: '',
			choice: 20,
			emergency: false
		});
	});

	it('shows until when a blocked person is silenced', () => {
		setup([person({ blockedUntil: '14:30' })]);
		expect(screen.getByTestId('call-knock-waiting').textContent).toBe(
			'calls.knock.blockedUntil(time=14:30)'
		);
	});

	it('the emergency note is a box under the message, never ticked by default; ticked, it goes along', async () => {
		const { onDecline } = setup();
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		const box = screen.getByRole('checkbox', {
			name: 'calls.knock.emergency'
		}) as HTMLInputElement;
		expect(box.checked).toBe(false);

		await userEvent.click(box);
		await userEvent.click(screen.getByTestId('call-knock-decline-confirm'));

		expect(onDecline).toHaveBeenCalledWith(7, {
			message: '',
			choice: 0,
			emergency: true
		});
	});

	it('says honestly what the minutes do: silent only, until the server can block knocks', async () => {
		setup();
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		expect(screen.getByText('calls.knock.quietHintSilent')).toBeTruthy();
		cleanup();

		setup([person()], undefined, true);
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		expect(screen.getByText('calls.knock.quietHint')).toBeTruthy();
	});

	it('offers the emergency note only towards advice seekers', async () => {
		cleanup();
		render(
			<CallKnockNotice
				people={[person()]}
				nowMs={NOW}
				onAdmit={vi.fn()}
				onAdmitAll={vi.fn()}
				onDecline={vi.fn()}
				onNudge={vi.fn()}
				declinePreference={{ message: '', choice: 0, emergency: true }}
			/>
		);
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		expect(
			screen.queryByRole('checkbox', { name: 'calls.knock.emergency' })
		).toBeNull();
	});

	it('"Ton aus" taken back: the reminder tone comes back', () => {
		const props = {
			nowMs: NOW,
			onAdmit: vi.fn(),
			onAdmitAll: vi.fn(),
			onDecline: vi.fn()
		};
		const onNudge = vi.fn();
		const longWait = new Date(NOW - 90_000).toISOString();
		const { rerender } = render(
			<CallKnockNotice
				{...props}
				onNudge={onNudge}
				people={[person({ requestedAt: longWait, muted: true })]}
			/>
		);
		expect(onNudge).not.toHaveBeenCalled();
		rerender(
			<CallKnockNotice
				{...props}
				onNudge={onNudge}
				people={[person({ requestedAt: longWait, muted: false })]}
			/>
		);
		expect(onNudge).toHaveBeenCalledTimes(1);
	});

	it('"Abbrechen" closes the area and gives the focus back to "Ablehnen"', async () => {
		setup();
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		await userEvent.click(screen.getByTestId('call-knock-decline-cancel'));
		expect(screen.queryByTestId('call-knock-decline-area')).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByTestId('call-knock-decline')
		);
	});

	it('somebody else knocks while the area is open: it says why the area closed, and the focus lands on "Ablehnen"', async () => {
		const props = {
			nowMs: NOW,
			onAdmit: vi.fn(),
			onAdmitAll: vi.fn(),
			onDecline: vi.fn(),
			onNudge: vi.fn()
		};
		const { rerender } = render(
			<CallKnockNotice
				{...props}
				people={[person()]}
				declinePreference={{ message: '', choice: 0, emergency: false }}
			/>
		);
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		await userEvent.type(
			screen.getByRole('textbox', { name: 'calls.knock.messageLabel' }),
			'Bin gleich da'
		);
		// The host offers no message once two people knock.
		rerender(
			<CallKnockNotice
				{...props}
				people={[person(), person({ id: 8, name: 'koala-3' })]}
			/>
		);
		expect(screen.queryByTestId('call-knock-decline-area')).toBeNull();
		// Announced: the status region was there before, only its text changes.
		expect(screen.getByRole('status').textContent).toBe(
			'calls.knock.declineAreaGone'
		);
		expect(document.activeElement).toBe(
			screen.getByTestId('call-knock-decline')
		);
	});

	it('the area closes while the counsellor types elsewhere: the focus stays where it is', async () => {
		const props = {
			nowMs: NOW,
			onAdmit: vi.fn(),
			onAdmitAll: vi.fn(),
			onDecline: vi.fn(),
			onNudge: vi.fn()
		};
		const notice = (extra: object) => (
			<>
				<textarea aria-label="Chat" />
				<CallKnockNotice {...props} {...extra} />
			</>
		);
		const { rerender } = render(
			notice({
				people: [person()],
				declinePreference: { message: '', choice: 0, emergency: false }
			})
		);
		// The status region is there before anything is said.
		expect(screen.getByRole('status').textContent).toBe('');
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		const chat = screen.getByRole('textbox', { name: 'Chat' });
		await userEvent.click(chat);
		rerender(
			notice({ people: [person(), person({ id: 8, name: 'koala-3' })] })
		);
		expect(screen.queryByTestId('call-knock-decline-area')).toBeNull();
		expect(document.activeElement).toBe(chat);
	});
});
