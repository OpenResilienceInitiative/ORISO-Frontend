// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { fetchData } from '../../api/fetchData';
import { SessionsDataContext } from '../../globalState/provider/SessionsDataProvider';
import {
	conversationAgency,
	canonicalAgencySettings,
	conversationSessionListItem
} from '../../test/fixtures/conversationPolicyFixtures';
import { setMatrixClientServiceRef } from '../../services/matrixClientRegistry';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { composerHtmlToTransportMarkup } from '../messageSubmitInterface/composerTransportEncoding';
import { ServerSettingsContext } from '../../globalState/provider/ServerSettingsProvider';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import * as roomTimeline from '../session/roomTimeline';
import type { PreviewCapabilities } from './previewCapabilities';
import { PREVIEW_SETTLE_FALLBACK_MS } from './useSettledPreviewAccess';
import {
	MATRIX_ROOM_LOADING_MS,
	type ConversationPreviewAccess
} from './ConversationPreview';

const transport = vi.hoisted(() => ({
	getMatrixRoom: vi.fn(),
	// FE#2694: the client's first sync has not stored the room yet.
	isMatrixRoomPending: vi.fn(() => false),
	getMatrixRoomMessages: vi.fn(),
	// #929: the history the client holds, and the chat's own paging call.
	getMatrixRoomHistoryState: vi.fn(() => ({
		cachedCount: 0,
		hasMoreOnServer: false
	})),
	loadEarlierMatrixRoomMessages: vi.fn(async () => false),
	matrixRoomWindowHoldsStateBeforeMoreHistory: vi.fn(() => false),
	onMatrixTimeline: vi.fn(() => () => undefined),
	// Read paths the message rows use to resolve member names (as in the chat).
	resolveSession: (session: any) => ({ matrixRoomId: session?.rid }),
	loadMatrixRoomMembers: vi.fn(async () => []),
	onMatrixRoomMembers: vi.fn(() => () => undefined),
	// Write paths the real chat uses. The preview must never touch them.
	markRoomAsRead: vi.fn(async () => true),
	sendReaction: vi.fn(async () => undefined),
	redactEvent: vi.fn(async () => undefined),
	// #1824: the writable preview's paths (the chat's own transport calls).
	sendTextMessage: vi.fn(async () => ({ success: true })),
	editTextMessage: vi.fn(async () => ({ success: true })),
	redactMessage: vi.fn(async () => ({ success: true })),
	removeReaction: vi.fn(async () => ({ success: true })),
	sendTyping: vi.fn(async () => undefined)
}));
vi.mock('../../api/fetchData', async (original) => ({
	...(await original<typeof import('../../api/fetchData')>()),
	fetchData: vi.fn()
}));
vi.mock('../../globalState', async (original) => {
	const react = await import('react');
	return {
		...(await original<typeof import('../../globalState')>()),
		NotificationsContext: react.createContext({ addNotification: () => {} })
	};
});
// #2976: the real timeline, with its props kept for a look.
const rowProps = vi.hoisted(() => ({
	last: null as null | { sideRoom?: string }
}));
vi.mock('../session/MessageTimeline', async (original) => {
	const actual =
		await original<typeof import('../session/MessageTimeline')>();
	return {
		...actual,
		MessageTimeline: (
			props: React.ComponentProps<typeof actual.MessageTimeline>
		) => {
			rowProps.last = props;
			return <actual.MessageTimeline {...props} />;
		}
	};
});
const activeView = vi.hoisted(() => vi.fn(async () => undefined));

// The real chatTransportService imports matrix-js-sdk (heavyweight, hangs the
// jsdom worker). vi.mock calls are hoisted above the imports by vitest.
vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: transport
}));
// The chat's "is reading" registration (#847 root cause).
vi.mock('../../api/apiPatchNotificationActiveView', () => ({
	apiPatchNotificationActiveView: activeView
}));
// #1824: the chat's own composer, faked at its props — it is tested on its
// own (messageSubmitInterface.preview.test.tsx and the chat's suites).
const composer = vi.hoisted(() => ({ props: null as any }));
vi.mock('../messageSubmitInterface/messageSubmitInterfaceComponent', () => ({
	MessageSubmitInterfaceComponent: (props: any) => {
		composer.props = props;
		return (
			<div data-testid="chat-composer">
				<button type="button" onClick={props.onMobileNavigateBottom}>
					Scroll to newest
				</button>
			</div>
		);
	}
}));
// jsdom has no layout, so focus-trap finds no tabbable node in an overlay.
vi.mock('focus-trap-react', () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));
// lottie-web asks for a 2d canvas context at import time.
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));
// The shared loader's decorative canvas drawing needs a real 2d context.
vi.mock('../orbitalTrails/OrbitalTrails', () => ({
	OrbitalTrails: () => null
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, fallback?: unknown) =>
			typeof fallback === 'string' ? fallback : key,
		i18n: { language: 'de' }
	}),
	Trans: ({ children }: { children?: React.ReactNode }) => <>{children}</>
}));

HTMLCanvasElement.prototype.getContext = (() => ({
	fillRect: () => {},
	getImageData: () => ({ data: new Uint8ClampedArray(4) }),
	putImageData: () => {},
	measureText: () => ({ width: 0 }),
	fillText: () => {}
})) as unknown as HTMLCanvasElement['getContext'];

const OWN = '@consultant:matrix.example';
const LISA = '@lisa:matrix.example';

const matrixEvent = (overrides: {
	id: string;
	sender: string;
	body?: string;
	type?: string;
	content?: Record<string, unknown>;
	ts?: number;
}) => {
	const content = overrides.content ?? {
		msgtype: 'm.text',
		body: overrides.body ?? ''
	};
	return {
		getType: () => overrides.type ?? 'm.room.message',
		getClearContent: () => content,
		getContent: () => content,
		getSender: () => overrides.sender,
		getTs: () => overrides.ts ?? 1754040000000,
		getId: () => overrides.id
	};
};

const room = {
	roomId: '!room:matrix.example',
	getMember: (senderId: string) => ({
		name: senderId.split(':')[0].substring(1)
	})
};

const matrixClient = {
	getUserId: () => OWN,
	sendReadReceipt: vi.fn(),
	setRoomReadMarkers: vi.fn(),
	sendReceipt: vi.fn()
};

/** `events` is the room's live timeline, oldest first, like the SDK's. */
const arrange = (events: any[], roomExists = true, hasMoreOnServer = false) => {
	transport.getMatrixRoom.mockReturnValue(roomExists ? room : null);
	transport.getMatrixRoomMessages.mockImplementation(
		(_roomId: string, limit: number) => events.slice(-limit)
	);
	const server = { hasMore: hasMoreOnServer };
	transport.getMatrixRoomHistoryState.mockImplementation(() => ({
		cachedCount: events.length,
		hasMoreOnServer: server.hasMore
	}));
	setMatrixClientServiceRef({ getClient: () => matrixClient } as any);
	return server;
};

const textEvents = (prefix: string, count: number, sender = LISA) =>
	Array.from({ length: count }, (_, index) =>
		matrixEvent({
			id: `$${prefix}${index}`,
			sender,
			body: `${prefix} message ${index}`
		})
	);

let ConversationPreview: typeof import('./ConversationPreview').ConversationPreview;
let MessageContextShell: typeof import('../message/messageStoryShell').MessageContextShell;

beforeAll(async () => {
	// MessageItemComponent is a big module graph; load it once.
	// Allow cold transforms on a busy development machine; assertions keep their normal timeouts.
	({ ConversationPreview } = await import('./ConversationPreview'));
	({ MessageContextShell } = await import('../message/messageStoryShell'));
}, 180000);

const renderPreview = (
	props: React.ComponentProps<typeof ConversationPreview>
) =>
	render(
		<MessageContextShell>
			<ConversationPreview {...props} />
		</MessageContextShell>
	);

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	setMatrixClientServiceRef(null);
});

// Regression (Frank, 2026-11-16): the app replaces its Matrix client at
// runtime. The new client starts with no rooms; the preview stayed on the old
// client and showed "chat preview not available yet" for the counsellor's own
// case until the page was reloaded.
describe('ConversationPreview follows a replaced Matrix client', () => {
	const emitter = () => {
		const listeners = new Map<string, Set<(...args: any[]) => void>>();
		return {
			getUserId: () => OWN,
			on: (event: string, listener: (...args: any[]) => void) => {
				if (!listeners.has(event)) listeners.set(event, new Set());
				listeners.get(event)!.add(listener);
			},
			removeListener: (
				event: string,
				listener: (...args: any[]) => void
			) => listeners.get(event)?.delete(listener),
			emit: (event: string, ...args: any[]) =>
				listeners.get(event)?.forEach((listener) => listener(...args)),
			listenerCount: (event: string) => listeners.get(event)?.size ?? 0
		};
	};

	it('shows the conversation once the new client has synced the room', async () => {
		const events = [
			matrixEvent({
				id: '$1',
				sender: LISA,
				body: 'Hallo nach dem Wechsel'
			})
		];
		arrange(events);
		const oldClient = emitter();
		const newClient = emitter();
		let current = oldClient;
		const changeListeners = new Set<(client: any) => void>();
		setMatrixClientServiceRef({
			getClient: () => current,
			onClientChange: (listener: (client: any) => void) => {
				changeListeners.add(listener);
				return () => changeListeners.delete(listener);
			}
		} as any);

		renderPreview({ roomId: '!room:matrix.example' });
		expect(screen.getByText('Hallo nach dem Wechsel')).toBeTruthy();
		const subscriptionsBefore =
			transport.onMatrixTimeline.mock.calls.length;

		// The swap: the new client has no rooms yet.
		transport.getMatrixRoom.mockReturnValue(null);
		act(() => {
			current = newClient;
			changeListeners.forEach((listener) => listener(newClient));
		});
		expect(
			screen.getByText('notifications.center.preview.unavailable')
		).toBeTruthy();
		// It no longer listens on the old client.
		expect(oldClient.listenerCount('Room')).toBe(0);

		// The new client's first sync brings the room.
		transport.getMatrixRoom.mockReturnValue(room);
		act(() => {
			newClient.emit('Room', room);
		});

		await waitFor(() =>
			expect(screen.getByText('Hallo nach dem Wechsel')).toBeTruthy()
		);
		// Live updates now come from the new client.
		expect(transport.onMatrixTimeline.mock.calls.length).toBeGreaterThan(
			subscriptionsBefore
		);
	});
});

