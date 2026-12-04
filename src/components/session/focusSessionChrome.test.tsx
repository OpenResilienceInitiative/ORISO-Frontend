// @vitest-environment oriso-jsdom
import * as React from 'react';
import { createPortal } from 'react-dom';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { focusSessionChromeOnPointerDown } from './focusSessionChrome';
import { OrisoPersonSelect } from '../form/OrisoPersonSelect';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../message/UserAvatar', () => ({ UserAvatar: () => null }));

afterEach(cleanup);

const Card = ({ children }: { children: React.ReactNode }) => (
	<div
		data-testid="card"
		tabIndex={-1}
		onMouseDown={focusSessionChromeOnPointerDown}
	>
		<p>Verlauf</p>
		<textarea className="textarea" aria-label="Nachricht" />
		{children}
	</div>
);

describe('focusSessionChromeOnPointerDown', () => {
	it('focuses the session when its own surface is pressed', async () => {
		render(<Card>{null}</Card>);
		await userEvent.click(screen.getByText('Verlauf'));
		expect(document.activeElement).toBe(screen.getByTestId('card'));
	});

	it('leaves the composer its focus', async () => {
		render(<Card>{null}</Card>);
		await userEvent.click(screen.getByLabelText('Nachricht'));
		expect(document.activeElement).toBe(screen.getByLabelText('Nachricht'));
	});

	it('ignores a press inside a portal, so a dialog’s person list picks by mouse', async () => {
		const Picker = () => {
			const [value, setValue] = React.useState('');
			return createPortal(
				<OrisoPersonSelect
					label="Kolleg:in auswählen"
					value={value}
					onChange={setValue}
					options={[
						{ id: 'a', name: 'Clancy Bouvier' },
						{ id: 'b', name: 'Hugo Simpson' }
					]}
				/>,
				document.body
			);
		};
		render(
			<Card>
				<Picker />
			</Card>
		);
		const input = screen.getByRole('combobox', {
			name: 'Kolleg:in auswählen'
		});
		await userEvent.click(input);
		await userEvent.click(
			await screen.findByRole('option', { name: 'Hugo Simpson' })
		);
		await waitFor(() =>
			expect((input as HTMLInputElement).value).toBe('Hugo Simpson')
		);
	});
});
