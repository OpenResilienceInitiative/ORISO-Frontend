// @vitest-environment jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveChatConversionForm } from './LiveChatConversionForm';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (_key: string, fallback: string) => fallback })
}));

afterEach(cleanup);

const mount = (busy = false) => {
	const onSubmit = vi.fn();
	render(
		<LiveChatConversionForm
			loginName="guest-name"
			onSubmit={onSubmit}
			busy={busy}
		/>
	);
	return onSubmit;
};

const type = (label: string, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** What Enter in a field does: submit the form. */
const pressEnter = () =>
	fireEvent.submit(screen.getByLabelText('Password').closest('form')!);

const button = () =>
	screen.getByRole('button', {
		name: 'Create my account'
	}) as HTMLButtonElement;

describe('Live Chat account conversion form', () => {
	it('submits matching long passwords from the button', () => {
		const onSubmit = mount();
		type('Password', 'synthetic-password-123');
		type('Repeat password', 'synthetic-password-123');
		fireEvent.click(button());
		expect(onSubmit).toHaveBeenCalledWith('synthetic-password-123');
	});

	it('submits matching long passwords with Enter', () => {
		const onSubmit = mount();
		type('Password', 'synthetic-password-123');
		type('Repeat password', 'synthetic-password-123');
		pressEnter();
		expect(onSubmit).toHaveBeenCalledWith('synthetic-password-123');
	});

	// Product owner, 4 Dec 2026: with 15 characters the button was disabled,
	// Enter did nothing and nothing said why.
	it('stays pressable and marks a password that is too short', () => {
		const onSubmit = mount();
		type('Password', 'fifteen-chars-1');
		type('Repeat password', 'fifteen-chars-1');
		expect(button().disabled).toBe(false);

		pressEnter();

		expect(onSubmit).not.toHaveBeenCalled();
		expect(
			screen.getByLabelText('Password').getAttribute('aria-invalid')
		).toBe('true');
	});

	it('says when the two passwords differ', () => {
		const onSubmit = mount();
		type('Password', 'sixteen-chars-12');
		type('Repeat password', 'sixteen-chars-13');

		pressEnter();

		expect(onSubmit).not.toHaveBeenCalled();
		expect(screen.getByText('The passwords do not match')).toBeTruthy();
	});

	it('cannot be sent twice while saving', () => {
		mount(true);
		expect(button().disabled).toBe(true);
	});
});
