// @vitest-environment oriso-jsdom
/**
 * Frank, 12 Dec 2026: when the guest ends the live chat, the counsellor's open
 * chat becomes read-only at once, not after a reload. The scope hands the
 * open conversation on as ended as soon as the "chat ended" notice
 * (USER_LEFT_CHAT) arrives in its client room.
 */
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { ActiveSessionContext } from '../../globalState/provider/ActiveSessionProvider';
import {
	endNoticeArrived,
	LiveChatEndNoticeScope,
	newestServerStamp
} from './LiveChatEndNoticeScope';
import { isReadOnlyLiveChat } from '../sessionsList/finishedLiveChat';
import { clientRoomActionsFor } from './clientRoomActions';

const ROOM = '!live:x';
const OTHER_ROOM = '!other:x';
const HOUR = 60 * 60 * 1000;

type Msg = {
	_id: string;
	message: string;
	rid: string;
	messageTime: string;
	isEdited?: boolean;
};

/** A message stamped `offset` ms from now (negative: history). */
const text = (id: string, offset = -HOUR, rid = ROOM): Msg => ({
	_id: id,
	rid,
	messageTime: String(Date.now() + offset),
	message: `Nachricht ${id}`
});
const userLeft = (
	id: string,
	offset = 1000,
	rid = ROOM,
	extra: Partial<Msg> = {}
): Msg => ({
	...text(id, offset, rid),
	message: `[SYSTEM_NOTIFICATION]${JSON.stringify({
		type: 'USER_LEFT_CHAT',
		username: 'Fuchs',
		endedBy: 'ADVICE_SEEKER'
	})}`,
	...extra
});

const liveChat = (status: number, item = {}, extra = {}) =>
	({
		isGroup: false,
		isSession: true,
		rid: ROOM,
		type: 'single',
		item: {
			id: 7,
			status,
			matrixRoomId: ROOM,
			conversationType: 'LIVE_CHAT',
			...item
		},
		...extra
	}) as any;

/** Reads the open session the way the composer, the message actions and the
 *  call controls of the header menu do. */
const Probe = () => {
	const { activeSession, reloadActiveSession } =
		React.useContext(ActiveSessionContext);
	const readOnly = isReadOnlyLiveChat(activeSession);
	const actions = clientRoomActionsFor({
		isRejectedSession: false,
		isReadOnlyViewer: false,
		isReadOnlyLiveChat: readOnly,
		canWriteThreads: true,
		canReplyToPassages: true
	});
	return (
		<dl>
			<dt>composer</dt>
			<dd data-testid="composer">{readOnly ? 'closed' : 'open'}</dd>
			<dt>reactions</dt>
			<dd data-testid="reactions">{actions.react ? 'on' : 'off'}</dd>
			<dt>calls</dt>
			<dd data-testid="calls">{readOnly ? 'off' : 'on'}</dd>
			<dt>status</dt>
			<dd data-testid="status">{String(activeSession?.item?.status)}</dd>
			<dt>reload</dt>
			<dd data-testid="reload">
				{reloadActiveSession ? 'passed on' : 'missing'}
			</dd>
		</dl>
	);
};

const reload = vi.fn();
const Conversation = ({
	session = liveChat(2),
	messages
}: {
	session?: any;
	messages: Msg[] | undefined;
}) => (
	<ActiveSessionContext.Provider
		value={{ activeSession: session, reloadActiveSession: reload }}
	>
		<LiveChatEndNoticeScope messages={messages}>
			<Probe />
		</LiveChatEndNoticeScope>
	</ActiveSessionContext.Provider>
);

const OPEN = { composer: 'open', reactions: 'on', calls: 'on' };
const CLOSED = { composer: 'closed', reactions: 'off', calls: 'off' };
const shown = () => ({
	composer: screen.getByTestId('composer').textContent,
	reactions: screen.getByTestId('reactions').textContent,
	calls: screen.getByTestId('calls').textContent
});

afterEach(() => {
	cleanup();
	reload.mockReset();
});