describe('ConversationPreview (#420): the real chat rows, read-only', () => {
	it('renders the room through the chat message rows', () => {
		arrange([
			matrixEvent({
				id: '$1',
				sender: LISA,
				body: 'Hallo, ich brauche Hilfe.'
			}),
			matrixEvent({ id: '$2', sender: OWN, body: 'Gern, erzählen Sie.' })
		]);

		const { container } = renderPreview({
			roomId: '!room:matrix.example'
		});

		expect(container.querySelectorAll('.messageItem')).toHaveLength(2);
		expect(screen.getByText('Hallo, ich brauche Hilfe.')).toBeTruthy();
		// Own message sits on the right, exactly like in the chat.
		expect(
			container
				.querySelector('[data-message-id="$2"]')
				?.classList.contains('messageItem--right')
		).toBe(true);
	});

	it('renders formatting and alignment as the chat does, never the [[align]] marker', () => {
		const markup = composerHtmlToTransportMarkup(
			'<p style="text-align: center;"><strong>Zentriert</strong></p>'
		);
		expect(markup).toContain('[[align:center]]');
		arrange([matrixEvent({ id: '$a', sender: LISA, body: markup })]);

		const { container } = renderPreview({
			roomId: '!room:matrix.example'
		});

		const aligned = container.querySelector('.messageItem__align--center');
		expect(aligned?.textContent).toContain('Zentriert');
		expect(aligned?.querySelector('strong')).toBeTruthy();
		expect(container.textContent).not.toContain('[[align');
	});

	it('shows reactions and thread entries, but none of them can act', () => {
		arrange([
			matrixEvent({ id: '$root', sender: LISA, body: 'Frage' }),
			matrixEvent({
				id: '$t1',
				sender: OWN,
				content: {
					'msgtype': 'm.text',
					'body': 'Antwort im Thread',
					'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
				}
			}),
			matrixEvent({
				id: '$r1',
				sender: OWN,
				type: 'm.reaction',
				content: {
					'm.relates_to': {
						rel_type: 'm.annotation',
						event_id: '$root',
						key: '👍'
					}
				}
			})
		]);

		const { container } = renderPreview({
			roomId: '!room:matrix.example'
		});

		const pill = container.querySelector('.messageItem__reactionPill');
		expect(pill?.textContent).toContain('👍');
		expect(pill?.tagName).not.toBe('BUTTON');
		const threadEntry = container.querySelector('[data-cy="thread-entry"]');
		expect(threadEntry?.textContent).toContain('Antwort im Thread');
		expect(threadEntry?.tagName).not.toBe('BUTTON');
		// Shared static modifier: no pointer cursor, no hover highlight.
		expect(
			threadEntry?.classList.contains('messageItem__threadButton--static')
		).toBe(true);
	});

	it('renders no composer and no message actions', () => {
		arrange([
			matrixEvent({ id: '$1', sender: LISA, body: 'Hallo' }),
			matrixEvent({ id: '$2', sender: OWN, body: 'Antwort' })
		]);

		const { container } = renderPreview({
			roomId: '!room:matrix.example'
		});

		expect(container.querySelector('textarea')).toBeNull();
		expect(container.querySelector('[contenteditable="true"]')).toBeNull();
		expect(container.querySelector('.messageItem__kebabButton')).toBeNull();
		expect(screen.queryByLabelText('message.menu.open')).toBeNull();
		// Not even a context-menu / long-press path to the action menu.
		const bubble = container.querySelector('.messageItem__message');
		bubble?.dispatchEvent(
			new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
		);
		expect(
			container.ownerDocument.querySelector('[role="menu"]')
		).toBeNull();
	});

	it('never registers an active view, sends a receipt or marks anything read', () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		arrange([
			matrixEvent({ id: '$1', sender: LISA, body: 'Hi' }),
			matrixEvent({ id: '$2', sender: OWN, body: 'Hallo' })
		]);

		renderPreview({ roomId: '!room:matrix.example' });

		// It does listen to the client's live timeline …
		expect(transport.onMatrixTimeline).toHaveBeenCalledWith(
			'!room:matrix.example',
			expect.any(Function)
		);
		// … and writes nothing at all.
		expect(activeView).not.toHaveBeenCalled();
		expect(transport.markRoomAsRead).not.toHaveBeenCalled();
		expect(transport.sendReaction).not.toHaveBeenCalled();
		expect(matrixClient.sendReadReceipt).not.toHaveBeenCalled();
		expect(matrixClient.setRoomReadMarkers).not.toHaveBeenCalled();
		expect(matrixClient.sendReceipt).not.toHaveBeenCalled();
		expect(
			fetchSpy.mock.calls.every(
				([url, options]) =>
					String(url).startsWith('/static/anon-animals/') && !options
			)
		).toBe(true);
		fetchSpy.mockRestore();
	});

	it('shows the thread root and its replies when a thread is selected', () => {
		const threadReply = (id: string, body: string, root: string) =>
			matrixEvent({
				id,
				sender: LISA,
				content: {
					'msgtype': 'm.text',
					'body': body,
					'm.relates_to': { rel_type: 'm.thread', event_id: root }
				}
			});
		arrange([
			matrixEvent({ id: '$root', sender: LISA, body: 'Thread-Anfang' }),
			matrixEvent({ id: '$main', sender: LISA, body: 'Anderes Thema' }),
			threadReply('$t1', 'Reply in our thread', '$root'),
			threadReply('$t2', 'Reply in another thread', '$other')
		]);

		renderPreview({
			roomId: '!room:matrix.example',
			threadRootId: '$root'
		});

		expect(screen.getByText('Thread-Anfang')).toBeTruthy();
		expect(screen.getByText('Reply in our thread')).toBeTruthy();
		expect(screen.queryByText('Reply in another thread')).toBeNull();
		expect(screen.queryByText('Anderes Thema')).toBeNull();
	});

	it('shows the unavailable notice when the room is not in the client store', () => {
		arrange([], false);

		renderPreview({ roomId: '!missing:matrix.example' });

		expect(
			screen.getByText('notifications.center.preview.unavailable')
		).toBeTruthy();
	});

	it('shows the empty state for a room without messages', () => {
		arrange([]);

		renderPreview({ roomId: '!room:matrix.example' });

		expect(
			screen.getByText('notifications.center.preview.empty')
		).toBeTruthy();
	});
});

