// @vitest-environment oriso-jsdom
import React, { useContext } from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	NotificationsContext,
	NotificationsProvider,
	type NotificationFeedItem
} from './NotificationsProvider';

/*
 * ORISO-Frontend#2924, checkpoint 1 (ADR-030 addendum, rule R): a poll that
 * returns unchanged data must not change object identity or re-render the
 * Activity Timeline. On Dev every 15 s poll re-rendered the rows and the
 * detail pane, because each poll rebuilt every row and the provider value.
 */

const apiGetEventNotifications = vi.fn();

vi.mock('../../api/apiEventNotifications', () => ({
	apiGetEventNotifications: (...args: unknown[]) =>
		apiGetEventNotifications(...args),
	apiMarkEventNotificationRead: () => Promise.resolve(),
	apiMarkAllEventNotificationsRead: () => Promise.resolve(),
	apiClearEventNotifications: () => Promise.resolve()
}));

vi.mock('../../components/sessionCookie/accessSessionCookie', () => ({
	AUTH_SESSION_CHANGE_EVENT: 'oriso:auth-session-change',
	getValueFromCookie: () => 'fake-token'
}));

const row = (id: number, readAt: string | null = null) => ({
	id,
	eventType: 'message.new',
	category: 'message' as const,
	title: '',
	text: '',
	createdAt: new Date(Date.UTC(2026, 11, 1, 12, 0, 60 - id)).toISOString(),
	readAt,
	params: JSON.stringify({ sessionId: 100 + id })
});

/** Every poll answers with fresh objects, as the network does. */
const page = (readOfTwo: string | null = null) => ({
	items: [row(1), row(2, readOfTwo), row(3)],
	unreadCount: readOfTwo ? 2 : 3
});

const seen = {
	renders: 0,
	feeds: [] as NotificationFeedItem[][]
};

const FeedProbe = React.memo(function FeedProbe() {
	const context = useContext(NotificationsContext)!;
	seen.renders += 1;
	seen.feeds.push(context.notificationFeed);
	return (
		<>
			<div data-testid="ids">
				{context.notificationFeed.map((item) => item.id).join(',')}
			</div>
			<button onClick={context.refreshNotificationFeed}>refresh</button>
		</>
	);
});

const renderProvider = () =>
	render(
		<NotificationsProvider>
			<FeedProbe />
		</NotificationsProvider>
	);

const lastFeed = () => seen.feeds[seen.feeds.length - 1];

describe('NotificationsProvider render stability (#2924)', () => {
	beforeEach(() => {
		seen.renders = 0;
		seen.feeds = [];
		apiGetEventNotifications.mockReset();
	});

	afterEach(() => {
		cleanup();
	});

	it('keeps the feed and its consumers untouched when a poll returns the same rows', async () => {
		apiGetEventNotifications.mockImplementation(() =>
			Promise.resolve(page())
		);
		renderProvider();
		await waitFor(() =>
			expect(screen.getByTestId('ids').textContent).toBe('1,2,3')
		);
		await new Promise((resolve) => setTimeout(resolve, 30));
		const feedBefore = lastFeed();
		const rendersBefore = seen.renders;
		const callsBefore = apiGetEventNotifications.mock.calls.length;

		fireEvent.click(screen.getByText('refresh'));
		await waitFor(() =>
			expect(apiGetEventNotifications.mock.calls.length).toBeGreaterThan(
				callsBefore
			)
		);
		await new Promise((resolve) => setTimeout(resolve, 30));

		expect(lastFeed()).toBe(feedBefore);
		expect(seen.renders).toBe(rendersBefore);
	});

	it('replaces only the row that changed and keeps the others by identity', async () => {
		apiGetEventNotifications.mockImplementation(() =>
			Promise.resolve(page())
		);
		renderProvider();
		await waitFor(() =>
			expect(screen.getByTestId('ids').textContent).toBe('1,2,3')
		);
		await new Promise((resolve) => setTimeout(resolve, 30));
		const [oneBefore, twoBefore, threeBefore] = lastFeed();

		apiGetEventNotifications.mockImplementation(() =>
			Promise.resolve(page('2026-12-01T12:30:00.000Z'))
		);
		fireEvent.click(screen.getByText('refresh'));
		await waitFor(() => expect(lastFeed()[1].readAt).toBeTruthy());

		const [oneAfter, twoAfter, threeAfter] = lastFeed();
		expect(oneAfter).toBe(oneBefore);
		expect(threeAfter).toBe(threeBefore);
		expect(twoAfter).not.toBe(twoBefore);
	});
});
