// @vitest-environment oriso-jsdom
/**
 * #2860: the notification feed keeps its identity while polls bring nothing
 * new, so the host's minute clock is what lets a knock leave the two-hour
 * window.
 */
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import type { NotificationFeedItem } from '../../../globalState/provider/NotificationsProvider';
import type { CallKnock } from './callKnockModel';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../../services/CallManager', () => ({
	callManager: {
		hasActiveCall: () => false,
		getWaitingCall: () => null,
		subscribe: () => () => undefined
	}
}));
vi.mock('../startRoomCall', () => ({ startRoomCall: vi.fn() }));
vi.mock('../callRoomName', () => ({ directLinkCallName: () => undefined }));

const { WaitingGuestNoticeHost } = await import('./WaitingGuestNoticeHost');
const { createFakeCallKnockTransport } = await import(
	'./fakeCallKnockTransport'
);
const { AUTHORITIES, NotificationsContext, UserDataContext } = await import(
	'../../../globalState'
);
const { WAITING_GUEST_WINDOW_MS } = await import('./waitingGuests');

const NOW = Date.parse('2026-11-25T13:00:00Z');
const SESSION = 294;
const MINUTE = 60_000;

const knockEntry = (minutesAgo: number): NotificationFeedItem =>
	({
		id: `knock-${SESSION}`,
		type: 'info',
		title: '',
		text: '',
		eventType: 'call.knock.requested',
		createdAt: new Date(NOW - minutesAgo * MINUTE).toISOString(),
		category: 'system',
		actionPath: `/sessions/consultant/sessionView/!room${SESSION}:oriso/${SESSION}`,
		params: {
			sessionId: SESSION,
			roomRef: `!room${SESSION}:oriso`,
			medium: 'VIDEO'
		}
	}) as unknown as NotificationFeedItem;

const pendingKnock: CallKnock = {
	id: 86,
	sessionId: SESSION,
	displayName: 'giraffe_alva_3914',
	status: 'PENDING',
	medium: 'VIDEO',
	requestedAt: new Date(NOW - 119 * MINUTE).toISOString()
};

describe('WaitingGuestNoticeHost', () => {
	beforeEach(() => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		vi.setSystemTime(NOW);
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it('drops a knock once it leaves the two-hour window, without a new feed', async () => {
		expect(WAITING_GUEST_WINDOW_MS).toBe(120 * MINUTE);
		// The same array for the whole test: a poll that brings nothing new.
		const feed = [knockEntry(119)];
		render(
			<MemoryRouter>
				<UserDataContext.Provider
					value={
						{
							userData: {
								grantedAuthorities: [
									AUTHORITIES.CONSULTANT_DEFAULT
								]
							},
							setUserData: vi.fn()
						} as never
					}
				>
					<NotificationsContext.Provider
						value={{ notificationFeed: feed } as never}
					>
						<WaitingGuestNoticeHost
							transport={createFakeCallKnockTransport([
								pendingKnock
							])}
							playSound={vi.fn()}
						/>
					</NotificationsContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);
		expect(await screen.findByTestId('call-knock-notice')).toBeTruthy();

		await act(async () => {
			await vi.advanceTimersByTimeAsync(2 * MINUTE);
		});

		expect(screen.queryByTestId('call-knock-notice')).toBeNull();
	});
});
