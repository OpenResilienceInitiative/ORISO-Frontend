// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { MessageTimeline } from '../session/MessageTimeline';
import { ComposerPendingQuotes } from '../messageSubmitInterface/ComposerPendingQuotes';
import { PanelSelectionReply } from './PanelSelectionReply';
import { useSessionPassageReplies } from './useSessionPassageReplies';

const { sendPassageReplies } = vi.hoisted(() => ({
	sendPassageReplies: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		sendPassageReplies: (...args: unknown[]) => sendPassageReplies(...args)
	}
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
// The real bubble pulls in the whole chat; the selection only needs its
// markup: `.messageItem[data-message-id]` around `.messageItem__message`.
vi.mock('../message/MessageItemComponent', () => ({
	MessageItemComponent: ({
		_id,
		message
	}: {
		_id: string;
		message: string;
	}) => (
		<div className="messageItem" data-message-id={_id}>
			<div className="messageItem__message">
				<p data-testid={`body-${_id}`}>{message}</p>
			</div>
		</div>
	)
}));
vi.mock('../message/MissingKeyPlaceholder', () => ({
	MissingKeyPlaceholder: () => null
}));
vi.mock('../message/MessageSendFailed', () => ({
	MessageSendFailed: () => null
}));

const message = (id: string, text: string, threadRootEventId?: string) => ({
	_id: id,
	message: text,
	messageDate: { str: '', date: null },
	messageTime: '1000',
	isNotRead: false,
	t: null,
	rid: '!room:oriso',
	displayName: 'forelle_toni',
	username: 'forelle_toni',
	userId: '@toni',
	...(threadRootEventId ? { threadRootEventId } : {})
});

const thread = [
	message('$root', 'Ich will eine Anfrage stellen.'),
	message('$t1', 'Und hier ist alles richtig.', '$root')
];

/** The thread side panel: its timeline and its own composer. */
const ThreadPanel = () => {
	const replies = useSessionPassageReplies({
		matrixRoomId: '!room:oriso',
		canReply: true,
		threadRootId: '$root'
	});
	return (
		<>
			<PanelSelectionReply
				replies={replies}
				authorFor={() => 'forelle_toni'}
			>
				<MessageTimeline
					keyPrefix="thread-"
					messages={thread as never}
					renderMode="thread"
					threadsEnabled
					threadRootId="$root"
					forceShow
					clientName="forelle_toni"
					isMyMessage={() => false}
					handleDecryptionErrors={vi.fn()}
					handleDecryptionSuccess={vi.fn()}
					e2eeParams={{} as never}
				/>
			</PanelSelectionReply>
			<div data-testid="thread-composer">
				<ComposerPendingQuotes quotes={replies.pending} />
				<button type="button" onClick={() => replies.sendCollected('')}>
					send
				</button>
			</div>
		</>
	);
};

const markText = async (eventId: string, length: number) => {
	const text = screen.getByTestId(`body-${eventId}`).firstChild!;
	const range = document.createRange();
	range.setStart(text, 0);
	range.setEnd(text, length);
	window.getSelection()!.removeAllRanges();
	window.getSelection()!.addRange(range);
	vi.useFakeTimers();
	await act(async () => {
		screen
			.getByTestId(`body-${eventId}`)
			.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
		vi.runAllTimers();
	});
	vi.useRealTimers();
};

describe('selection bar in the thread panel', () => {
	afterEach(() => {
		cleanup();
		window.getSelection()?.removeAllRanges();
		sendPassageReplies.mockClear();
	});

	it('marking text in a thread message opens the bar, without "start thread"', async () => {
		render(<ThreadPanel />);
		await markText('$t1', 8);

		expect(
			screen.getAllByLabelText('message.selectionReply.reply').length
		).toBeGreaterThan(0);
		expect(
			screen.queryByLabelText('message.selectionReply.startThread')
		).toBeNull();
	});

	it('an answer collects in the thread composer and leaves into the thread', async () => {
		render(<ThreadPanel />);
		await markText('$t1', 8);

		fireEvent.click(
			screen.getAllByLabelText('message.selectionReply.reply')[0]
		);
		const field = screen.getByLabelText(
			'message.selectionReply.inputLabel'
		);
		fireEvent.change(field, { target: { value: 'Danke' } });
		fireEvent.keyDown(field, { key: 'Enter' });

		const composer = screen.getByTestId('thread-composer');
		expect(
			composer.querySelector('[data-cy="composer-pending-quotes"]')
				?.textContent
		).toContain('Und hier');

		await act(async () => {
			fireEvent.click(screen.getByText('send'));
		});
		expect(sendPassageReplies).toHaveBeenCalledWith(
			expect.objectContaining({
				matrixRoomId: '!room:oriso',
				threadRootId: '$root',
				replies: [
					expect.objectContaining({
						eventId: '$t1',
						excerpt: 'Und hier',
						text: 'Danke'
					})
				]
			})
		);
	});
});