describe('an open live chat learns from the notice that it ended', () => {
	it('closes composer, reactions and calls when the notice arrives, without a reload', () => {
		const view = render(<Conversation messages={[text('a')]} />);
		expect(shown()).toEqual(OPEN);

		view.rerender(<Conversation messages={[text('a'), userLeft('end')]} />);

		expect(shown()).toEqual(CLOSED);
		expect(screen.getByTestId('status').textContent).toBe('3');
		// Everything else of the context reaches the conversation as before.
		expect(screen.getByTestId('reload').textContent).toBe('passed on');
		expect(reload).not.toHaveBeenCalled();
	});

	it('takes the first messages a room shows as its history, even after an empty start', () => {
		const view = render(<Conversation messages={undefined} />);
		view.rerender(<Conversation messages={[]} />);
		view.rerender(<Conversation messages={[text('a'), userLeft('old')]} />);
		expect(shown()).toEqual(OPEN);
		view.rerender(
			<Conversation
				messages={[text('a'), userLeft('old'), userLeft('end', 5000)]}
			/>
		);
		expect(shown()).toEqual(CLOSED);
	});

	it('stays ended when the notice leaves the timeline again', () => {
		const view = render(<Conversation messages={[text('a')]} />);
		view.rerender(<Conversation messages={[text('a'), userLeft('end')]} />);
		expect(shown()).toEqual(CLOSED);
		view.rerender(<Conversation messages={[text('a')]} />);
		expect(shown()).toEqual(CLOSED);
	});

	it('keeps a running live chat without the notice writable', () => {
		const view = render(<Conversation messages={[text('a')]} />);
		view.rerender(<Conversation messages={[text('a'), text('b', 1000)]} />);
		expect(shown()).toEqual(OPEN);
		expect(screen.getByTestId('status').textContent).toBe('2');
	});

	// The server status read when the chat was opened is the truth for the
	// history: an older notice (a chat ended, then running again, or a
	// guest's look-alike text) locks nothing. Only one that arrives does.
	it('does not lock for a notice already in the history when the chat was opened', () => {
		const history = [userLeft('old', -HOUR), text('a')];
		const view = render(<Conversation messages={history} />);
		expect(shown()).toEqual(OPEN);
		view.rerender(
			<Conversation messages={[...history, text('b', 1000)]} />
		);
		expect(shown()).toEqual(OPEN);
	});

	it('does not lock for an older notice loaded with earlier messages', () => {
		const view = render(<Conversation messages={[text('a')]} />);
		view.rerender(
			<Conversation
				messages={[userLeft('old', -2 * HOUR), text('z'), text('a')]}
			/>
		);
		expect(shown()).toEqual(OPEN);
	});

	it("does not lock for the previous conversation's notice on a switch", () => {
		const ended = liveChat(
			3,
			{ id: 6, matrixRoomId: OTHER_ROOM },
			{ rid: OTHER_ROOM }
		);
		const previous = [
			text('x', -HOUR, OTHER_ROOM),
			userLeft('end', 0, OTHER_ROOM)
		];
		const view = render(
			<Conversation session={ended} messages={previous} />
		);
		// The new conversation's first render still carries the old timeline.
		view.rerender(
			<Conversation session={liveChat(2)} messages={previous} />
		);
		expect(shown()).toEqual(OPEN);
		view.rerender(
			<Conversation session={liveChat(2)} messages={[text('a')]} />
		);
		expect(shown()).toEqual(OPEN);
		view.rerender(
			<Conversation
				session={liveChat(2)}
				messages={[text('a'), userLeft('now')]}
			/>
		);
		expect(shown()).toEqual(CLOSED);
	});

	it('starts afresh in the next conversation', () => {
		const other = liveChat(
			2,
			{ id: 8, matrixRoomId: OTHER_ROOM },
			{ rid: OTHER_ROOM }
		);
		const view = render(<Conversation messages={[text('a')]} />);
		view.rerender(<Conversation messages={[text('a'), userLeft('end')]} />);
		expect(shown()).toEqual(CLOSED);
		view.rerender(
			<Conversation
				session={other}
				messages={[text('y', -HOUR, OTHER_ROOM)]}
			/>
		);
		expect(shown()).toEqual(OPEN);
	});

	// Back in a chat after another conversation, the server's status is the
	// truth again: what arrived meanwhile is its history now.
	it('starts from the server status again when the counsellor comes back', () => {
		const ordinary = liveChat(
			2,
			{
				id: 9,
				matrixRoomId: OTHER_ROOM,
				conversationType: 'AGENCY_COUNSELLING'
			},
			{ rid: OTHER_ROOM }
		);
		const timeline = [text('a'), userLeft('end')];
		const view = render(<Conversation messages={[text('a')]} />);
		view.rerender(<Conversation messages={timeline} />);
		expect(shown()).toEqual(CLOSED);
		view.rerender(
			<Conversation
				session={ordinary}
				messages={[text('y', -HOUR, OTHER_ROOM)]}
			/>
		);
		view.rerender(<Conversation messages={timeline} />);
		expect(shown()).toEqual(OPEN);
	});

	it('does not lock for a message edited into the look of the notice', () => {
		const view = render(<Conversation messages={[text('a')]} />);
		view.rerender(
			<Conversation
				messages={[
					text('a'),
					userLeft('b', 1000, ROOM, { isEdited: true })
				]}
			/>
		);
		expect(shown()).toEqual(OPEN);
	});

	it('changes nothing for an ordinary case, a group or a waiting or rejected live chat', () => {
		for (const session of [
			liveChat(2, { conversationType: 'AGENCY_COUNSELLING' }),
			liveChat(2, {}, { isGroup: true }),
			liveChat(1),
			liveChat(5)
		]) {
			const view = render(
				<Conversation session={session} messages={[text('a')]} />
			);
			view.rerender(
				<Conversation
					session={session}
					messages={[text('a'), userLeft('end')]}
				/>
			);
			expect(screen.getByTestId('status').textContent).toBe(
				String(session.item.status)
			);
			cleanup();
		}
	});

	it('hands the very same context on while nothing changed', () => {
		const seen: unknown[] = [];
		const Capture = () => {
			seen.push(React.useContext(ActiveSessionContext));
			return null;
		};
		const value = { activeSession: liveChat(2) };
		const tree = (messages: Msg[]) => (
			<ActiveSessionContext.Provider value={value}>
				<LiveChatEndNoticeScope messages={messages}>
					<Capture />
				</LiveChatEndNoticeScope>
			</ActiveSessionContext.Provider>
		);
		const view = render(tree([text('a')]));
		view.rerender(tree([text('a'), text('b', 1000)]));
		expect(seen.length).toBeGreaterThan(1);
		expect(seen.every((context) => context === value)).toBe(true);
	});
});

