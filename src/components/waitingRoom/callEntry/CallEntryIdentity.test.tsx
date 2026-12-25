// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CallEntryIdentity } from './CallEntryIdentity';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: 'de' }
	})
}));
vi.mock('../../pseudonym/AnimalAvatar', () => ({ AnimalAvatar: () => null }));

const identity = {
	displayName: 'freundliche Eule Mika',
	animalLabel: 'Eule',
	name: 'Mika',
	avatar: { file: 'owl.svg', bg: '#eee', iconColor: '#333' }
};

const renderIdentity = (usernameEditable?: boolean) => {
	const onUsernameChange = vi.fn();
	render(
		<CallEntryIdentity
			modality="video"
			identity={identity as never}
			onIdentityChange={() => undefined}
			username="eule_mika_4821"
			onUsernameChange={onUsernameChange}
			password=""
			onPasswordChange={() => undefined}
			usernameEditable={usernameEditable}
		/>
	);
	return {
		onUsernameChange,
		field: screen.getByLabelText('registration.account.username.label')
	};
};

describe('CallEntryIdentity', () => {
	afterEach(cleanup);

	it('takes a typed User-ID by default', () => {
		const { field, onUsernameChange } = renderIdentity();
		expect(field.hasAttribute('readonly')).toBe(false);
		fireEvent.change(field, { target: { value: 'Mein_Name' } });
		expect(onUsernameChange).toHaveBeenCalledWith('mein_name');
	});

	it('leaves only the suggestion when typing is off', () => {
		const { field, onUsernameChange } = renderIdentity(false);
		expect(field.hasAttribute('readonly')).toBe(true);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'registration.account.suggest.username'
			})
		);
		expect(onUsernameChange).toHaveBeenCalledWith(
			expect.stringMatching(/^[a-z0-9_]+_[1-9][0-9]{3}$/)
		);
	});

	it('pulses only "Alle 3" when the closed gate points at the suggestions', () => {
		const scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		render(
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username="eule_mika_4821"
				onUsernameChange={() => undefined}
				password=""
				onPasswordChange={() => undefined}
				passwordAttention
				suggestAttention={1}
			/>
		);
		const all = screen.getByRole('button', {
			name: 'registration.account.suggest.allShort'
		});
		expect(all.dataset.attention).toBe('true');
		expect(
			screen
				.getByRole('button', {
					name: 'registration.account.suggest.password'
				})
				.hasAttribute('data-attention')
		).toBe(false);
		expect(scrollIntoView).toHaveBeenCalled();
	});
});

describe('the closed gate points at what replaces nothing typed (#2842 review)', () => {
	afterEach(cleanup);

	it('pulses "Passwort" and names it when only the password is missing', () => {
		Element.prototype.scrollIntoView = vi.fn();
		render(
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username="eule_mika_4821"
				onUsernameChange={() => undefined}
				password=""
				onPasswordChange={() => undefined}
				passwordAttention
				suggestAttention={1}
				suggestTarget="password"
			/>
		);
		expect(
			screen.getByRole('button', {
				name: 'registration.account.suggest.password'
			}).dataset.attention
		).toBe('true');
		expect(
			screen
				.getByRole('button', {
					name: 'registration.account.suggest.allShort'
				})
				.hasAttribute('data-attention')
		).toBe(false);
		expect(screen.getByText(/passwordOnlyMissingHint$/)).toBeTruthy();
	});

	it('pulses only the User-ID button when the password is fine', () => {
		Element.prototype.scrollIntoView = vi.fn();
		render(
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username=""
				onUsernameChange={() => undefined}
				password="x"
				onPasswordChange={() => undefined}
				suggestAttention={1}
				suggestTarget="username"
			/>
		);
		const pulsing = screen
			.getAllByRole('button')
			.filter((button) => button.dataset.attention === 'true')
			.map((button) => button.textContent);
		expect(pulsing).toEqual(['registration.account.suggest.username']);
	});

	it('scrolls to the suggestions only on a new press', () => {
		const scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		const at = (suggestAttention: number) => (
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username=""
				onUsernameChange={() => undefined}
				password=""
				onPasswordChange={() => undefined}
				suggestAttention={suggestAttention}
			/>
		);
		const { rerender } = render(at(1));
		rerender(at(1));
		expect(scrollIntoView).toHaveBeenCalledTimes(1);
		rerender(at(2));
		expect(scrollIntoView).toHaveBeenCalledTimes(2);
	});

	it('names no suggest button for a typed but weak password', () => {
		Element.prototype.scrollIntoView = vi.fn();
		render(
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username="eule_mika_4821"
				onUsernameChange={() => undefined}
				password="abc"
				onPasswordChange={() => undefined}
				passwordAttention
				suggestAttention={1}
				suggestTarget="none"
			/>
		);
		expect(screen.queryByText(/MissingHint$/)).toBeNull();
		// Red says why: the rules, not what the password is for.
		expect(screen.getByText(/passwordWeakHint$/)).toBeTruthy();
		expect(
			screen
				.getAllByRole('button')
				.some((button) => button.dataset.attention === 'true')
		).toBe(false);
	});

	it('keeps the hint of the current state when the press pointed elsewhere', () => {
		Element.prototype.scrollIntoView = vi.fn();
		render(
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username="eule_mika_4821"
				onUsernameChange={() => undefined}
				password=""
				onPasswordChange={() => undefined}
				passwordAttention
				suggestAttention={1}
				suggestTarget="password"
				pulseTarget="none"
			/>
		);
		expect(screen.getByText(/passwordOnlyMissingHint$/)).toBeTruthy();
		expect(
			screen
				.getAllByRole('button')
				.some((button) => button.dataset.attention === 'true')
		).toBe(false);
	});

	it('scrolls to the red field, not the suggestions, when no button pulses', () => {
		const scrolled: Element[] = [];
		Element.prototype.scrollIntoView = function (this: Element) {
			scrolled.push(this);
		};
		render(
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username="eule_mika_4821"
				onUsernameChange={() => undefined}
				password="abc"
				onPasswordChange={() => undefined}
				passwordAttention
				suggestAttention={1}
				suggestTarget="none"
			/>
		);
		expect(scrolled).toHaveLength(1);
		expect(scrolled[0].getAttribute('autocomplete')).toBe('new-password');
	});

	it('names "Alle 3" when the User-ID is missing too', () => {
		Element.prototype.scrollIntoView = vi.fn();
		render(
			<CallEntryIdentity
				identity={identity as never}
				onIdentityChange={() => undefined}
				username=""
				onUsernameChange={() => undefined}
				password=""
				onPasswordChange={() => undefined}
				passwordAttention
				suggestAttention={1}
				suggestTarget="all"
			/>
		);
		expect(screen.getByText(/\.passwordMissingHint$/)).toBeTruthy();
	});
});

