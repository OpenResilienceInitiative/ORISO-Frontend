// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CallEntryRoom } from './CallEntryRoom';
import type { CallEntryRoomProps } from './CallEntryRoom';
import type { CallEntryIdentityProps } from './CallEntryIdentity';
import { FIRST_SEGMENT_LEVEL } from './MicLevelMeter';
import { generatePassword } from '../../../utils/pseudonymGenerator';

/* The gate of the guest entry room (Dev, 2026-12-03): what it waits for and
   what a press on it while closed points at. */

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { items?: string }) =>
			options?.items ? `${key}:${options.items}` : key,
		i18n: { resolvedLanguage: 'de' }
	})
}));
vi.mock('../../anonymousChat/entryRoom/EntryRoomShell', () => ({
	EntryRoomShell: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	)
}));
vi.mock('../WaitingRoomBar', () => ({
	WaitingRoomBar: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	)
}));
vi.mock('../../app/registrationLoader/HandoverGateButton', () => ({
	HandoverGateButton: ({
		state,
		status,
		onClosedPress
	}: {
		state: string;
		status: string;
		onClosedPress?: () => void;
	}) => (
		<span data-testid="gate" data-state={state} onClick={onClosedPress}>
			{status}
		</span>
	)
}));
vi.mock('../WaitingRoomConsent', () => ({
	useWaitingRoomConsent: () => ({ check: () => true }),
	WaitingRoomConsentPanel: () => null
}));
vi.mock('../useConsentSentences', () => ({
	useConsentSentences: () => ({ platformHtml: '' })
}));
const availability = vi.hoisted(() => ({
	current: { checked: true, isAvailable: true, failed: false }
}));
vi.mock('../../registration/accountData/useUsernameAvailability', () => ({
	useUsernameAvailability: () => availability.current
}));
vi.mock('./VideoCheck', () => ({ VideoCheck: () => null }));
vi.mock('./VoiceCheck', () => ({ VoiceCheck: () => null }));
vi.mock('./DevicePicker', () => ({ DevicePicker: () => null }));
vi.mock('./SpeakerTest', () => ({ SpeakerTest: () => null }));
vi.mock('./CallEntryIdentity', () => ({
	CallEntryIdentity: ({
		password,
		onPasswordChange,
		passwordAttention,
		suggestAttention,
		suggestTarget,
		pulseTarget
	}: CallEntryIdentityProps) => (
		<input
			aria-label="Passwort"
			value={password}
			onChange={(event) => onPasswordChange(event.target.value)}
			data-target={suggestTarget ?? 'all'}
			data-pulse={pulseTarget ?? suggestTarget ?? 'all'}
			data-attention={String(Boolean(passwordAttention))}
			data-suggest={String(suggestAttention ?? 0)}
		/>
	)
}));

const room = (props: Partial<CallEntryRoomProps>) => (
	<CallEntryRoom
		{...({
			modality: 'video',
			devices: { camera: [], microphone: [], speaker: [] },
			micLevel: 0,
			onJoin: () => undefined,
			...props
		} as unknown as CallEntryRoomProps)}
	/>
);
const gate = () => screen.getByTestId('gate');
const password = () => screen.getByLabelText<HTMLInputElement>('Passwort');

const resetAvailability = () => {
	availability.current = { checked: true, isAvailable: true, failed: false };
};

