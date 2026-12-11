// @vitest-environment oriso-jsdom

import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CallFab } from './CallFab';

afterEach(cleanup);

describe('CallFab — the one handset for every call decision', () => {
	it('is a real button named by its label, with the label as tooltip', async () => {
		const onClick = vi.fn();
		render(<CallFab kind="answer" label="Einlassen" onClick={onClick} />);
		const button = screen.getByRole('button', { name: 'Einlassen' });
		expect(button.getAttribute('title')).toBe('Einlassen');
		await userEvent.click(button);
		expect(onClick).toHaveBeenCalledTimes(1);
	});

	it('says yes with the handset and no with the handset turned down', () => {
		render(
			<>
				<CallFab kind="answer" label="Annehmen" />
				<CallFab kind="hangup" label="Ablehnen" />
			</>
		);
		expect(
			screen.getByRole('button', { name: 'Annehmen' }).className
		).toContain('call-fab-button--answer');
		expect(
			screen.getByRole('button', { name: 'Ablehnen' }).className
		).toContain('call-fab-button--hangup');
	});

	it('has a neutral kind for the controls beside a decision, pressed when on', () => {
		render(
			<CallFab
				kind="neutral"
				label="Stummschalten"
				aria-pressed
				icon={<svg data-testid="mic" />}
			/>
		);
		const button = screen.getByRole('button', { name: 'Stummschalten' });
		expect(button.className).toContain('call-fab-button--neutral');
		expect(button.getAttribute('aria-pressed')).toBe('true');
		expect(screen.getByTestId('mic')).toBeTruthy();
	});

	it('ignores clicks while busy but keeps focus (aria-disabled, not disabled)', async () => {
		const onClick = vi.fn();
		render(
			<CallFab kind="hangup" label="Ablehnen" busy onClick={onClick} />
		);
		const button = screen.getByRole('button', { name: 'Ablehnen' });
		expect(button.getAttribute('aria-disabled')).toBe('true');
		expect((button as HTMLButtonElement).disabled).toBe(false);
		await userEvent.click(button);
		expect(onClick).not.toHaveBeenCalled();
	});

	it('comes in the call stage size and the compact card size', () => {
		render(
			<>
				<CallFab kind="answer" label="Groß" size="large" />
				<CallFab kind="answer" label="Kompakt" />
			</>
		);
		expect(
			screen.getByRole('button', { name: 'Groß' }).className
		).toContain('call-fab-button--large');
		expect(
			screen.getByRole('button', { name: 'Kompakt' }).className
		).not.toContain('call-fab-button--large');
	});
});