describe('ConversationPreview (#929): loading older messages on request', () => {
	const ROOM = '!room:matrix.example';
	const LOAD = 'notifications.center.preview.loadOlder';
	const START = 'notifications.center.preview.historyStart';

	it('says the conversation starts here when the client has no older history', () => {
		arrange(textEvents('new', 3));

		renderPreview({ roomId: ROOM });

		expect(screen.getByText(START)).toBeTruthy();
		expect(screen.queryByRole('button', { name: LOAD })).toBeNull();
	});

	it('loads one older page through the chat paging call and prepends it in order', async () => {
		const timeline = textEvents('new', 50);
		const server = arrange(timeline, true, true);
		transport.loadEarlierMatrixRoomMessages.mockImplementation(async () => {
			// The SDK prepends the older page to the same live timeline.
			timeline.unshift(...textEvents('old', 3));
			server.hasMore = false;
			return false;
		});

		const { container } = renderPreview({ roomId: ROOM });
		expect(screen.queryByText('old message 0')).toBeNull();

		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: LOAD }));
		});

		await screen.findByText('old message 0');
		expect(transport.loadEarlierMatrixRoomMessages).toHaveBeenCalledTimes(
			1
		);
		expect(transport.loadEarlierMatrixRoomMessages).toHaveBeenCalledWith(
			ROOM
		);
		const ids = Array.from(
			container.querySelectorAll<HTMLElement>('[data-message-id]')
		).map((row) => row.dataset.messageId);
		expect(ids.slice(0, 4)).toEqual(['$old0', '$old1', '$old2', '$new0']);
		expect(ids).toHaveLength(53);
		// End of history: the control is replaced by a plain notice.
		expect(screen.getByText(START)).toBeTruthy();
		expect(screen.queryByRole('button', { name: LOAD })).toBeNull();
	});

	it('shows older messages the client already holds without a network page', async () => {
		arrange(textEvents('msg', 60));

		renderPreview({ roomId: ROOM });
		expect(screen.queryByText('msg message 0')).toBeNull();

		fireEvent.click(screen.getByRole('button', { name: LOAD }));

		await screen.findByText('msg message 0');
		expect(transport.loadEarlierMatrixRoomMessages).not.toHaveBeenCalled();
		expect(screen.getByText(START)).toBeTruthy();
	});

	it('shows each event once across the cache and page boundary', async () => {
		const timeline = textEvents('new', 50);
		const server = arrange(timeline, true, true);
		transport.loadEarlierMatrixRoomMessages.mockImplementation(async () => {
			// A page that overlaps the cached window must not double rows.
			timeline.unshift(...textEvents('old', 2), timeline[0]);
			server.hasMore = false;
			return false;
		});

		const { container } = renderPreview({ roomId: ROOM });
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: LOAD }));
		});
		await screen.findByText('old message 0');

		expect(
			container.querySelectorAll('[data-message-id="$new0"]')
		).toHaveLength(1);
		expect(container.querySelectorAll('[data-message-id]')).toHaveLength(
			52
		);
	});

	it('shows a busy, disabled control while a page loads', async () => {
		let finish: (hasMore: boolean) => void = () => undefined;
		const timeline = textEvents('new', 50);
		arrange(timeline, true, true);
		transport.loadEarlierMatrixRoomMessages.mockImplementation(
			() =>
				new Promise<boolean>((resolve) => {
					finish = resolve;
				})
		);

		renderPreview({ roomId: ROOM });
		fireEvent.click(screen.getByRole('button', { name: LOAD }));

		const busy = await screen.findByRole('button', {
			name: 'notifications.center.preview.loadingOlder'
		});
		expect(busy.hasAttribute('disabled')).toBe(true);
		expect(busy.getAttribute('aria-busy')).toBe('true');
		// A second click while busy starts no second request.
		fireEvent.click(busy);
		expect(transport.loadEarlierMatrixRoomMessages).toHaveBeenCalledTimes(
			1
		);

		await act(async () => finish(true));
		expect(await screen.findByRole('button', { name: LOAD })).toBeTruthy();
	});

	it('reports a failed page and retries on request', async () => {
		const timeline = textEvents('new', 50);
		const server = arrange(timeline, true, true);
		transport.loadEarlierMatrixRoomMessages
			.mockRejectedValueOnce(new Error('network'))
			.mockImplementationOnce(async () => {
				timeline.unshift(...textEvents('old', 1));
				server.hasMore = false;
				return false;
			});

		renderPreview({ roomId: ROOM });
		fireEvent.click(screen.getByRole('button', { name: LOAD }));

		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain(
			'notifications.center.preview.loadOlderFailed'
		);
		// Messages already shown stay visible.
		expect(screen.getByText('new message 49')).toBeTruthy();

		await act(async () => {
			fireEvent.click(
				screen.getByRole('button', {
					name: 'notifications.center.preview.retryLoadOlder'
				})
			);
		});

		await screen.findByText('old message 0');
		expect(transport.loadEarlierMatrixRoomMessages).toHaveBeenCalledTimes(
			2
		);
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('never marks the room read, sends a receipt or registers a view while paging', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const timeline = textEvents('new', 50);
		const server = arrange(timeline, true, true);
		transport.loadEarlierMatrixRoomMessages.mockImplementation(async () => {
			timeline.unshift(...textEvents('old', 2));
			server.hasMore = true;
			return true;
		});

		renderPreview({ roomId: ROOM });
		fireEvent.click(screen.getByRole('button', { name: LOAD }));
		await screen.findByText('old message 0');
		fireEvent.click(screen.getByRole('button', { name: LOAD }));
		await waitFor(() =>
			expect(
				transport.loadEarlierMatrixRoomMessages
			).toHaveBeenCalledTimes(2)
		);

		expect(activeView).not.toHaveBeenCalled();
		expect(transport.markRoomAsRead).not.toHaveBeenCalled();
		expect(matrixClient.sendReadReceipt).not.toHaveBeenCalled();
		expect(matrixClient.setRoomReadMarkers).not.toHaveBeenCalled();
		expect(matrixClient.sendReceipt).not.toHaveBeenCalled();
		expect(
			fetchSpy.mock.calls.every(
				([url, options]) =>
					String(url).startsWith('/static/anon-animals/') && !options
			)
		).toBe(true);
		fetchSpy.mockRestore();
	});

	it('keeps the visible messages in place when older ones are prepended', async () => {
		// jsdom has no layout: give every row 100px so heights are measurable.
		const height = Object.getOwnPropertyDescriptor(
			HTMLElement.prototype,
			'scrollHeight'
		);
		Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
			configurable: true,
			get(this: HTMLElement) {
				return this.querySelectorAll('[data-message-id]').length * 100;
			}
		});
		try {
			const timeline = textEvents('new', 50);
			const server = arrange(timeline, true, true);
			transport.loadEarlierMatrixRoomMessages.mockImplementation(
				async () => {
					timeline.unshift(...textEvents('old', 4));
					server.hasMore = true;
					return true;
				}
			);

			renderPreview({ roomId: ROOM });
			const list = screen.getByTestId('conversation-preview');
			// Opened at the newest message; the reader then scrolls up a bit.
			expect(list.scrollTop).toBe(5000);
			list.scrollTop = 1200;
			fireEvent.scroll(list);

			fireEvent.click(screen.getByRole('button', { name: LOAD }));
			await screen.findByText('old message 0');

			// 4 rows × 100px were added above: the same rows stay in view.
			expect(list.scrollTop).toBe(1600);
		} finally {
			if (height) {
				Object.defineProperty(
					HTMLElement.prototype,
					'scrollHeight',
					height
				);
			} else {
				delete (HTMLElement.prototype as any).scrollHeight;
			}
		}
	});

	it('keeps the position when the client announces rows before the page is complete', async () => {
		Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
			configurable: true,
			get(this: HTMLElement) {
				return this.querySelectorAll('[data-message-id]').length * 100;
			}
		});
		let announce = () => {};
		transport.onMatrixTimeline.mockImplementation(((
			_room: string,
			listener: () => void
		) => {
			announce = listener;
			return () => undefined;
		}) as any);
		try {
			const timeline = textEvents('new', 4);
			const server = arrange(timeline, true, true);
			transport.loadEarlierMatrixRoomMessages.mockImplementation(
				async () => {
					timeline.unshift(...textEvents('old', 20));
					// Rows up to the old window size show first.
					announce();
					await new Promise((done) => setTimeout(done, 20));
					timeline.unshift(...textEvents('older', 40));
					server.hasMore = false;
					return false;
				}
			);

			renderPreview({ roomId: ROOM });
			const list = screen.getByTestId('conversation-preview');
			fireEvent.click(screen.getByRole('button', { name: LOAD }));
			await screen.findByText('older message 0');

			// Still at the newest message: 64 rows of 100px.
			expect(list.scrollTop).toBe(6400);
		} finally {
			delete (HTMLElement.prototype as any).scrollHeight;
			transport.onMatrixTimeline.mockImplementation(
				() => () => undefined
			);
		}
	});

	it('loads older history for a thread whose rows are not cached yet (#2365)', async () => {
		const timeline = textEvents('new', 50);
		const server = arrange(timeline, true, true);
		transport.loadEarlierMatrixRoomMessages.mockImplementation(async () => {
			timeline.unshift(
				matrixEvent({
					id: '$root',
					sender: LISA,
					body: 'Thread-Anfang'
				})
			);
			server.hasMore = false;
			return false;
		});

		renderPreview({ roomId: ROOM, threadRootId: '$root' });

		await screen.findByText('Thread-Anfang');
	});
});

