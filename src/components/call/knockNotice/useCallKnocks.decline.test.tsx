// @vitest-environment oriso-jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { CallKnock } from './callKnockModel';
import type { SnackbarStack } from '../../m3Snackbar/snackbarStack';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../../utils/observability/knockFallbackTracker', () => ({
	recordKnockRing: vi.fn()
}));

const apiSendMessage = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../../api/apiSendMessage', () => ({ apiSendMessage }));

const { useCallKnocks } = await import('./useCallKnocks');
const { createFakeCallKnockTransport } = await import(
	'./fakeCallKnockTransport'
);
const {
	forgetKnockBlocks,
	knockBlockedUntil,
	readDeclinePreference,
	rememberDeclinePreference
} = await import('../knockFallback/knockFallback');

const COUNSELLOR = '@berater:oriso';

/** A knock in a conversation UserService#1891 confirms as not shared. */
const knock = (id: number, extra: Partial<CallKnock> = {}): CallKnock => ({
	id,
	sessionId: 294,
	displayName: 'giraffe_alva_3914',
	status: 'PENDING',
	medium: 'VIDEO',
	requestedAt: new Date().toISOString(),
	appointmentConversation: false,
	...extra
});

const DECISION = { message: 'Bin gleich da', choice: 30, emergency: true };

const setup = (
	knocks: CallKnock[],
	{
		adviceSeekers = true,
		send = vi.fn().mockResolvedValue(undefined)
	}: {
		adviceSeekers?: boolean;
		send?: ReturnType<typeof vi.fn>;
	} = {}
) => {
	const transport = createFakeCallKnockTransport(knocks);
	const enqueue = vi.fn(() => 'id');
	const snackbarStack = { enqueue } as unknown as SnackbarStack;
	const hook = renderHook(() =>
		useCallKnocks({
			enabled: true,
			scope: { sessionId: 294 },
			transport,
			playSound: vi.fn(),
			snackbarStack,
			account: COUNSELLOR,
			sendDeclineMessage: send,
			adviceSeekers
		})
	);
	return { hook, transport, enqueue, send };
};

const announced = (enqueue: ReturnType<typeof vi.fn>) =>
	enqueue.mock.calls.map(
		([entry]) => (entry as { announcement: string }).announcement
	);

beforeEach(() => {
	forgetKnockBlocks();
	localStorage.clear();
	apiSendMessage.mockClear();
});

