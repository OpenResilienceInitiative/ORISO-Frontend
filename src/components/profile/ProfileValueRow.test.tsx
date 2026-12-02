// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { ProfileValueRow } from './ProfileValueRow';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { field?: string }) =>
			options?.field ? `${key}:${options.field}` : key
	})
}));

describe('ProfileValueRow accessible name (#2558, WCAG 2.5.3)', () => {
	afterEach(cleanup);

	it('names the change action while there is a value', () => {
		render(
			<ProfileValueRow label="Link" value="Termin" onEdit={vi.fn()} />
		);
		const button = screen.getByRole('button', {
			name: 'profile.data.edit.button.changeField:Link'
		});
		expect(button.textContent).toBe('profile.data.edit.button.change');
	});

	it('names the set action while the field is empty', () => {
		render(<ProfileValueRow label="Link" value="" onEdit={vi.fn()} />);
		const button = screen.getByRole('button', {
			name: 'profile.data.edit.button.setField:Link'
		});
		expect(button.textContent).toBe('profile.data.edit.button.set');
	});

	it('uses the caller names for each state', () => {
		const { rerender } = render(
			<ProfileValueRow
				label="Link"
				value=""
				onEdit={vi.fn()}
				actionAriaLabel="Change it"
				emptyActionAriaLabel="Set it"
			/>
		);
		expect(screen.getByRole('button', { name: 'Set it' })).toBeTruthy();
		rerender(
			<ProfileValueRow
				label="Link"
				value="x"
				onEdit={vi.fn()}
				actionAriaLabel="Change it"
				emptyActionAriaLabel="Set it"
			/>
		);
		expect(screen.getByRole('button', { name: 'Change it' })).toBeTruthy();
	});
});