describe('ConversationPreview: approved author header', () => {
	it('shows canonical header avatars only for visible message authors, latest first', () => {
		arrange([
			matrixEvent({
				id: '$1',
				sender: '@lisa:matrix.example',
				body: 'Older',
				ts: 1
			}),
			matrixEvent({
				id: '$2',
				sender: '@consultant:matrix.example',
				body: 'Latest',
				ts: 2
			}),
			matrixEvent({
				id: '$3',
				sender: '@lisa:matrix.example',
				body: 'Again',
				ts: 1
			})
		]);
		const { container } = renderPreview({ roomId: '!room:matrix.example' });
		const avatars = container.querySelectorAll(
			'.conversationPreview__header [data-cy="participant-avatar"]'
		);
		expect(
			Array.from(avatars).map((avatar) =>
				avatar.getAttribute('data-user-id')
			)
		).toEqual(['@consultant:matrix.example', '@lisa:matrix.example']);
		expect(
			container.querySelector('.participantStack')?.getAttribute('style')
		).toContain('--participant-size: 48px');
	});

	it('updates preview authors on timeline events without exposing technical members', () => {
		arrange([
			matrixEvent({
				id: '$1',
				sender: '@lisa:matrix.example',
				body: 'First',
				ts: 1
			})
		]);
		const { container } = renderPreview({ roomId: '!room:matrix.example' });
		transport.getMatrixRoomMessages.mockReturnValue([
			matrixEvent({
				id: '$2',
				sender: '@consultant:matrix.example',
				body: 'New',
				ts: 2
			})
		]);
		act(() => (transport.onMatrixTimeline.mock.calls[0] as any)[1]());
		expect(
			container
				.querySelector(
					'.conversationPreview__header [data-cy="participant-avatar"]'
				)
				?.getAttribute('data-user-id')
		).toBe('@consultant:matrix.example');
		expect(
			container.querySelector('[data-user-id="@silent:matrix.example"]')
		).toBeNull();
	});
	it('excludes system, group-chat and agency service senders from the preview header', () => {
		arrange([
			matrixEvent({
				id: '$human',
				sender: '@lisa:matrix.example',
				body: 'Visible person'
			}),
			matrixEvent({
				id: '$system',
				sender: '@system:matrix.example',
				body: 'Notice'
			}),
			matrixEvent({
				id: '$group-system',
				sender: '@group-chat-system-40:matrix.example',
				body: 'Group notice'
			}),
			matrixEvent({
				id: '$agency',
				sender: '@agency-12-service:matrix.example',
				body: 'Agency notice'
			})
		]);
		const { container } = renderPreview({ roomId: '!room:matrix.example' });
		expect(
			Array.from(
				container.querySelectorAll(
					'.conversationPreview__header [data-cy="participant-avatar"]'
				)
			).map((avatar) => avatar.getAttribute('data-user-id'))
		).toEqual(['@lisa:matrix.example']);
	});
	it('limits thread-header identities to that thread and excludes unrelated authors', () => {
		arrange([
			matrixEvent({
				id: '$other',
				sender: '@unrelated:matrix.example',
				body: 'Other discussion'
			}),
			matrixEvent({ id: '$root', sender: LISA, body: 'Root' }),
			matrixEvent({
				id: '$reply',
				sender: OWN,
				content: {
					'msgtype': 'm.text',
					'body': 'Reply',
					'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
				}
			})
		]);
		const { container } = renderPreview({
			roomId: '!room:matrix.example',
			threadRootId: '$root'
		});
		expect(
			Array.from(
				container.querySelectorAll(
					'.conversationPreview__header [data-user-id]'
				)
			)
				.map((a) => a.getAttribute('data-user-id'))
				.sort()
		).toEqual([OWN, LISA].sort());
	});
});

