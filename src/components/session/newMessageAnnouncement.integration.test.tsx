// @vitest-environment oriso-jsdom
/**
 * Screen readers hear each message that arrives (WCAG 4.1.3) through one
 * hidden status line, fed only by real arrivals: never by the history the
 * chat opens on, older pages or the reader's own messages.
 */
import React from 'react';
import { act, fireEvent, render, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { SessionItemComponent, TypingUser } from './SessionItemComponent';
import {
	ActiveSessionContext,
	NotificationsContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from './sessionHelpers';

const ROOM_ID = '!session:matrix.example.org';
const ASKER_ID = '@enc.mfxg63s7gi3q:matrix.example.org';
const COUNSELLOR_ID = '@counsellor1:matrix.example.org';

vi.hoisted(() => {
	Element.prototype.scrollTo = () => {};
});
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, values?: { name?: string; text?: string }) =>
			values?.name !== undefined
				? `${key}|${values.name}|${values.text ?? ''}`
				: key,
		i18n: { language: 'en' }
	})
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');
	return {
		AUTHORITIES: {
			ASKER_DEFAULT: 'AUTHORIZATION_USER_DEFAULT',
			CONSULTANT_DEFAULT: 'AUTHORIZATION_CONSULTANT_DEFAULT'
		},
		hasUserAuthority: (authority: string, userData: any) =>
			Boolean(userData?.grantedAuthorities?.includes(authority)),
		getContact: (session: any) => session?.user ?? null,
		useTenant: () => ({}),
		useConsultingType: () => null,
		NOTIFICATION_TYPE_INFO: 'INFO',
		NotificationsContext: ReactModule.createContext({
			addEventNotification: () => {}
		}),
		UserDataContext: ReactModule.createContext(null),
		SessionTypeContext: ReactModule.createContext(null),
		ActiveSessionContext: ReactModule.createContext(null),
		LocaleContext: ReactModule.createContext({ locale: 'en' })
	};
});

vi.mock('../../hooks/useMatrixRoomVersion', () => ({
	useMatrixRoomVersion: () => 0
}));
vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({ matrixClientService: undefined })
}));
vi.mock('../../globalState/provider/LegalLinksProvider', async () => {
	const ReactModule = await import('react');
	return { LegalLinksContext: ReactModule.createContext([]) };
});

vi.mock('../messageSubmitInterface/messageSubmitInterfaceComponent', () => ({
	MessageSubmitInterfaceComponent: () => null
}));
vi.mock('../messageSubmitInterface/MessageSubmitErrorBoundary', () => ({
	MessageSubmitErrorBoundary: ({ children }: any) => <>{children}</>
}));
vi.mock('../messageSubmitInterface/messageSubmitInterfaceSkeleton', () => ({
	MessageSubmitInterfaceSkeleton: () => null
}));
vi.mock('../sessionHeader/SessionHeaderComponent', () => ({
	SessionHeaderComponent: () => null
}));
vi.mock('./EncryptionBanner', () => ({ EncryptionBanner: () => null }));
vi.mock('./ThreadListPanel', () => ({ ThreadListPanel: () => null }));
vi.mock('./AcceptAssign', () => ({ AcceptAssign: () => null }));
vi.mock('../message/MessageItemComponent', () => ({
	MessageItemComponent: () => null
}));
vi.mock('../dragAndDropArea/DragAndDropArea', () => ({
	DragAndDropArea: () => null
}));
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({
		key: null,
		keyID: null,
		encrypted: false,
		subscriptionKeyLost: false,
		ready: true
	})
}));
vi.mock('../../hooks/useMatrixDecryptionFailures', () => ({
	useMatrixDecryptionFailures: () => new Set()
}));
vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		sendReaction: vi.fn(() => Promise.resolve()),
		removeReaction: vi.fn(() => Promise.resolve()),
		markRoomAsRead: vi.fn(() => Promise.resolve())
	}
}));
vi.mock('../../api/apiGetSessionSupervisors', () => ({
	apiGetSessionSupervisors: vi.fn(() => Promise.resolve([]))
}));
vi.mock('../../api/apiPatchNotificationActiveView', () => ({
	apiPatchNotificationActiveView: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiMatrixSyncRegister', () => ({
	apiRegisterMatrixRoomForSync: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiPostError', () => ({
	apiPostError: vi.fn(() => Promise.resolve()),
	TError: {}
}));

