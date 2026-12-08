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
	useTranslation: () => ({
		t: (key: string, values?: Record<string, unknown>) =>
			values ? `${key}(${Object.values(values).join(',')})` : key
	})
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
const { forgetKnockBlocks, readDeclinePreference } = await import(
	'../knockFallback/knockFallback'
);

const COUNSELLOR = '@berater:oriso';

beforeEach(() => {
	forgetKnockBlocks();
	localStorage.clear();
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

const setup = (
	knocks: CallKnock[],
	conversations: WaitingConversation[],
	supportsBlock = false
) => {
	const transport = createFakeCallKnockTransport(
		knocks,
		{},
		{ supportsBlock }
	);
	const playSound = vi.fn();
	const sendDeclineMessage = vi.fn().mockResolvedValue(undefined);
	render(
		<WaitingGuestNotice
			account={COUNSELLOR}
			conversations={conversations}
			onEnterCall={vi.fn(async () => true)}
			transport={transport}
			playSound={playSound}
			sendDeclineMessage={sendDeclineMessage}
		/>
	);
	return { transport, playSound, sendDeclineMessage };
};

/** "Ablehnen", optionally a message and minutes, then confirm. */
const decline = async (
	transport: ReturnType<typeof createFakeCallKnockTransport>,
	decision: string,
	{
		message = '',
		more = 0,
		emergency = false
	}: { message?: string; more?: number; emergency?: boolean } = {}
) => {
	await userEvent.click(await screen.findByTestId('call-knock-decline'));
	if (message)
		await userEvent.type(
			screen.getByRole('textbox', { name: 'calls.knock.messageLabel' }),
			message
		);
	if (emergency)
		await userEvent.click(
			screen.getByRole('checkbox', { name: 'calls.knock.emergency' })
		);
	for (let i = 0; i < more; i += 1)
		await userEvent.click(
			screen.getByRole('button', { name: 'calls.knock.quietMore' })
		);
	await userEvent.click(screen.getByTestId('call-knock-decline-confirm'));
	await waitFor(() => expect(transport.decisions).toContain(decision));
	await waitFor(() =>
		expect(screen.queryByTestId('call-knock-notice')).toBeNull()
	);
};

describe('B14: turning a knock down at the counsellor (Frank, 8 Dec 2026)', () => {
	it('a plain "Ablehnen" is only a dismissal: the next knock rings again', async () => {
		const { transport, playSound, sendDeclineMessage } = setup(
			[knock(86, 294)],
			[conversation(294)]
		);
		await decline(transport, 'decline:86');

		act(() => transport.setPending([knock(87, 294)]));
		await screen.findByTestId('call-knock-notice');

		expect(playSound).toHaveBeenCalledTimes(2);
		expect(sendDeclineMessage).not.toHaveBeenCalled();
	});

	it('"Störungen verhindern" with a message: sent to the chat, the next knock is silent and says until when', async () => {
		const { transport, playSound, sendDeclineMessage } = setup(
			[knock(86, 294)],
			[conversation(294)]
		);
		// Aus → 10 → 15 → 30 minutes.
		await decline(transport, 'decline:86', {
			message: 'Bin gleich da',
			more: 3
		});
		expect(sendDeclineMessage).toHaveBeenCalledWith(
			expect.objectContaining({ id: 86, sessionId: 294 }),
			'Bin gleich da'
		);

		act(() => transport.setPending([knock(87, 294)]));
		await screen.findByTestId('call-knock-notice');

		expect(playSound).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId('call-knock-waiting').textContent).toMatch(
			/^calls\.knock\.blockedUntil\(\d\d:\d\d\)$/
		);
		expect(recordKnockRing.mock.calls).toEqual([
			[{ blocked: false, audible: true }],
			[{ blocked: true, audible: false }]
		]);
		// Offered again next time.
		expect(readDeclinePreference(COUNSELLOR)).toEqual({
			message: 'Bin gleich da',
			choice: 30,
			emergency: false
		});
	});

	it('"Ton aus" marks the knock as muted; the notice stays to decide', async () => {
		setup([knock(86, 294)], [conversation(294)]);
		await userEvent.click(await screen.findByTestId('call-knock-mute'));

		expect(
			screen.getByTestId('call-knock-mute').getAttribute('aria-pressed')
		).toBe('true');
		expect(screen.getByTestId('call-knock-notice')).toBeTruthy();
	});

	it('still rings for somebody else while one conversation is blocked', async () => {
		const { transport, playSound } = setup(
			[knock(86, 294)],
			[conversation(294), conversation(295)]
		);
		await decline(transport, 'decline:86', { more: 1 });

		act(() => transport.setPending([knock(88, 295)]));
		await screen.findByTestId('call-knock-notice');

		expect(playSound).toHaveBeenCalledTimes(2);
	});

	it('sends the emergency numbers along when the box is ticked', async () => {
		const { transport, sendDeclineMessage } = setup(
			[knock(86, 294)],
			[conversation(294)]
		);
		await decline(transport, 'decline:86', {
			message: 'Bin gleich da',
			emergency: true
		});
		expect(sendDeclineMessage).toHaveBeenCalledWith(
			expect.objectContaining({ id: 86 }),
			'Bin gleich da\n\nerstantwort.emergencyNumbers.body'
		);
	});

	it('tells the server the block only where it can keep one (UserService); otherwise nothing changes there', async () => {
		const withServer = setup([knock(86, 294)], [conversation(294)], true);
		await decline(withServer.transport, 'decline:86', { more: 1 });
		expect(withServer.transport.blocks).toEqual([
			{ knockId: 86, blockedUntil: expect.any(String) }
		]);
		cleanup();

		const without = setup([knock(90, 295)], [conversation(295)], false);
		await decline(without.transport, 'decline:90', { more: 1 });
		expect(without.transport.blocks).toEqual([]);
	});
});
