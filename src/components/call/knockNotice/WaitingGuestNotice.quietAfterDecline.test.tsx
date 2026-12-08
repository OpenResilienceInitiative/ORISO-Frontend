// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import type { CallKnock } from './callKnockModel';
import type { WaitingConversation } from './waitingGuests';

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
const nudge = vi.hoisted(() => vi.fn());
vi.mock('../../../utils/knockTone', () => ({ playKnockTone: nudge }));
const recordKnockRing = vi.hoisted(() => vi.fn());
vi.mock('../../../utils/observability/knockFallbackTracker', () => ({
	recordKnockRing
}));

const { WaitingGuestNotice } = await import('./WaitingGuestNoticeHost');
const { createFakeCallKnockTransport } = await import(
	'./fakeCallKnockTransport'
);
const { forgetKnockDeclines } = await import('../knockFallback/knockFallback');

const COUNSELLOR = '@berater:oriso';

beforeEach(() => {
	forgetKnockDeclines();
	nudge.mockClear();
	recordKnockRing.mockClear();
});
afterEach(cleanup);

const knock = (
	id: number,
	sessionId: number,
	requestedAt = new Date().toISOString()
): CallKnock => ({
	id,
	sessionId,
	displayName: 'giraffe_alva_3914',
	status: 'PENDING',
	medium: 'VIDEO',
	requestedAt
});

const conversation = (sessionId: number): WaitingConversation => ({
	sessionId,
	roomId: `!room${sessionId}:oriso`,
	isVideo: true,
	path: `/sessions/consultant/sessionView/!room${sessionId}:oriso/${sessionId}`
});

const setup = (knocks: CallKnock[], conversations: WaitingConversation[]) => {
	const transport = createFakeCallKnockTransport(knocks);
	const playSound = vi.fn();
	render(
		<WaitingGuestNotice
			account={COUNSELLOR}
			conversations={conversations}
			onEnterCall={vi.fn(async () => true)}
			transport={transport}
			playSound={playSound}
		/>
	);
	return { transport, playSound };
};

const declineShownKnock = async (
	transport: ReturnType<typeof createFakeCallKnockTransport>,
	decision: string
) => {
	await userEvent.click(await screen.findByTestId('call-knock-decline'));
	await waitFor(() => expect(transport.decisions).toContain(decision));
	await waitFor(() =>
		expect(screen.queryByTestId('call-knock-notice')).toBeNull()
	);
};

describe('B14: the counsellor is not rung again right after "Ablehnen"', () => {
	it('rings once; the same person knocking again comes without sound and says so', async () => {
		const { transport, playSound } = setup(
			[knock(86, 294)],
			[conversation(294)]
		);
		await screen.findByTestId('call-knock-notice');
		expect(playSound).toHaveBeenCalledTimes(1);

		await declineShownKnock(transport, 'decline:86');
		act(() => transport.setPending([knock(87, 294)]));

		await screen.findByTestId('call-knock-notice');
		expect(playSound).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId('call-knock-waiting').textContent).toBe(
			'calls.knock.quietAgain'
		);
		// Measured: one audible ring, then one silent one after the decline.
		expect(recordKnockRing.mock.calls).toEqual([
			[{ afterDecline: false, audible: true }],
			[{ afterDecline: true, audible: false }]
		]);
	});

	it('does not remind with a tone after a minute either', async () => {
		const { transport } = setup([knock(86, 294)], [conversation(294)]);
		await declineShownKnock(transport, 'decline:86');

		const aMinuteAgo = new Date(Date.now() - 61_000).toISOString();
		act(() => transport.setPending([knock(87, 294, aMinuteAgo)]));
		await screen.findByTestId('call-knock-notice');

		expect(nudge).not.toHaveBeenCalled();
	});

	it('still rings for somebody else', async () => {
		const { transport, playSound } = setup(
			[knock(86, 294)],
			[conversation(294), conversation(295)]
		);
		await declineShownKnock(transport, 'decline:86');

		act(() => transport.setPending([knock(88, 295)]));
		await screen.findByTestId('call-knock-notice');

		expect(playSound).toHaveBeenCalledTimes(2);
		expect(screen.getByTestId('call-knock-waiting').textContent).not.toBe(
			'calls.knock.quietAgain'
		);
	});
});
