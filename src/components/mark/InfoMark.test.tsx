// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { cleanup, render, screen } from '@testing-library/react';
import { InfoMark } from './InfoMark';
import { SupervisionIconButton } from '../sessionsListItem/SupervisionIconButton';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { name?: string }) =>
			options?.name ? `${key}:${options.name}` : key
	})
}));

afterEach(cleanup);

describe('InfoMark (ADR-023)', () => {
	it('is a named image with a tooltip, not a button', () => {
		render(
			<InfoMark label="Direkteinladung · Video · seit 16.11.2026">
				<svg />
			</InfoMark>
		);
		const mark = screen.getByRole('img', {
			name: 'Direkteinladung · Video · seit 16.11.2026'
		});
		expect(mark.getAttribute('title')).toBe(
			'Direkteinladung · Video · seit 16.11.2026'
		);
		expect(mark.tagName).toBe('SPAN');
		expect(screen.queryByRole('button')).toBeNull();
	});

	it('carries the tone and test id it is given', () => {
		render(
			<InfoMark label="x" tone="supervision" testId="m">
				<svg />
			</InfoMark>
		);
		const mark = screen.getByTestId('m');
		expect(mark.className).toContain('infoMark--supervision');
	});
});

describe('SupervisionIconButton (ADR-023 rule 2)', () => {
	it('is a button when the panel can be opened', () => {
		render(
			<SupervisionIconButton supervisorNames={['Ned']} onOpen={vi.fn()} />
		);
		expect(screen.getByRole('button')).toBeTruthy();
	});

	it('is an info mark, not a disabled-looking button, without a panel', () => {
		render(<SupervisionIconButton supervisorNames={['Ned']} />);
		expect(screen.queryByRole('button')).toBeNull();
		const mark = screen.getByRole('img');
		expect(mark.getAttribute('title')).toContain('Ned');
		expect(mark.getAttribute('data-testid')).toBe('supervision-indicator');
	});
});