describe('"Alle 3" keeps keyboard focus (#2842 review)', () => {
	afterEach(cleanup);

	const identityWith = (suggestAttention: number) => (
		<CallEntryIdentity
			identity={identity as never}
			onIdentityChange={() => undefined}
			username="eule_mika_4821"
			onUsernameChange={() => undefined}
			password=""
			onPasswordChange={() => undefined}
			suggestAttention={suggestAttention}
		/>
	);

	it('stays the same focused button when the attention clears or pulses again', () => {
		Element.prototype.scrollIntoView = vi.fn();
		const { rerender } = render(identityWith(1));
		const all = screen.getByRole('button', {
			name: 'registration.account.suggest.allShort'
		});
		all.focus();

		rerender(identityWith(0));
		expect(document.activeElement).toBe(all);

		rerender(identityWith(2));
		expect(document.activeElement).toBe(all);
		expect(all.dataset.attention).toBe('true');
	});
});

describe('the postcode in the call entry identity (ORISO-Frontend#1795)', () => {
	afterEach(cleanup);

	const renderPostcode = (askPostcode?: boolean) => {
		const onPostcodeChange = vi.fn();
		render(
			<CallEntryIdentity
				modality="video"
				identity={identity as never}
				onIdentityChange={() => undefined}
				username="eule_mika_4821"
				onUsernameChange={() => undefined}
				password=""
				onPasswordChange={() => undefined}
				askPostcode={askPostcode}
				postcode="10"
				onPostcodeChange={onPostcodeChange}
			/>
		);
		return { onPostcodeChange };
	};

	it('shows the field for a registered account and reports what is typed', () => {
		const { onPostcodeChange } = renderPostcode(true);
		fireEvent.change(screen.getByLabelText('registration.zipcode.label'), {
			target: { value: '10115' }
		});
		expect(onPostcodeChange).toHaveBeenCalledWith('10115');
	});

	it('shows no field when the account is temporary', () => {
		renderPostcode(false);
		expect(
			screen.queryByLabelText('registration.zipcode.label')
		).toBeNull();
	});
});

/*
 * One name (Frank, 1 Dec 2026, ADR "One name for the advice seeker"): the
 * User-ID is the only name and the animal is read from it. No button may
 * give the person an animal the User-ID does not name.
 */
describe('one name: the animal follows the User-ID', () => {
	afterEach(cleanup);

	const renderOneName = () => {
		const onIdentityChange = vi.fn();
		const onUsernameChange = vi.fn();
		render(
			<CallEntryIdentity
				modality="video"
				identity={identity as never}
				onIdentityChange={onIdentityChange}
				username="eule_mika_4821"
				onUsernameChange={onUsernameChange}
				password=""
				onPasswordChange={() => undefined}
			/>
		);
		return { onIdentityChange, onUsernameChange };
	};

	it('rolls a new User-ID together with the animal it names', async () => {
		const { animalFileOfAskerName } = await import(
			'../../../utils/askerName'
		);
		const { onIdentityChange, onUsernameChange } = renderOneName();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'registration.account.suggest.username'
			})
		);
		const username = onUsernameChange.mock.calls[0][0];
		const next = onIdentityChange.mock.calls[0][0];
		expect(next.avatar.file).toBe(animalFileOfAskerName(username));
	});

	it('changes only the colours on "Avatar", never the animal', () => {
		const { onIdentityChange, onUsernameChange } = renderOneName();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'registration.account.suggest.avatar'
			})
		);
		expect(onUsernameChange).not.toHaveBeenCalled();
		expect(onIdentityChange.mock.calls[0][0].avatar.file).toBe('owl.svg');
	});

	it('draws the animal a typed User-ID names', () => {
		const { onIdentityChange } = renderOneName();
		fireEvent.change(
			screen.getByLabelText('registration.account.username.label'),
			{ target: { value: 'wolf_sandy_6095' } }
		);
		expect(onIdentityChange.mock.calls[0][0].avatar.file).toBe('wolf.svg');
	});
});