describe('ConversationPreview (#1824): writable through the chat rows and composer', () => {
	const ROOM = '!room:matrix.example';
	const capabilities = (
		overrides: Partial<PreviewCapabilities> = {}
	): PreviewCapabilities => ({
		composer: true,
		react: true,
		manageOwn: true,
		threadReply: true,
		readOnlyReason: null,
		contentHidden: false,
		...overrides
	});
	const readOnly = (
		readOnlyReason: PreviewCapabilities['readOnlyReason'],
		overrides: Partial<PreviewCapabilities> = {}
	) =>
		capabilities({
			composer: false,
			react: false,
			manageOwn: false,
			threadReply: false,
			readOnlyReason,
			...overrides
		});
	const t = (key: string) => `notifications.center.preview.${key}`;
	const conversation = (extra: any[] = []) =>
		arrange([
			matrixEvent({ id: '$theirs', sender: LISA, body: 'Von Lisa' }),
			matrixEvent({
				id: '$mine',
				sender: OWN,
				body: '<p>Von <strong>mir</strong></p>'
			}),
			...extra
		]);
	const open = (
		props: Partial<React.ComponentProps<typeof ConversationPreview>> = {},
		wrap: (node: React.ReactElement) => React.ReactElement = (node) => node
	) => {
		const onConversationRead = vi.fn();
		const onOpenConversation = vi.fn();
		const ControlledPreview = () => {
			const [openedThreadRootId, setOpenedThreadRootId] = React.useState<
				string | null
			>(null);
			return (
				<MessageContextShell>
					{wrap(
						<ConversationPreview
							openedThreadRootId={openedThreadRootId}
							roomId={ROOM}
							access={{ capabilities: capabilities() }}
							conversationPath="/sessions/consultant/sessionView/!room:matrix.example/13"
							onConversationRead={onConversationRead}
							onOpenConversation={onOpenConversation}
							{...props}
							onShownThreadChange={(id) => {
								setOpenedThreadRootId(id);
								props.onShownThreadChange?.(id);
							}}
						/>
					)}
				</MessageContextShell>
			);
		};
		const view = render(<ControlledPreview />);
		return { ...view, onConversationRead, onOpenConversation };
	};
	const openMenuOf = (container: HTMLElement, id: string) => {
		const row = container.querySelector(
			`[data-message-id="${id}"]`
		) as HTMLElement;
		fireEvent.click(
			row.querySelector('.messageItem__kebabButton') as HTMLElement
		);
	};
	const menuItem = (label: string) =>
		screen.getByRole('menuitem', { name: label });

	beforeEach(() => {
		composer.props = null;
	});

	it('mounts the chat composer for this conversation, never re-opening an archive', () => {
		conversation();
		open();
		expect(screen.getByTestId('chat-composer')).toBeTruthy();
		expect(composer.props).toMatchObject({
			placeholder: t('composerPlaceholder'),
			draftActionPath:
				'/sessions/consultant/sessionView/!room:matrix.example/13',
			allowDearchive: false,
			threadRootId: null,
			replyTo: null,
			editingMessage: null,
			autoFocusEditor: false
		});
	});

	it('uses the actual counterpart, not a supervising reader, for main-room read status', async () => {
		conversation();
		transport.getMatrixRoom.mockReturnValue({ ...room, myUserId: OWN });
		const build = vi.spyOn(roomTimeline, 'buildRoomTimeline');
		const session = {
			rid: ROOM,
			isGroup: false,
			item: {
				id: 13,
				matrixRoomId: ROOM,
				askerMatrixUserId: LISA,
				consultantMatrixUserId: OWN
			}
		};
		open({ access: { capabilities: capabilities(), session } as any });
		await waitFor(() => expect(build).toHaveBeenCalled());
		expect(build).toHaveBeenLastCalledWith(
			expect.anything(),
			ROOM,
			expect.anything(),
			expect.anything(),
			[LISA]
		);
		build.mockRestore();
	});

	it('sends side-room and team messages where the access says', () => {
		conversation();
		open({
			access: {
				capabilities: capabilities({ threadReply: false }),
				composerTarget: {
					targetRoomId: ROOM,
					targetChannelKind: 'team',
					teamDiscussion: true,
					accent: 'team'
				}
			}
		});
		expect(composer.props).toMatchObject({
			targetRoomId: ROOM,
			targetChannelKind: 'team',
			teamDiscussion: true,
			accent: 'team'
		});
	});

	it.each([
		['supervision', 'supervision'],
		['team', 'team'],
		['main', undefined]
	] as const)(
		'#2976: rows of a %s room follow that room’s AI image check switch',
		(roomKind, sideRoom) => {
			conversation();
			rowProps.last = null;
			open({ access: { capabilities: capabilities(), roomKind } });

			expect(rowProps.last?.sideRoom).toBe(sideRoom);
		}
	);

	it('a successful send reads the conversation — once a receipt went out, and never an active view', async () => {
		conversation();
		transport.markRoomAsRead.mockResolvedValueOnce(false);
		const { onConversationRead } = open();
		await act(async () => composer.props.handleMessageSendSuccess());
		expect(transport.markRoomAsRead).toHaveBeenCalledWith(ROOM);
		expect(onConversationRead).not.toHaveBeenCalled();
		await act(async () => composer.props.handleMessageSendSuccess());
		expect(onConversationRead).toHaveBeenCalledTimes(1);
		expect(activeView).not.toHaveBeenCalled();
	});

	it('opening alone writes nothing and reads nothing', () => {
		conversation();
		open();
		expect(transport.markRoomAsRead).not.toHaveBeenCalled();
		expect(transport.sendTyping).not.toHaveBeenCalled();
		expect(transport.sendReaction).not.toHaveBeenCalled();
		expect(activeView).not.toHaveBeenCalled();
		expect(matrixClient.sendReadReceipt).not.toHaveBeenCalled();
	});

	it('"Mark conversation as read" sends the receipt and says so', async () => {
		conversation();
		const { onConversationRead } = open();
		fireEvent.click(screen.getByRole('button', { name: t('markRead') }));
		expect(await screen.findByRole('status')).toHaveProperty(
			'textContent',
			t('markedRead')
		);
		expect(onConversationRead).toHaveBeenCalledTimes(1);
	});

	it('announces typing like the chat', () => {
		conversation();
		open();
		act(() => composer.props.isTyping(false));
		expect(transport.sendTyping).toHaveBeenLastCalledWith(ROOM, true);
	});

	it('shows a failed send', async () => {
		conversation();
		open();
		act(() => composer.props.onSendError('x', 1));
		expect((await screen.findByRole('alert')).textContent).toBe(
			t('sendFailed')
		);
	});

	it('scrolls the preview timeline when the composer jumps to the newest message', () => {
		conversation();
		open();
		const list = screen.getByTestId('conversation-preview');
		Object.defineProperty(list, 'scrollHeight', { value: 1200 });
		list.scrollTop = 100;

		fireEvent.click(
			screen.getByRole('button', { name: 'Scroll to newest' })
		);

		expect(list.scrollTop).toBe(1200);
	});

	it.each([
		{ roomId: '!other:matrix.example', threadRootId: null },
		{ roomId: ROOM, threadRootId: '$theirs' }
	])(
		'scopes late send feedback when switching to $roomId / $threadRootId',
		async (next) => {
			conversation();
			const onConversationRead = vi.fn();
			const renderRoom = (
				roomId: string,
				threadRootId?: string | null
			) => (
				<MessageContextShell>
					<ConversationPreview
						roomId={roomId}
						threadRootId={threadRootId}
						access={{ capabilities: capabilities() }}
						onConversationRead={onConversationRead}
					/>
				</MessageContextShell>
			);
			const preview = render(renderRoom(ROOM));
			const original = composer.props;
			preview.rerender(renderRoom(next.roomId, next.threadRootId));

			act(() => original.onSendError());
			expect(screen.queryByRole('alert')).toBeNull();

			act(() => composer.props.onSendError());
			await act(async () => original.handleMessageSendSuccess());
			expect(screen.getByRole('alert').textContent).toBe(t('sendFailed'));
			expect(screen.queryByRole('status')).toBeNull();
			expect(onConversationRead).toHaveBeenCalledWith(ROOM);
		}
	);

	it('does not offer room actions when the locally opened thread is disabled', () => {
		conversation();
		open({
			openedThreadRootId: '$theirs',
			access: { capabilities: capabilities({ threadReply: false }) }
		});
		expect(screen.getByText('Von Lisa')).toBeTruthy();
		expect(screen.queryByTestId('chat-composer')).toBeNull();
	});

	it('offers reply, edit and delete on own messages — nothing that leaves the Timeline', () => {
		conversation();
		const { container } = open();
		openMenuOf(container, '$mine');
		expect(menuItem('message.menu.replyDirect')).toBeTruthy();
		expect(menuItem('message.menu.edit')).toBeTruthy();
		expect(menuItem('message.menu.replyThread')).toBeTruthy();
		expect(
			screen.queryByRole('menuitem', { name: 'message.menu.forward' })
		).toBeNull();
		expect(
			screen.queryByRole('menuitem', { name: 'message.menu.markText' })
		).toBeNull();
	});

	it('reply hands the chat reply context to the composer', () => {
		conversation();
		const { container } = open();
		openMenuOf(container, '$theirs');
		fireEvent.click(menuItem('message.menu.replyDirect'));
		expect(composer.props.replyTo).toMatchObject({
			eventId: '$theirs',
			text: 'Von Lisa'
		});
	});

	it('edit hands the composer the message as composer HTML, formatting kept', () => {
		conversation();
		const { container } = open();
		openMenuOf(container, '$mine');
		fireEvent.click(menuItem('message.menu.edit'));
		expect(composer.props.editingMessage.eventId).toBe('$mine');
		expect(composer.props.editingMessage.text).toContain(
			'<strong>mir</strong>'
		);
	});

	it('opens a thread inside the preview and answers there', () => {
		conversation([
			matrixEvent({
				id: '$t1',
				sender: LISA,
				content: {
					'msgtype': 'm.text',
					'body': 'Im Thread',
					'm.relates_to': {
						rel_type: 'm.thread',
						event_id: '$theirs'
					}
				}
			})
		]);
		const onShownThreadChange = vi.fn();
		const { container } = open({ onShownThreadChange });
		const entry = container.querySelector(
			'[data-cy="thread-entry"]'
		) as HTMLElement;
		expect(entry.tagName).toBe('BUTTON');
		fireEvent.click(entry);
		expect(onShownThreadChange).toHaveBeenLastCalledWith('$theirs');
		expect(composer.props.threadRootId).toBe('$theirs');
		fireEvent.click(
			screen.getByRole('button', { name: t('backToConversation') })
		);
		expect(onShownThreadChange).toHaveBeenLastCalledWith(null);
		expect(composer.props.threadRootId).toBeNull();
	});

	it('deletes through the chat confirmation when the tenant allows it, and reads', async () => {
		conversation();
		const overlayRoot = document.createElement('div');
		overlayRoot.id = 'overlay';
		document.body.appendChild(overlayRoot);
		const { container, onConversationRead } = open({}, (node) => (
			<ModalProvider>
				<ServerSettingsContext.Provider
					value={
						{
							settings: [],
							settingsReady: true,
							getSetting: () => ({ value: true })
						} as any
					}
				>
					{node}
				</ServerSettingsContext.Provider>
			</ModalProvider>
		));
		openMenuOf(container, '$mine');
		fireEvent.click(menuItem('message.menu.delete'));
		expect(transport.redactMessage).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'message.delete.overlay.confirm'
			})
		);
		await waitFor(() =>
			expect(transport.redactMessage).toHaveBeenCalledWith({
				matrixRoomId: ROOM,
				targetEventId: '$mine'
			})
		);
		await waitFor(() => expect(onConversationRead).toHaveBeenCalled());
		overlayRoot.remove();
	});

	it('reacts through the chat reaction pill, and reads', async () => {
		conversation([
			matrixEvent({
				id: '$r1',
				sender: LISA,
				type: 'm.reaction',
				content: {
					'm.relates_to': {
						rel_type: 'm.annotation',
						event_id: '$theirs',
						key: '👍'
					}
				}
			})
		]);
		const { container, onConversationRead } = open();
		const pill = container.querySelector(
			'.messageItem__reactionPill'
		) as HTMLElement;
		expect(pill.tagName).toBe('BUTTON');
		fireEvent.click(pill);
		await waitFor(() =>
			expect(transport.sendReaction).toHaveBeenCalledWith({
				matrixRoomId: ROOM,
				targetEventId: '$theirs',
				key: '👍'
			})
		);
		await waitFor(() => expect(onConversationRead).toHaveBeenCalled());
	});

	it('shows a failed reaction', async () => {
		conversation([
			matrixEvent({
				id: '$r1',
				sender: LISA,
				type: 'm.reaction',
				content: {
					'm.relates_to': {
						rel_type: 'm.annotation',
						event_id: '$theirs',
						key: '👍'
					}
				}
			})
		]);
		transport.sendReaction.mockRejectedValueOnce(new Error('403'));
		const { container } = open();
		fireEvent.click(
			container.querySelector('.messageItem__reactionPill') as HTMLElement
		);
		expect((await screen.findByRole('alert')).textContent).toBe(
			t('actionFailed')
		);
	});

	it('keeps a failed reaction out of a thread opened after the action began', async () => {
		conversation([
			matrixEvent({
				id: '$r1',
				sender: LISA,
				type: 'm.reaction',
				content: {
					'm.relates_to': {
						rel_type: 'm.annotation',
						event_id: '$theirs',
						key: '👍'
					}
				}
			})
		]);
		let rejectReaction = () => {};
		transport.sendReaction.mockReturnValueOnce(
			new Promise((_, reject) => {
				rejectReaction = () => reject(new Error('403'));
			})
		);
		const preview = (threadRootId?: string) => (
			<MessageContextShell>
				<ConversationPreview
					roomId={ROOM}
					threadRootId={threadRootId}
					access={{ capabilities: capabilities() }}
				/>
			</MessageContextShell>
		);
		const { container, rerender } = render(preview());
		fireEvent.click(
			container.querySelector('.messageItem__reactionPill') as HTMLElement
		);
		rerender(preview('$theirs'));
		await act(async () => rejectReaction());
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('supervisor: reacts through the menu’s quick reactions, no composer', () => {
		conversation();
		const { container } = open({
			access: {
				capabilities: readOnly('supervisor', { react: true })
			}
		});
		expect(screen.queryByTestId('chat-composer')).toBeNull();
		expect(screen.getByText(t('supervisorNoComposer'))).toBeTruthy();
		openMenuOf(container, '$theirs');
		expect(
			screen.queryByRole('menuitem', { name: 'message.menu.replyDirect' })
		).toBeNull();
	});

	it('co-access: the chat’s read-only notice, no receipt, no actions', () => {
		conversation();
		const { container } = open({
			access: {
				capabilities: readOnly('coAccess'),
				caseHandoverStatus: {
					expiresAt: '2026-11-01T00:00:00Z'
				} as any
			}
		});
		expect(screen.queryByTestId('chat-composer')).toBeNull();
		expect(
			screen.getByText('caseHandover.readOnly.noticeUntil')
		).toBeTruthy();
		expect(
			screen.queryByRole('button', { name: t('markRead') })
		).toBeNull();
		expect(container.querySelector('.messageItem__kebabButton')).toBeNull();
	});

	it('curtained: shows nothing of the conversation', () => {
		conversation();
		const { container } = open({
			access: {
				capabilities: readOnly('curtained', { contentHidden: true })
			}
		});
		expect(container.querySelector('.messageItem')).toBeNull();
		expect(screen.getByText(t('curtained'))).toBeTruthy();
	});

	it('#2924: while the lookups are pending it shows one quiet busy pane, not a "not yours" notice that flips to the chat', () => {
		conversation();
		open({
			access: {
				capabilities: readOnly('sessionUnknown', {
					contentHidden: true
				}),
				settled: false
			}
		});
		expect(screen.queryByText(t('hiddenNotYours'))).toBeNull();
		expect(screen.queryByText(t('unavailable'))).toBeNull();
		expect(screen.queryByTestId('chat-composer')).toBeNull();
		expect(screen.getByRole('status').textContent).toBe(t('loading'));
	});

	it('#2924 review: a lookup that never answers ends in the notice after the bound, not a blank pane', () => {
		vi.useFakeTimers();
		try {
			conversation();
			open({
				access: {
					capabilities: readOnly('sessionUnknown', {
						contentHidden: true
					}),
					settled: false
				}
			});
			expect(screen.getByRole('status').textContent).toBe(t('loading'));
			act(() => {
				vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS);
			});
			expect(screen.queryByText(t('loading'))).toBeNull();
			// The fail-closed result the pane showed before #2924.
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
		} finally {
			vi.useRealTimers();
		}
	});

	it('#2924: a settled answer for a room the client holds never shows "not available yet" before its messages', () => {
		conversation();
		// A pending answer hides the room; settling then reads its messages.
		const Pane = ({ settled }: { settled: boolean }) => (
			<MessageContextShell>
				<ConversationPreview
					roomId={ROOM}
					access={
						settled
							? { capabilities: capabilities() }
							: {
									capabilities: readOnly('sessionUnknown', {
										contentHidden: true
									}),
									settled: false
								}
					}
				/>
			</MessageContextShell>
		);
		const view = render(<Pane settled={false} />);
		// Every node the update put on screen, also those of the first commit.
		const shownNotices: string[] = [];
		const collect = (records: MutationRecord[]) =>
			records.forEach((record) =>
				record.addedNodes.forEach((node) => {
					if (node.textContent?.includes(t('unavailable'))) {
						shownNotices.push(node.textContent);
					}
				})
			);
		const observer = new MutationObserver(collect);
		observer.observe(view.container, { childList: true, subtree: true });
		view.rerender(<Pane settled />);
		collect(observer.takeRecords());
		observer.disconnect();
		expect(screen.getByText('Von Lisa')).toBeTruthy();
		expect(shownNotices).toEqual([]);
	});

	it('#2924: a room that arrives without a client event is read on the next render, not left loading', () => {
		conversation();
		transport.getMatrixRoom.mockReturnValue(null);
		const Pane = () => (
			<MessageContextShell>
				<ConversationPreview
					roomId={ROOM}
					access={{ capabilities: capabilities() }}
				/>
			</MessageContextShell>
		);
		const view = render(<Pane />);
		expect(screen.getByText(t('unavailable'))).toBeTruthy();
		// The client now holds the room; no Room or sync event reached us.
		transport.getMatrixRoom.mockReturnValue(room);
		view.rerender(<Pane />);
		expect(screen.getByText('Von Lisa')).toBeTruthy();
	});

	/** The shared loader, shown after its short delay; its label is visible. */
	const expectVisibleLoading = (container: HTMLElement) => {
		// Exactly one status, the loader itself, from the first render on.
		const statuses = container.querySelectorAll(
			'.conversationPreview--pending [role="status"], .conversationPreview--pending output'
		);
		expect(statuses).toHaveLength(1);
		const loader = statuses[0];
		expect(loader.classList.contains('loading')).toBe(true);
		expect(loader.getAttribute('aria-label')).toBe(t('loading'));
		expect(container.querySelector('.loading__label')?.textContent).toBe(
			t('loading')
		);
	};

	it('#2924: while the first sync has not stored the room, a message card shows the loader instead of "not available yet"', () => {
		vi.useFakeTimers();
		try {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			transport.isMatrixRoomPending.mockReturnValue(true);
			const Pane = () => (
				<MessageContextShell>
					<ConversationPreview
						roomId={ROOM}
						access={{ capabilities: capabilities() }}
					/>
				</MessageContextShell>
			);
			const view = render(<Pane />);
			expect(screen.queryByText(t('unavailable'))).toBeNull();
			expectVisibleLoading(view.container);
			act(() => {
				vi.advanceTimersByTime(PREVIEW_SETTLE_FALLBACK_MS);
			});
			expect(screen.queryByText(t('unavailable'))).toBeNull();
			// The sync stores the room: the chat, with no notice in between.
			transport.getMatrixRoom.mockReturnValue(room);
			transport.isMatrixRoomPending.mockReturnValue(false);
			view.rerender(<Pane />);
			expect(screen.getByText('Von Lisa')).toBeTruthy();
		} finally {
			transport.isMatrixRoomPending.mockReturnValue(false);
			vi.useRealTimers();
		}
	});

	it('#2924: a first sync that never stores the room ends in "not available yet", not an endless loading state', () => {
		vi.useFakeTimers();
		try {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			transport.isMatrixRoomPending.mockReturnValue(true);
			const { container } = open();
			expectVisibleLoading(container);
			act(() => {
				vi.advanceTimersByTime(MATRIX_ROOM_LOADING_MS);
			});
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
		} finally {
			transport.isMatrixRoomPending.mockReturnValue(false);
			vi.useRealTimers();
		}
	});

	/** A preview whose props the test changes in place, like the pane does. */
	const renderSwitchable = (props: {
		roomId: string;
		access?: ConversationPreviewAccess;
	}) => {
		const Pane = (current: typeof props) => (
			<MessageContextShell>
				<ConversationPreview
					roomId={current.roomId}
					access={current.access ?? { capabilities: capabilities() }}
				/>
			</MessageContextShell>
		);
		const view = render(<Pane {...props} />);
		return {
			...view,
			show: (next: typeof props) => view.rerender(<Pane {...next} />)
		};
	};

	it('#2953 review: a card visited again during the same sync gets a fresh wait (A → B → A)', () => {
		vi.useFakeTimers();
		try {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			transport.isMatrixRoomPending.mockReturnValue(true);
			const view = renderSwitchable({ roomId: ROOM });
			act(() => {
				vi.advanceTimersByTime(MATRIX_ROOM_LOADING_MS);
			});
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
			view.show({ roomId: '!other:matrix.example' });
			view.show({ roomId: ROOM });
			expect(screen.queryByText(t('unavailable'))).toBeNull();
			expectVisibleLoading(view.container);
		} finally {
			transport.isMatrixRoomPending.mockReturnValue(false);
			vi.useRealTimers();
		}
	});

	it('#2953 review: room A timed out on client X; client Y, still syncing, replaces X: a fresh wait, no immediate "not available yet"', () => {
		vi.useFakeTimers();
		try {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			transport.isMatrixRoomPending.mockReturnValue(true);
			const listeners = new Set<() => void>();
			let current: object = { ...matrixClient, on: vi.fn() };
			setMatrixClientServiceRef({
				getClient: () => current,
				onClientChange: (listener: () => void) => {
					listeners.add(listener);
					return () => listeners.delete(listener);
				}
			} as any);
			const view = renderSwitchable({ roomId: ROOM });
			act(() => {
				vi.advanceTimersByTime(MATRIX_ROOM_LOADING_MS);
			});
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
			// Token refresh: client Y replaces X and is still in its first sync.
			act(() => {
				current = { ...matrixClient, on: vi.fn() };
				listeners.forEach((listener) => listener());
			});
			expect(screen.queryByText(t('unavailable'))).toBeNull();
			expectVisibleLoading(view.container);
		} finally {
			transport.isMatrixRoomPending.mockReturnValue(false);
			vi.useRealTimers();
		}
	});

	/** Every "not available yet" notice put on screen while `act` runs. */
	const watchNotices = (container: HTMLElement) => {
		const shown: string[] = [];
		const collect = (records: MutationRecord[]) =>
			records.forEach((record) =>
				record.addedNodes.forEach((node) => {
					if (node.textContent?.includes(t('unavailable'))) {
						shown.push(node.textContent);
					}
				})
			);
		const observer = new MutationObserver(collect);
		observer.observe(container, { childList: true, subtree: true });
		return () => {
			collect(observer.takeRecords());
			observer.disconnect();
			return shown;
		};
	};

	describe('#2924 B: the Matrix client starts after a reload', () => {
		/** Time since navigation, as the browser counts it, follows the clock. */
		const youngPage = (sinceLoad = 1000) => {
			const loadedAt = Date.now() - sinceLoad;
			vi.spyOn(performance, 'now').mockImplementation(
				() => Date.now() - loadedAt
			);
		};
		beforeEach(() => youngPage());
		afterEach(() => vi.restoreAllMocks());

		it('#2924 B: while the Matrix client does not exist yet, a message card shows the loader, not "not available yet"', () => {
			conversation();
			setMatrixClientServiceRef(null);
			transport.getMatrixRoom.mockReturnValue(null);
			const view = renderSwitchable({ roomId: ROOM });
			expect(screen.queryByText(t('unavailable'))).toBeNull();
			expectVisibleLoading(view.container);
		});

		it('#2924 B: the client is published once it has started; the room is there: the chat, the pane changes once', () => {
			conversation();
			setMatrixClientServiceRef(null);
			transport.getMatrixRoom.mockReturnValue(null);
			const Pane = ({ service }: { service: any }) => (
				<MatrixClientContext.Provider
					value={{
						matrixClientService: service,
						setMatrixClientService: () => undefined
					}}
				>
					<MessageContextShell>
						<ConversationPreview
							roomId={ROOM}
							access={{ capabilities: capabilities() }}
						/>
					</MessageContextShell>
				</MatrixClientContext.Provider>
			);
			const view = render(<Pane service={null} />);
			expectVisibleLoading(view.container);
			const notices = watchNotices(view.container);
			// As AuthenticatedApp does: the started service, then its context.
			const service = {
				getClient: () => matrixClient,
				onClientChange: () => () => undefined
			};
			setMatrixClientServiceRef(service as any);
			transport.getMatrixRoom.mockReturnValue(room);
			view.rerender(<Pane service={service} />);
			expect(screen.getByText('Von Lisa')).toBeTruthy();
			expect(notices()).toEqual([]);
		});

		it('#2924 B: a client announced by the service re-renders the pane: the chat, the pane changes once', () => {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			const listeners = new Set<(client: unknown) => void>();
			let current: object | null = null;
			setMatrixClientServiceRef({
				getClient: () => current,
				onClientChange: (listener: (client: unknown) => void) => {
					listeners.add(listener);
					return () => listeners.delete(listener);
				}
			} as any);
			const view = renderSwitchable({ roomId: ROOM });
			expectVisibleLoading(view.container);
			const notices = watchNotices(view.container);
			act(() => {
				current = { ...matrixClient, on: vi.fn() };
				transport.getMatrixRoom.mockReturnValue(room);
				listeners.forEach((listener) => listener(current));
			});
			expect(screen.getByText('Von Lisa')).toBeTruthy();
			expect(notices()).toEqual([]);
		});

		it('#2971 review: a client announced between render and subscription is read too', () => {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			let current: object | null = null;
			setMatrixClientServiceRef({
				getClient: () => current,
				onClientChange: () => {
					// The client was announced right before this subscription,
					// so the listener itself never hears about it. It has
					// synced and does not hold the room.
					current = { ...matrixClient, on: vi.fn() };
					return () => undefined;
				}
			} as any);
			renderSwitchable({ roomId: ROOM });
			// Read on the next render: no longer "starting", so the notice.
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
		});

		it('#2924 B: still no Matrix client after the wait: "not available yet"', () => {
			vi.useFakeTimers();
			try {
				conversation();
				setMatrixClientServiceRef(null);
				transport.getMatrixRoom.mockReturnValue(null);
				const view = renderSwitchable({ roomId: ROOM });
				expectVisibleLoading(view.container);
				act(() => {
					vi.advanceTimersByTime(MATRIX_ROOM_LOADING_MS);
				});
				expect(screen.getByText(t('unavailable'))).toBeTruthy();
			} finally {
				vi.useRealTimers();
			}
		});

		it('#2971 review: the client appears at 29 s, the room at 33 s: loader, then the chat, no notice in between', () => {
			vi.useFakeTimers();
			// Clicked right after the reload.
			youngPage(0);
			try {
				conversation();
				setMatrixClientServiceRef(null);
				transport.getMatrixRoom.mockReturnValue(null);
				const Pane = ({ service }: { service: any }) => (
					<MatrixClientContext.Provider
						value={{
							matrixClientService: service,
							setMatrixClientService: () => undefined
						}}
					>
						<MessageContextShell>
							<ConversationPreview
								roomId={ROOM}
								access={{ capabilities: capabilities() }}
							/>
						</MessageContextShell>
					</MatrixClientContext.Provider>
				);
				const view = render(<Pane service={null} />);
				expectVisibleLoading(view.container);
				const notices = watchNotices(view.container);
				act(() => {
					vi.advanceTimersByTime(29000);
				});
				// The started service is published; its first sync runs.
				transport.isMatrixRoomPending.mockReturnValue(true);
				const service = {
					getClient: () => matrixClient,
					onClientChange: () => () => undefined
				};
				setMatrixClientServiceRef(service as any);
				view.rerender(<Pane service={service} />);
				act(() => {
					vi.advanceTimersByTime(4000);
				});
				expectVisibleLoading(view.container);
				// The first sync brings the room at 33 s.
				transport.isMatrixRoomPending.mockReturnValue(false);
				transport.getMatrixRoom.mockReturnValue(room);
				view.rerender(<Pane service={service} />);
				expect(screen.getByText('Von Lisa')).toBeTruthy();
				expect(notices()).toEqual([]);
			} finally {
				transport.isMatrixRoomPending.mockReturnValue(false);
				vi.useRealTimers();
			}
		});

		it('#2971 sweep: a client the context already carries counts, even before the registry has it', () => {
			conversation();
			setMatrixClientServiceRef(null);
			transport.getMatrixRoom.mockReturnValue(null);
			// The context's client has synced and does not hold the room.
			const view = render(
				<MatrixClientContext.Provider
					value={{
						matrixClientService: {
							getClient: () => matrixClient,
							onClientChange: () => () => undefined
						} as any,
						setMatrixClientService: () => undefined
					}}
				>
					<MessageContextShell>
						<ConversationPreview
							roomId={ROOM}
							access={{ capabilities: capabilities() }}
						/>
					</MessageContextShell>
				</MatrixClientContext.Provider>
			);
			// Not "starting": the notice at once, no loader.
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
			expect(view.container.querySelector('.loading')).toBeNull();
		});

		it('#2971 review: an old page without a Matrix client (none configured, start failed or stopped) says "not available yet" at once', () => {
			conversation();
			setMatrixClientServiceRef(null);
			transport.getMatrixRoom.mockReturnValue(null);
			vi.spyOn(performance, 'now').mockReturnValue(
				MATRIX_ROOM_LOADING_MS + 30000
			);
			const view = renderSwitchable({ roomId: ROOM });
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
			expect(view.container.querySelector('.loading')).toBeNull();
		});
	});

	it('#2953 review: the quiet lookup wait does not use up the loading wait', () => {
		vi.useFakeTimers();
		try {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			transport.isMatrixRoomPending.mockReturnValue(true);
			const view = renderSwitchable({
				roomId: ROOM,
				access: { capabilities: capabilities(), settled: false }
			});
			// The lookups answer after 1.5 s; the pane is quiet meanwhile.
			act(() => {
				vi.advanceTimersByTime(1500);
			});
			view.show({
				roomId: ROOM,
				access: { capabilities: capabilities() }
			});
			// 30.5 s after the click, 29 s after the lookups answered.
			act(() => {
				vi.advanceTimersByTime(MATRIX_ROOM_LOADING_MS - 1000);
			});
			expect(screen.queryByText(t('unavailable'))).toBeNull();
			expectVisibleLoading(view.container);
		} finally {
			transport.isMatrixRoomPending.mockReturnValue(false);
			vi.useRealTimers();
		}
	});

	it('#2953 review: a later first sync (a replaced client) loads again, even after an earlier wait ran out', () => {
		vi.useFakeTimers();
		try {
			conversation();
			transport.getMatrixRoom.mockReturnValue(null);
			transport.isMatrixRoomPending.mockReturnValue(true);
			const Pane = () => (
				<MessageContextShell>
					<ConversationPreview
						roomId={ROOM}
						access={{ capabilities: capabilities() }}
					/>
				</MessageContextShell>
			);
			const view = render(<Pane />);
			act(() => {
				vi.advanceTimersByTime(MATRIX_ROOM_LOADING_MS);
			});
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
			// The room arrives late...
			transport.getMatrixRoom.mockReturnValue(room);
			transport.isMatrixRoomPending.mockReturnValue(false);
			view.rerender(<Pane />);
			expect(screen.getByText('Von Lisa')).toBeTruthy();
			// ...then the client is replaced and syncs from scratch.
			transport.getMatrixRoom.mockReturnValue(null);
			transport.isMatrixRoomPending.mockReturnValue(true);
			view.rerender(<Pane />);
			expect(screen.queryByText(t('unavailable'))).toBeNull();
			expectVisibleLoading(view.container);
		} finally {
			transport.isMatrixRoomPending.mockReturnValue(false);
			vi.useRealTimers();
		}
	});

	it('archived: says so and opens the conversation on request, without a page reload', () => {
		conversation();
		const { onOpenConversation } = open({
			access: { capabilities: readOnly('archived') }
		});
		expect(screen.queryByTestId('chat-composer')).toBeNull();
		expect(screen.getByText(t('archivedOpenToReply'))).toBeTruthy();
		expect(screen.queryByRole('link')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: t('openToReply') }));
		expect(onOpenConversation).toHaveBeenCalledTimes(1);
	});

	it.each([
		['notJoined', 'notJoined'],
		['teamClosed', 'teamClosed'],
		['threadsDisabled', 'threadsDisabled']
	] as const)('%s: explains why', (reason, key) => {
		conversation();
		open({ access: { capabilities: readOnly(reason) } });
		expect(screen.getByText(t(key))).toBeTruthy();
	});

	it('a write that settles after switching rooms reads its own room, not the new one', async () => {
		conversation([
			matrixEvent({
				id: '$r1',
				sender: LISA,
				type: 'm.reaction',
				content: {
					'm.relates_to': {
						rel_type: 'm.annotation',
						event_id: '$theirs',
						key: '👍'
					}
				}
			})
		]);
		let settle: (value: unknown) => void = () => undefined;
		transport.sendReaction.mockReturnValueOnce(
			new Promise((resolve) => {
				settle = resolve;
			}) as any
		);
		const onConversationRead = vi.fn();
		const preview = (roomId: string) => (
			<MessageContextShell>
				<ConversationPreview
					roomId={roomId}
					access={{ capabilities: capabilities() }}
					onConversationRead={onConversationRead}
				/>
			</MessageContextShell>
		);
		const { container, rerender } = render(preview(ROOM));
		fireEvent.click(
			container.querySelector('.messageItem__reactionPill') as HTMLElement
		);
		rerender(preview('!other:matrix.example'));
		await act(async () => settle({ success: true }));
		expect(transport.markRoomAsRead).toHaveBeenCalledTimes(1);
		expect(transport.markRoomAsRead).toHaveBeenCalledWith(ROOM);
		expect(onConversationRead).toHaveBeenCalledWith(ROOM);
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('a send reads the room it was written in', async () => {
		conversation();
		const { onConversationRead } = open();
		await act(async () => composer.props.handleMessageSendSuccess());
		expect(onConversationRead).toHaveBeenCalledWith(ROOM);
	});

	it.each([
		['enquiry', 'enquiryOpenToAccept'],
		['consentGate', 'consentOpenToContinue']
	] as const)('%s: explains why', (reason, key) => {
		conversation();
		open({ access: { capabilities: readOnly(reason) } });
		expect(screen.getByText(t(key))).toBeTruthy();
	});

	describe('third review round (#1824)', () => {
		it('says so when "Mark conversation as read" sent no receipt', async () => {
			conversation();
			transport.markRoomAsRead.mockResolvedValueOnce(false);
			open();
			fireEvent.click(
				screen.getByRole('button', { name: t('markRead') })
			);
			expect((await screen.findByRole('alert')).textContent).toBe(
				t('actionFailed')
			);
		});

		// An ended live chat cannot be replied to anywhere (Frank, 11 Dec 2026).
		it('liveChatEnded: says the chat has ended, no "open to reply" promise', () => {
			conversation();
			open({ access: { capabilities: readOnly('liveChatEnded') } });
			expect(
				screen.getByText('archive.submitInfo.liveChatMessage')
			).toBeTruthy();
			expect(
				screen.queryByRole('button', { name: t('openToReply') })
			).toBeNull();
		});

		// Frank, 23 Dec 2026: nobody reads an answer to an expired guest.
		it('guestExpired: says the guest access has expired, offers no composer and no "open to reply"', () => {
			conversation();
			const { container } = open({
				access: { capabilities: readOnly('guestExpired') }
			});
			expect(
				screen.getByText('temporaryAccount.expiredNotice')
			).toBeTruthy();
			expect(screen.queryByTestId('chat-composer')).toBeNull();
			expect(
				container.querySelector('.messageItem__kebabButton')
			).toBeNull();
			expect(
				screen.queryByRole('button', { name: t('openToReply') })
			).toBeNull();
		});

		// FE#2974: the chat waits for its deletion; nobody writes.
		it('pendingDeletion: says read only, offers no composer and no "open to reply"', () => {
			conversation();
			const { container } = open({
				access: { capabilities: readOnly('pendingDeletion') }
			});
			expect(
				screen.getByText('sessionDeletion.counsellor.readOnly')
			).toBeTruthy();
			expect(screen.queryByTestId('chat-composer')).toBeNull();
			expect(
				container.querySelector('.messageItem__kebabButton')
			).toBeNull();
			expect(
				screen.queryByRole('button', { name: t('openToReply') })
			).toBeNull();
		});

		it.each(['supervisor', 'teamClosed', 'notJoined', 'coAccess'] as const)(
			'%s: no "open to reply" promise',
			(reason) => {
				conversation();
				open({ access: { capabilities: readOnly(reason) } });
				expect(
					screen.queryByRole('button', { name: t('openToReply') })
				).toBeNull();
			}
		);

		it.each(['archived', 'enquiry', 'consentGate'] as const)(
			'%s: offers to open the conversation',
			(reason) => {
				conversation();
				open({ access: { capabilities: readOnly(reason) } });
				expect(
					screen.getByRole('button', { name: t('openToReply') })
				).toBeTruthy();
			}
		);

		it('not joined: no read receipt is offered', () => {
			conversation();
			open({ access: { capabilities: readOnly('notJoined') } });
			expect(
				screen.queryByRole('button', { name: t('markRead') })
			).toBeNull();
		});

		it('never reads cached room messages or subscribes when the viewer cannot join', () => {
			conversation();
			const { container } = open({
				access: {
					capabilities: readOnly('notJoined', { contentHidden: true })
				}
			});
			expect(transport.getMatrixRoomMessages).not.toHaveBeenCalled();
			expect(transport.onMatrixTimeline).not.toHaveBeenCalled();
			expect(container.querySelector('.messageItem')).toBeNull();
			expect(screen.getByText(t('notJoined'))).toBeTruthy();
		});

		it('unknown session: shows nothing of the conversation, neutrally', () => {
			conversation();
			const { container } = open({
				access: {
					capabilities: readOnly('sessionUnknown', {
						contentHidden: true
					})
				}
			});
			expect(container.querySelector('.messageItem')).toBeNull();
			expect(screen.getByText(t('unavailable'))).toBeTruthy();
		});
	});
});

