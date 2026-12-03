// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const { QueueBackNotice } = await import('./QueueBackNotice');

afterEach(() => cleanup());

describe('back on the waiting page after being inactive', () => {
	it('says the guest is active again and kept their place', () => {
		render(<QueueBackNotice open onClose={vi.fn()} />);
		expect(screen.getByText('liveChat.queue.backActive')).toBeTruthy();
	});

	it('says nothing otherwise', () => {
		const { container } = render(
			<QueueBackNotice open={false} onClose={vi.fn()} />
		);
		expect(container.textContent).toBe('');
	});
});
