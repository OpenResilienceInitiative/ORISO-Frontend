// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { MyDirectLinks } from './MyDirectLinks';
import type { DirectLink } from './directLink';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

const link = (id: string, extra: Partial<DirectLink> = {}): DirectLink => ({
	id,
	name: `Link ${id}`,
	topic: 'Topic',
	medium: 'VIDEO',
	temporary: false,
	active: true,
	url: `https://example.test/${id}`,
	...extra
});

const renderRows = (links: DirectLink[], now?: Date) =>
	render(
		<MyDirectLinks
			links={links}
			onToggle={vi.fn()}
			onShowQr={vi.fn()}
			variant="rows"
			emptyState={<p data-testid="empty">empty</p>}
			now={now}
		/>
	);

/* Reviews on #2610 (FE#2597 *2). */
describe('MyDirectLinks fold of past links', () => {
	it('shows the empty state only when there are no links at all', () => {
		renderRows([link('a', { expired: true })]);
		expect(screen.queryByTestId('empty')).toBeNull();
		expect(screen.getByTestId('direct-link-past-toggle')).toBeTruthy();
		cleanup();
		renderRows([]);
		expect(screen.getByTestId('empty')).toBeTruthy();
		expect(screen.queryByTestId('direct-link-past-toggle')).toBeNull();
	});

	it('folds a link away once it expires while the list is open', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-01T10:00:00'));
		renderRows([
			link('a', {
				expiresAt: new Date('2026-12-01T10:00:30').toISOString()
			})
		]);
		expect(screen.getByText('Link a')).toBeTruthy();
		expect(screen.queryByTestId('direct-link-past-toggle')).toBeNull();
		act(() => {
			vi.advanceTimersByTime(61_000);
		});
		expect(screen.queryByText('Link a')).toBeNull();
		expect(screen.getByTestId('direct-link-past-toggle')).toBeTruthy();
	});
});