describe('endNoticeArrived', () => {
	const after = Date.now();

	it('is a notice stamped by the server after the given time', () => {
		expect(endNoticeArrived([text('a'), userLeft('c')], after)).toBe(true);
	});

	it('is not an older or edited notice, nor one without a stamp', () => {
		expect(endNoticeArrived([userLeft('old', -HOUR)], after)).toBe(false);
		expect(
			endNoticeArrived(
				[userLeft('c', 1000, ROOM, { isEdited: true })],
				after
			)
		).toBe(false);
		expect(
			endNoticeArrived(
				[userLeft('c', 1000, ROOM, { messageTime: undefined })],
				after
			)
		).toBe(false);
		expect(endNoticeArrived(undefined, after)).toBe(false);
	});
});

// This browser's clock is never compared with the server's.
describe('a browser clock that is not the server clock', () => {
	it('still locks when the browser runs minutes ahead', () => {
		const history = [text('a', -10 * 60_000)];
		const view = render(<Conversation messages={history} />);
		// The server stamps the end 5 minutes "before" this browser's now.
		view.rerender(
			<Conversation
				messages={[...history, userLeft('end', -5 * 60_000)]}
			/>
		);
		expect(shown()).toEqual(CLOSED);
	});

	it('does not take an unsent message (stamped by the browser) as the newest', () => {
		const echo: Msg = { ...text('~!live:x:m1', 3 * 60_000) };
		const history = [text('a', -10 * 60_000), echo];
		const view = render(<Conversation messages={history} />);
		view.rerender(
			<Conversation
				messages={[...history, userLeft('end', -5 * 60_000)]}
			/>
		);
		expect(shown()).toEqual(CLOSED);
	});

	// An unsent message carries this browser's stamp, and its send can still
	// fail: one that looks like the notice locks nothing.
	it('does not lock for an unsent message that looks like the notice', () => {
		const history = [text('a', -10 * 60_000)];
		const view = render(<Conversation messages={history} />);
		view.rerender(
			<Conversation
				messages={[...history, userLeft('~!live:x:m2', 3 * 60_000)]}
			/>
		);
		expect(shown()).toEqual(OPEN);
		expect(
			endNoticeArrived([userLeft('~!live:x:m2', HOUR)], Date.now() - HOUR)
		).toBe(false);
	});

	// Only the server's stamps make the history: a first timeline of unsent
	// messages alone sets no baseline.
	it('does not lock for an older notice when the room first showed only unsent messages', () => {
		const echo = text('~!live:x:m3', 3 * 60_000);
		const view = render(<Conversation messages={[echo]} />);
		view.rerender(
			<Conversation
				messages={[
					userLeft('old', -HOUR),
					text('a', -10 * 60_000),
					echo
				]}
			/>
		);
		expect(shown()).toEqual(OPEN);
		view.rerender(
			<Conversation
				messages={[
					userLeft('old', -HOUR),
					text('a', -10 * 60_000),
					echo,
					userLeft('end', 1000)
				]}
			/>
		);
		expect(shown()).toEqual(CLOSED);
	});

	it('newestServerStamp skips unsent messages', () => {
		const sent = text('a', -HOUR);
		expect(newestServerStamp([sent, text('~!live:x:m1', HOUR)])).toBe(
			Number(sent.messageTime)
		);
		expect(newestServerStamp([])).toBe(Number.NEGATIVE_INFINITY);
	});
});