describe('the call entry gate', () => {
	afterEach(() => {
		cleanup();
		resetAvailability();
	});

	it('counts the microphone as heard as soon as the meter lights up', () => {
		const strong = generatePassword();
		const { rerender } = render(
			room({ initialPassword: strong, micLevel: 0 })
		);
		expect(gate().textContent).toContain('missingMicrophone');

		rerender(
			room({ initialPassword: strong, micLevel: FIRST_SEGMENT_LEVEL })
		);

		expect(gate().dataset.state).toBe('ready');
	});

	it('fills the password of a guest without an account', () => {
		render(room({ prefillPassword: true }));

		expect(password().value).not.toBe('');
		expect(gate().textContent).not.toContain('missingPassword');
	});

	it('leaves the password of a new account to the person', () => {
		render(room({}));

		expect(password().value).toBe('');
	});

	it('points at the password once the closed gate is pressed', () => {
		render(room({ initialMicOn: false }));
		expect(password().dataset.attention).toBe('false');

		fireEvent.click(gate());

		expect(password().dataset.attention).toBe('true');
	});

	it('pulses "Alle 3" again with every press while the password is missing', () => {
		render(room({ initialMicOn: false }));
		expect(password().dataset.suggest).toBe('0');

		fireEvent.click(gate());
		expect(password().dataset.suggest).toBe('1');
		fireEvent.click(gate());
		expect(password().dataset.suggest).toBe('2');
	});

	it('points at "Passwort" when the User-ID is there, so it is not replaced', () => {
		render(room({ initialMicOn: false }));

		fireEvent.click(gate());

		expect(password().dataset.target).toBe('password');
	});

	it.each([
		[
			'still being checked',
			{ checked: false, isAvailable: true, failed: false }
		],
		[
			'not confirmed (check failed)',
			{ checked: false, isAvailable: true, failed: true }
		]
	])(
		'points at "Passwort" while a typed User-ID is %s, so it is not replaced',
		(_, state) => {
			availability.current = state;
			render(room({ initialMicOn: false }));
			fireEvent.click(gate());
			expect(password().dataset.target).toBe('password');
		}
	);

	it('points at "Passwort" when the typed User-ID is taken and the password is missing: the User-ID stays', () => {
		availability.current = {
			checked: true,
			isAvailable: false,
			failed: false
		};
		render(room({ initialMicOn: false }));
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('password');
	});

	it('offers a new User-ID for a taken one only when the password is fine', () => {
		availability.current = {
			checked: true,
			isAvailable: false,
			failed: false
		};
		render(
			room({ initialMicOn: false, initialPassword: generatePassword() })
		);
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('username');
	});

	it('points at the User-ID alone when the password is fine, so it is not replaced', () => {
		render(
			room({
				initialMicOn: false,
				initialUsername: '',
				initialPassword: generatePassword()
			})
		);
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('username');
	});

	it('points at the User-ID when its check failed and the password is fine', () => {
		availability.current = {
			checked: false,
			isAvailable: true,
			failed: true
		};
		render(
			room({ initialMicOn: false, initialPassword: generatePassword() })
		);
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('username');
		expect(password().dataset.suggest).toBe('1');
	});

	it('points at nothing while only the User-ID check is still running', () => {
		availability.current = {
			checked: false,
			isAvailable: true,
			failed: false
		};
		render(
			room({
				initialMicOn: false,
				initialPassword: generatePassword()
			})
		);
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('none');
	});

	it('forgets the presses once the account is complete, so typing again neither scrolls nor pulses', () => {
		render(room({ initialMicOn: false }));
		fireEvent.click(gate());
		expect(password().dataset.suggest).toBe('1');

		fireEvent.change(password(), { target: { value: generatePassword() } });
		fireEvent.change(password(), { target: { value: '' } });

		expect(password().dataset.suggest).toBe('0');
	});

	it('replaces no typed password: a weak one with an empty User-ID points at the User-ID', () => {
		render(
			room({
				initialMicOn: false,
				initialUsername: '',
				initialPassword: 'abc'
			})
		);
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('username');
	});

	it('points at nothing when a typed but weak password is all that is missing', () => {
		render(room({ initialMicOn: false, initialPassword: 'abc' }));
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('none');
	});

	it('points at nothing when a typed but too short User-ID is all that is missing', () => {
		render(
			room({
				initialMicOn: false,
				initialUsername: 'ab',
				initialPassword: generatePassword()
			})
		);
		fireEvent.click(gate());
		expect(password().dataset.target).toBe('none');
	});

	it('starts no pulse later while typing, also when the target comes back', () => {
		render(room({ initialMicOn: false }));
		fireEvent.click(gate());
		expect(password().dataset.pulse).toBe('password');

		fireEvent.change(password(), { target: { value: 'a' } });
		expect(password().dataset.pulse).toBe('none');
		fireEvent.change(password(), { target: { value: '' } });

		expect(password().dataset.target).toBe('password');
		expect(password().dataset.pulse).toBe('none');
	});

	it('points at "Alle 3" when the User-ID is missing too', () => {
		render(room({ initialMicOn: false, initialUsername: '' }));

		fireEvent.click(gate());

		expect(password().dataset.target).toBe('all');
	});

	it('leaves "Alle 3" alone when only the microphone is missing', () => {
		render(room({ initialPassword: generatePassword() }));

		fireEvent.click(gate());

		expect(gate().textContent).toContain('missingMicrophone');
		expect(password().dataset.suggest).toBe('0');
	});
});

describe('switching to a guest without an account', () => {
	afterEach(cleanup);

	it('fills an empty password field and keeps a typed one', () => {
		const { rerender } = render(room({ prefillPassword: false }));
		expect(password().value).toBe('');

		rerender(room({ prefillPassword: true }));

		expect(password().value).not.toBe('');
	});
});
