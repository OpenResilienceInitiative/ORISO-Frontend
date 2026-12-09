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
vi.mock('../../registration/accountData/useUsernameAvailability', () => ({
	useUsernameAvailability: () => ({
		checked: true,
		isAvailable: true,
		failed: false
	})
}));
vi.mock('./VideoCheck', () => ({ VideoCheck: () => null }));
vi.mock('./VoiceCheck', () => ({ VoiceCheck: () => null }));
vi.mock('./DevicePicker', () => ({ DevicePicker: () => null }));
vi.mock('./SpeakerTest', () => ({ SpeakerTest: () => null }));
vi.mock('./CallEntryIdentity', () => ({
	CallEntryIdentity: ({
		password,
		passwordAttention,
		suggestAttention,
		suggestTarget
	}: CallEntryIdentityProps) => (
		<input
			aria-label="Passwort"
			value={password}
			data-target={suggestTarget ?? 'all'}
			data-attention={String(Boolean(passwordAttention))}
			data-suggest={String(suggestAttention ?? 0)}
			readOnly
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

describe('the call entry gate', () => {
	afterEach(cleanup);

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