describe('useCallKnocks decline (B14 review, 9 Dec 2026)', () => {
	it('a quick reply goes with the refusal even while others wait, but not into the chat (FE#2584)', async () => {
		const { hook, transport } = setup([knock(1), knock(2)]);
		const reply = { code: 'IN_MEETING', callBackAt: null } as const;
		await act(() => hook.result.current.decline(1, undefined, reply));
		expect(transport.replies).toEqual([{ knockId: 1, reply }]);
		expect(apiSendMessage).not.toHaveBeenCalled();
	});

	it('a quick reply is kept in the conversation of the one person knocking (FE#2584)', async () => {
		const { hook } = setup([knock(1)]);
		await act(() =>
			hook.result.current.decline(1, undefined, {
				code: 'IN_MEETING',
				callBackAt: null
			})
		);
		expect(apiSendMessage).toHaveBeenCalledOnce();
		expect(apiSendMessage.mock.calls[0][0]).toContain('IN_MEETING');
		// Never into an unencrypted room (#2337).
		expect(apiSendMessage.mock.calls[0].at(-1)).toBe(true);
	});

	it('a second person knocked meanwhile: the decline goes through, but no message, no block, and it says so', async () => {
		const { hook, transport, enqueue, send } = setup([
			knock(86),
			knock(87)
		]);
		await waitFor(() => expect(hook.result.current.people).toHaveLength(2));

		await act(() => hook.result.current.decline(86, DECISION));

		expect(transport.decisions).toEqual(['decline:86']);
		expect(send).not.toHaveBeenCalled();
		expect(knockBlockedUntil(COUNSELLOR, 294)).toBeNull();
		expect(announced(enqueue)).toEqual([
			'calls.knock.declineMessageDropped'
		]);
	});

	it('the emergency note goes along only towards advice seekers', async () => {
		const colleague = setup([knock(86)], { adviceSeekers: false });
		await waitFor(() =>
			expect(colleague.hook.result.current.people).toHaveLength(1)
		);
		await act(() => colleague.hook.result.current.decline(86, DECISION));
		expect(colleague.send).toHaveBeenCalledWith(
			expect.objectContaining({ id: 86 }),
			'Bin gleich da'
		);
		colleague.hook.unmount();

		const seeker = setup([knock(90)]);
		await waitFor(() =>
			expect(seeker.hook.result.current.people).toHaveLength(1)
		);
		await act(() => seeker.hook.result.current.decline(90, DECISION));
		expect(seeker.send).toHaveBeenCalledWith(
			expect.objectContaining({ id: 90 }),
			'Bin gleich da\n\nerstantwort.emergencyNumbers.body'
		);
	});

	it('a message that could not be delivered: declined all the same, and it says exactly that', async () => {
		const send = vi.fn().mockRejectedValue(new Error('offline'));
		const { hook, transport, enqueue } = setup([knock(86)], { send });
		await waitFor(() => expect(hook.result.current.people).toHaveLength(1));

		await act(() => hook.result.current.decline(86, DECISION));

		expect(transport.decisions).toEqual(['decline:86']);
		expect(hook.result.current.people).toHaveLength(0);
		expect(announced(enqueue)).toEqual([
			'calls.knock.declineMessageFailed'
		]);
	});

	it("the person declined has left and another knocks alone: no block and no message from the other person's flag", async () => {
		const { hook, transport, enqueue, send } = setup([knock(86)]);
		await waitFor(() => expect(hook.result.current.people).toHaveLength(1));
		act(() => transport.setPending([knock(87)]));
		await waitFor(() =>
			expect(hook.result.current.people.map((p) => p.id)).toEqual([87])
		);

		await act(() => hook.result.current.decline(86, DECISION));

		expect(transport.blocks).toEqual([]);
		expect(send).not.toHaveBeenCalled();
		expect(knockBlockedUntil(COUNSELLOR, 294)).toBeNull();
		// Knock 86 was settled already: not "Abgelehnt" (review, 9 Dec 2026).
		expect(announced(enqueue)).toEqual([
			'calls.knock.declineAlreadySettled'
		]);
	});

	it('the knock was settled meanwhile (let in, or stopped waiting): no refusal message and no block (Codex review)', async () => {
		const { hook, transport, send, enqueue } = setup([knock(86)]);
		transport.decline = async () => false;
		await waitFor(() => expect(hook.result.current.people).toHaveLength(1));

		await act(() => hook.result.current.decline(86, DECISION));

		expect(send).not.toHaveBeenCalled();
		expect(knockBlockedUntil(COUNSELLOR, 294)).toBeNull();
		// A colleague may have let the person in: never "Abgelehnt" here.
		expect(announced(enqueue)).toEqual([
			'calls.knock.declineAlreadySettled'
		]);
	});

	it('the decline itself failed: the typed text is kept for the next try (CodeRabbit review)', async () => {
		const { hook, transport } = setup([knock(86)]);
		transport.decline = async () => {
			throw new Error('offline');
		};
		await waitFor(() => expect(hook.result.current.people).toHaveLength(1));

		await act(() => hook.result.current.decline(86, DECISION));

		expect(readDeclinePreference(COUNSELLOR).message).toBe('Bin gleich da');
		expect(hook.result.current.declinePreference.message).toBe(
			'Bin gleich da'
		);
	});

	it('the account becomes known, or changes: the last decline of that account is offered (CodeRabbit review)', async () => {
		rememberDeclinePreference('@a:oriso', {
			message: 'A schreibt',
			choice: 10,
			emergency: false
		});
		rememberDeclinePreference('@b:oriso', {
			message: 'B schreibt',
			choice: 30,
			emergency: true
		});
		const transport = createFakeCallKnockTransport([]);
		const hook = renderHook(
			({ account }: { account: string | null }) =>
				useCallKnocks({
					enabled: true,
					scope: { sessionId: 294 },
					transport,
					playSound: vi.fn(),
					account
				}),
			{ initialProps: { account: null as string | null } }
		);
		expect(hook.result.current.declinePreference.message).toBe('');

		hook.rerender({ account: '@a:oriso' });
		expect(hook.result.current.declinePreference.message).toBe(
			'A schreibt'
		);

		hook.rerender({ account: '@b:oriso' });
		expect(hook.result.current.declinePreference).toEqual({
			message: 'B schreibt',
			choice: 30,
			emergency: true
		});
	});
});
