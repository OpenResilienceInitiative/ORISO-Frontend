// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const { QueueExpiredNotice } = await import('./QueueExpiredNotice');

afterEach(() => cleanup());

const at = (path: string) => {
	window.history.replaceState(null, '', path);
	return render(<QueueExpiredNotice />);
};

describe('back on the first screen after being too long inactive', () => {
	it('says why, and that registering again is the way back in', () => {
		at('/invite/abc?notice=liveChatInactive');
		expect(screen.getByText('liveChat.queue.expiredNotice')).toBeTruthy();
	});

	it('says nothing on an ordinary visit', () => {
		const { container } = at('/invite/abc');
		expect(container.textContent).toBe('');
	});
});