it('uses the preview session agency policy without registering an active conversation', async () => {
	arrange([
		matrixEvent({
			id: '$image',
			sender: OWN,
			content: {
				msgtype: 'm.image',
				body: 'preview-photo.png',
				url: 'https://fixture.invalid/photo.png',
				info: { mimetype: 'image/png' }
			}
		})
	]);
	vi.mocked(fetchData).mockResolvedValueOnce([
		conversationAgency(
			101,
			canonicalAgencySettings({ featureMediaInlineDisplayEnabled: false })
		)
	]);
	render(
		<MessageContextShell>
			<SessionsDataContext.Provider
				value={{
					sessions: [
						conversationSessionListItem('!room:matrix.example')
					],
					ready: true,
					dispatch: () => {}
				}}
			>
				<ConversationPreview roomId="!room:matrix.example" />
			</SessionsDataContext.Provider>
		</MessageContextShell>
	);
	await waitFor(() => expect(fetchData).toHaveBeenCalledTimes(1));
	expect(screen.queryByRole('img', { name: 'preview-photo.png' })).toBeNull();
	expect(screen.getByText('preview-photo.png')).toBeTruthy();
	expect(activeView).not.toHaveBeenCalled();
	expect(transport.markRoomAsRead).not.toHaveBeenCalled();
});