const activeSession = {
	rid: ROOM_ID,
	isGroup: false,
	isSession: true,
	// The seeker renamed this conversation; the login stays the pseudonym.
	user: { username: 'kaefer_toni_8086', displayName: 'Harbour Lights' },
	consultant: { id: 'counsellor-1', username: 'counsellor1' },
	item: {
		id: 200,
		matrixRoomId: ROOM_ID,
		askerMatrixUserId: ASKER_ID,
		consultantMatrixUserId: COUNSELLOR_ID,
		status: 2,
		active: true
	}
} as any;

const chat = (messages: any[], typingUsers: TypingUser[] = []) => (
	<MemoryRouter>
		<NotificationsContext.Provider
			value={{ addEventNotification: vi.fn() } as any}
		>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: 'counsellor-1',
							userName: 'counsellor1',
							grantedAuthorities: [
								'AUTHORIZATION_CONSULTANT_DEFAULT'
							],
							userRoles: ['CONSULTANT']
						},
						setUserData: vi.fn()
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={{ type: SESSION_LIST_TYPES.MY_SESSION } as any}
				>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession,
								reloadActiveSession: vi.fn()
							} as any
						}
					>
						<SessionItemComponent
							typingUsers={typingUsers}
							bannedUsers={[]}
							messages={messages}
							hasUserInitiatedStopOrLeaveRequest={{
								current: false
							}}
						/>
					</ActiveSessionContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</NotificationsContext.Provider>
	</MemoryRouter>
);

const announced = () =>
	document.querySelector('[data-testid="new-message-announcement"]')
		?.textContent ?? '';

const row = (id: string, userId: string, text: string) => ({
	_id: id,
	message: text,
	userId,
	displayName: 'Someone',
	username: 'someone',
	messageTime: '1',
	t: null
});

