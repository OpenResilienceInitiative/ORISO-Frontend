// @vitest-environment oriso-jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import * as React from 'react';
import { ChatSystemMessageCard } from './ChatSystemMessageCard';

afterEach(cleanup);

describe('ChatSystemMessageCard ⋮', () => {
	// Frank, 01.12.2026 (B): "Termin vereinbart" has no menu actions. Its ⋮
	// stays in place but is announced and drawn as disabled.
	it('marks the ⋮ of a notice without actions as disabled', () => {
		render(<ChatSystemMessageCard title="Termin vereinbart" />);
		const kebab = screen.getByTestId('chat-system-message-menu-disabled');
		expect(kebab.getAttribute('aria-disabled')).toBe('true');
		// Off, not a control: no button that does nothing.
		expect(screen.queryByRole('button')).toBeNull();
	});

	it('keeps a live ⋮ when the notice has a menu', () => {
		const onOpenMenu = vi.fn();
		render(
			<ChatSystemMessageCard
				title="Termin vereinbart"
				onOpenMenu={onOpenMenu}
			/>
		);
		expect(
			screen.queryByTestId('chat-system-message-menu-disabled')
		).toBeNull();
		const kebab = screen.getByRole('button');
		expect(kebab.getAttribute('aria-disabled')).toBeNull();
		kebab.click();
		expect(onOpenMenu).toHaveBeenCalledTimes(1);
	});
});
