// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, values?: Record<string, unknown>) =>
			values ? `${key}(${Object.values(values).join(',')})` : key
	})
}));

const { KnockBlockChip } = await import('./KnockBlockChip');

afterEach(cleanup);

describe('KnockBlockChip: a block in the conversation, and lifting it (Frank, 8 Dec 2026)', () => {
	it('says until when knocking is blocked', () => {
		render(<KnockBlockChip until="14:30" onLift={vi.fn()} />);
		expect(screen.getByTestId('knock-block-chip').textContent).toContain(
			'calls.knock.blockChip(14:30)'
		);
	});

	it('"Aufheben" lifts it with one click', async () => {
		const onLift = vi.fn();
		render(<KnockBlockChip until="14:30" onLift={onLift} />);
		await userEvent.click(
			screen.getByRole('button', { name: 'calls.knock.lift' })
		);
		expect(onLift).toHaveBeenCalledTimes(1);
	});
});