describe('new message announcement', () => {
	afterEach(cleanup);

	it('stays silent about the history the chat opens on', async () => {
		await act(async () => {
			render(chat([row('$1', ASKER_ID, 'Old message')]));
		});
		expect(announced()).toBe('');
	});

	it('announces a message that arrives from someone else, with the alias', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$1', COUNSELLOR_ID, 'Old message')];
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(
				chat([...opening, row('$2', ASKER_ID, 'Hello there')])
			);
		});
		expect(announced()).toBe(
			'session.announcement.newMessage|Harbour Lights|Hello there'
		);
		expect(
			document.querySelector('[data-testid="new-message-announcement"]')
				?.tagName
		).toBe('OUTPUT'); // implicit role="status": a polite live region
	});

	it('stays silent when older history is loaded above', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$2', COUNSELLOR_ID, 'Newest')];
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(chat([row('$1', ASKER_ID, 'Older'), ...opening]));
		});
		expect(announced()).toBe('');
	});

	it('announces the first message of a chat that opened empty', async () => {
		let view!: ReturnType<typeof render>;
		await act(async () => {
			view = render(chat([]));
		});
		await act(async () => {
			view.rerender(chat([row('$1', ASKER_ID, 'Welcome')]));
		});
		expect(announced()).toBe(
			'session.announcement.newMessage|Harbour Lights|Welcome'
		);
	});

	it('announces a reply that arrived together with the reader’s own message', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$1', ASKER_ID, 'Old message')];
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(
				chat([
					...opening,
					row('$2', ASKER_ID, 'Their reply'),
					row('$3', COUNSELLOR_ID, 'My own answer')
				])
			);
		});
		expect(announced()).toBe(
			'session.announcement.newMessage|Harbour Lights|Their reply'
		);
	});

	it('does not repeat a shown message when history and the reader’s own message land together', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$2', ASKER_ID, 'Already shown')];
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(
				chat([
					row('$1', ASKER_ID, 'Older'),
					...opening,
					row('$3', COUNSELLOR_ID, 'My own answer')
				])
			);
		});
		expect(announced()).toBe('');
	});

	it('announces the reply when a removed row follows it', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$1', COUNSELLOR_ID, 'Old message')];
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(
				chat([
					...opening,
					row('$2', ASKER_ID, 'Their reply'),
					{ ...row('$3', ASKER_ID, ''), t: 'rm' }
				])
			);
		});
		expect(announced()).toBe(
			'session.announcement.newMessage|Harbour Lights|Their reply'
		);
	});

	it('takes the words out of the page once a moderator blurs them', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$1', COUNSELLOR_ID, 'Old message')];
		const reply = row('$2', ASKER_ID, 'Mein Name ist Erika');
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(chat([...opening, reply]));
		});
		expect(announced()).toContain('Erika');
		await act(async () => {
			view.rerender(
				chat([
					...opening,
					{
						...reply,
						passageBlurs: [{ id: '$b', start: 14, end: 19 }]
					}
				])
			);
		});
		expect(announced()).toBe('');
	});

	it('does not read out a thread reply the main chat does not show', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$1', COUNSELLOR_ID, 'Old message')];
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(
				chat([
					...opening,
					{
						...row('$2', ASKER_ID, 'Antwort im Thread'),
						threadRootEventId: '$1'
					}
				])
			);
		});
		expect(announced()).toBe('');
	});

	it('takes the words out of the page once the sender deletes the message', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$1', COUNSELLOR_ID, 'Old message')];
		const reply = row('$2', ASKER_ID, 'Mein Name ist Erika Muster');
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(chat([...opening, reply]));
		});
		expect(announced()).toContain('Erika');
		await act(async () => {
			view.rerender(
				chat([...opening, { ...reply, message: '', t: 'rm' }])
			);
		});
		expect(announced()).toBe('');
	});

	it('takes the words out of the page once the sender edits the message', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [row('$1', COUNSELLOR_ID, 'Old message')];
		const reply = row('$2', ASKER_ID, 'Mein Name ist Erika Muster');
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(chat([...opening, reply]));
		});
		await act(async () => {
			view.rerender(
				chat([
					...opening,
					{ ...reply, message: 'Mein Name tut nichts zur Sache' }
				])
			);
		});
		expect(announced()).not.toContain('Erika');
	});

	it('does not read out shown history when the tail was swapped while older pages loaded', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [
			row('$2', ASKER_ID, 'Already shown'),
			row('~local', COUNSELLOR_ID, 'My own answer')
		];
		await act(async () => {
			view = render(chat(opening));
		});
		// The local echo becomes `$3`, and a page of older history lands in
		// the same update: nothing here is new from the other side.
		await act(async () => {
			view.rerender(
				chat([
					row('$0', ASKER_ID, 'Much older'),
					row('$1', ASKER_ID, 'Older'),
					row('$2', ASKER_ID, 'Already shown'),
					row('$3', COUNSELLOR_ID, 'My own answer')
				])
			);
		});
		expect(announced()).toBe('');
	});

	it('still reads out a reply that arrived while the reader’s message was confirmed', async () => {
		let view!: ReturnType<typeof render>;
		const opening = [
			row('$1', ASKER_ID, 'Already shown'),
			row('~local', COUNSELLOR_ID, 'My own answer')
		];
		await act(async () => {
			view = render(chat(opening));
		});
		await act(async () => {
			view.rerender(
				chat([
					row('$1', ASKER_ID, 'Already shown'),
					row('$2', ASKER_ID, 'Their reply'),
					row('$3', COUNSELLOR_ID, 'My own answer')
				])
			);
		});
		expect(announced()).toBe(
			'session.announcement.newMessage|Harbour Lights|Their reply'
		);
	});
});

