// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const list = vi.hoisted(() => vi.fn());
vi.mock('../../api/apiGetConsultantSessionList', () => ({
	apiGetConsultantSessionList: list
}));

const { openNextAwakeLiveChat, LIVE_CHAT_QUEUE_PATH } = await import(
	'./nextLiveChat'
);

/*
 * "Chat beenden und nächste Person annehmen" (Staging demo, Dec 2026): the
 * next person is the first guest who is awake. A sleeping guest keeps their
 * place but is skipped.
 */
const enquiry = (id: number, minute: number, asleep: boolean) => ({
	session: {
		id,
		createDate: `2026-12-03T10:0${minute}:00Z`,
		status: 1,
		matrixRoomId: `!room${id}:oriso.org`
	},
	queuePresence: { asleep, secondsUntilRemoved: 800 }
});

afterEach(() => list.mockReset());

describe('taking the next live-chat guest', () => {
	it('opens the first awake guest, ready to accept', async () => {
		list.mockResolvedValue({
			sessions: [enquiry(1, 0, true), enquiry(2, 1, false)]
		});
		const navigate = vi.fn();
		await openNextAwakeLiveChat(navigate);
		expect(navigate).toHaveBeenCalledWith(
			`/sessions/consultant/sessionPreview/${encodeURIComponent('!room2:oriso.org')}/2?chip=liveChat`
		);
	});

	it('shows the queue when nobody is awake', async () => {
		list.mockResolvedValue({ sessions: [enquiry(1, 0, true)] });
		const navigate = vi.fn();
		await openNextAwakeLiveChat(navigate);
		expect(navigate).toHaveBeenCalledWith(LIVE_CHAT_QUEUE_PATH);
	});

	it('shows the queue when it cannot be read', async () => {
		list.mockRejectedValue(new Error('EMPTY'));
		const navigate = vi.fn();
		await openNextAwakeLiveChat(navigate);
		expect(navigate).toHaveBeenCalledWith(LIVE_CHAT_QUEUE_PATH);
	});

	it('stays put when the counsellor opened something else meanwhile', async () => {
		let answer: (value: unknown) => void = () => undefined;
		list.mockReturnValue(new Promise((resolve) => (answer = resolve)));
		const navigate = vi.fn();
		let where = '/sessions/consultant/sessionView/a/1';
		const pending = openNextAwakeLiveChat(navigate, () => where);

		where = '/sessions/consultant/sessionView/b/2';
		answer({ sessions: [enquiry(2, 1, false)] });
		await pending;

		expect(navigate).not.toHaveBeenCalled();
	});
});