it('keeps inline media closed when an unknown preview room has no resolved agency', () => {
	arrange([
		matrixEvent({
			id: '$unknown-image',
			sender: OWN,
			content: {
				msgtype: 'm.image',
				body: 'unknown-photo.png',
				url: 'https://fixture.invalid/unknown-photo.png',
				info: { mimetype: 'image/png' }
			}
		})
	]);
	renderPreview({ roomId: '!room:matrix.example' });
	expect(screen.queryByRole('img', { name: 'unknown-photo.png' })).toBeNull();
	expect(screen.getByText('unknown-photo.png')).toBeTruthy();
	expect(fetchData).not.toHaveBeenCalled();
});

describe('ConversationPreview (#2365): loads history on its own when it shows too little', () => {
	const ROOM = '!room:matrix.example';

	/** jsdom has no layout: say how tall the message list and its rows are. */
	const sizeList = (clientHeight: number, scrollHeight: number) => {
		vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(
			clientHeight
		);
		vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(
			scrollHeight
		);
	};
	afterEach(() => vi.restoreAllMocks());

	const olderPageFor = (timeline: any[], server: { hasMore: boolean }) =>
		transport.loadEarlierMatrixRoomMessages.mockImplementation(async () => {
			timeline.unshift(...textEvents('old', 3));
			server.hasMore = false;
			return false;
		});

	it('fills a pane that a few cached rows do not fill', async () => {
		sizeList(600, 200);
		const timeline = textEvents('new', 4);
		const server = arrange(timeline, true, true);
		olderPageFor(timeline, server);

		renderPreview({ roomId: ROOM });

		await screen.findByText('old message 0');
		expect(transport.loadEarlierMatrixRoomMessages).toHaveBeenCalledTimes(
			1
		);
	});

	it('loads when the client holds no message at all', async () => {
		const timeline: any[] = [];
		const server = arrange(timeline, true, true);
		olderPageFor(timeline, server);

		renderPreview({ roomId: ROOM });

		await screen.findByText('old message 0');
	});

	it('loads when room state cut the sync window short', async () => {
		sizeList(600, 900);
		transport.matrixRoomWindowHoldsStateBeforeMoreHistory.mockReturnValueOnce(
			true
		);
		const timeline = textEvents('new', 4);
		const server = arrange(timeline, true, true);
		olderPageFor(timeline, server);

		renderPreview({ roomId: ROOM });

		await screen.findByText('old message 0');
	});

	it('asks for nothing while the access lookups are pending', async () => {
		arrange([], true, true);

		renderPreview({
			roomId: ROOM,
			access: {
				settled: false,
				capabilities: { contentHidden: false } as any
			},
			pendingFallbackMs: null
		});
		await act(async () => undefined);

		expect(transport.loadEarlierMatrixRoomMessages).not.toHaveBeenCalled();
	});

	it('leaves a filled pane alone', async () => {
		sizeList(600, 900);
		arrange(textEvents('new', 30), true, true);

		renderPreview({ roomId: ROOM });
		await act(async () => undefined);

		expect(transport.loadEarlierMatrixRoomMessages).not.toHaveBeenCalled();
	});

	it('stops after a few pages that add nothing to show', async () => {
		arrange([], true, true);

		renderPreview({ roomId: ROOM });

		await waitFor(() =>
			expect(
				transport.loadEarlierMatrixRoomMessages
			).toHaveBeenCalledTimes(3)
		);
		await act(async () => undefined);
		expect(transport.loadEarlierMatrixRoomMessages).toHaveBeenCalledTimes(
			3
		);
	});

	it('says that loading failed and does not retry on its own', async () => {
		arrange([], true, true);
		transport.loadEarlierMatrixRoomMessages.mockRejectedValue(
			new Error('503')
		);

		renderPreview({ roomId: ROOM });

		await screen.findByRole('alert');
		expect(transport.loadEarlierMatrixRoomMessages).toHaveBeenCalledTimes(
			1
		);
	});
});