describe('the newest message while locked rows open', () => {
	const VIEW = 600;
	let height = 0;
	const timeline = () =>
		document.querySelector<HTMLElement>('#session-scroll-container')!;
	const fromNewest = () => height - VIEW - timeline().scrollTop;
	const locked = (id: string) => ({
		...row(id, ASKER_ID, 'Message encrypted'),
		isLocked: true
	});
	const settle = () =>
		act(async () => {
			await new Promise((done) => setTimeout(done, 20));
		});
	const update = async (
		view: ReturnType<typeof render>,
		newHeight: number,
		messages: any[]
	) => {
		await act(async () => {
			height = newHeight;
			view.rerender(chat(messages));
		});
		await settle();
	};
	const open = async (messages: any[]) => {
		height = 1000;
		let view!: ReturnType<typeof render>;
		await act(async () => {
			view = render(chat(messages));
		});
		await settle();
		return view;
	};

	beforeEach(() => {
		vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(
			() => height
		);
		vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(
			() => VIEW
		);
		vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (
			this: Element,
			_x?: any,
			y?: number
		) {
			this.scrollTop = Math.min(y ?? 0, height - VIEW);
			fireEvent.scroll(this);
		});
	});
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it('stays there when the rows of a chat that just opened become readable', async () => {
		const view = await open([locked('$1'), locked('$2')]);
		expect(fromNewest()).toBe(0);

		await update(view, 1600, [
			row('$1', ASKER_ID, 'Long text'),
			locked('$2')
		]);
		expect(fromNewest()).toBe(0);

		await update(view, 2200, [
			row('$1', ASKER_ID, 'Long text'),
			row('$2', ASKER_ID, 'Long text')
		]);
		expect(fromNewest()).toBe(0);
	});

	it('does not take growth after the last scroll for the reader leaving', async () => {
		const view = await open([locked('$1'), locked('$2')]);
		// The next row opens between the scroll and the delayed check.
		height = 1080;
		await act(async () => {
			await new Promise((done) => setTimeout(done, 150));
		});

		await update(view, 1600, [
			row('$1', ASKER_ID, 'Long text'),
			locked('$2')
		]);
		expect(fromNewest()).toBe(0);
	});

	it.each([
		// The "… is writing" row (93 px) stands at the end in both cases.
		['older messages are put above', 3093, 2400],
		['rows above get shorter', 960, 267]
	])('does not let go when %s', async (_case, newHeight, scrollTop) => {
		const view = await open([locked('$1'), locked('$2')]);
		height = newHeight;
		timeline().scrollTop = scrollTop;
		fireEvent.scroll(timeline());
		await act(async () => {
			await new Promise((done) => setTimeout(done, 150));
		});

		await update(view, newHeight + 500, [
			row('$1', ASKER_ID, 'Long text'),
			locked('$2')
		]);
		expect(fromNewest()).toBe(0);
	});

	it('shows the whole row that says somebody is writing', async () => {
		const messages = [row('$1', ASKER_ID, 'Hello')];
		const view = await open(messages);
		await act(async () => {
			height = 1093;
			view.rerender(
				chat(messages, [{ userId: ASKER_ID, name: 'Someone' }])
			);
		});
		await settle();
		expect(fromNewest()).toBe(0);
	});

	it('lets a reader go the moment they scroll up', async () => {
		const view = await open([locked('$1'), locked('$2')]);
		timeline().scrollTop = 100;
		fireEvent.scroll(timeline());

		await update(view, 1600, [
			row('$1', ASKER_ID, 'Long text'),
			locked('$2')
		]);
		expect(timeline().scrollTop).toBe(100);
	});
});
