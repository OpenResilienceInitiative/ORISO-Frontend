// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { MessageSubmitInterfaceComponent } from './messageSubmitInterfaceComponent';
import {
	ActiveSessionContext,
	E2EEContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { apiPutDearchive, apiSendMatrixAttachmentMessage } from '../../api';
import { chatTransportService } from '../../services/chatTransportService';
import {
	deleteCookieByName,
	setValueInCookie
} from '../sessionCookie/accessSessionCookie';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

const mocks = vi.hoisted(() => ({
	navigate: vi.fn(),
	mobileList: vi.fn(),
	tenantId: 1,
	reload: vi.fn(),
	authIdentity: 'sender',
	practiceWorld: null as object | null,
	clearDraft: vi.fn().mockResolvedValue(undefined),
	retireDraft: vi.fn().mockResolvedValue(undefined),
	draftChange: vi.fn(),
	encryptRoom: vi.fn().mockResolvedValue(undefined),
	translate: (key: string) => key,
	composerClear: vi.fn(),
	typeDraft: (_text: string) => {},
	startLastEdit: () => false,
	dropFiles: (_files: File[]) => {},
	matrixService: { getClient: () => null },
	draftEnabled: true
}));
vi.mock('react-router-dom', async (original) => ({
	...(await original<typeof import('react-router-dom')>()),
	useNavigate: () => mocks.navigate
}));
vi.mock('../../utils/authenticatedTenant', async (original) => ({
	...(await original<typeof import('../../utils/authenticatedTenant')>()),
	getAuthenticatedAccountIdentity: () => mocks.authIdentity
}));
vi.mock('../../practice/practiceListAccess', async (original) => ({
	...(await original<typeof import('../../practice/practiceListAccess')>()),
	getPracticeListWorld: () => mocks.practiceWorld
}));
vi.mock('../app/navigationHandler', () => ({
	mobileListView: mocks.mobileList
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: mocks.translate,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));
vi.mock('../../globalState', async () => {
	const react = await import('react');
	return {
		AUTHORITIES: {
			ASKER_DEFAULT: 'ASKER',
			CONSULTANT_DEFAULT: 'CONSULTANT'
		},
		hasUserAuthority: (
			authority: string,
			user: { grantedAuthorities?: string[] }
		) => user?.grantedAuthorities?.includes(authority) || false,
		getContact: () => ({ username: 'Counsellor' }),
		useTenant: () => ({ id: mocks.tenantId, settings: {} }),
		UserDataContext: react.createContext(null),
		ActiveSessionContext: react.createContext(null),
		SessionTypeContext: react.createContext(null),
		E2EEContext: react.createContext(null)
	};
});
vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({ matrixClientService: mocks.matrixService })
}));
vi.mock('../../api', () => ({
	apiSendMatrixAttachmentMessage: vi.fn().mockResolvedValue(undefined),
	apiSendMessage: vi.fn().mockResolvedValue(undefined),
	apiGetSessionSupervisors: vi.fn().mockResolvedValue([]),
	fetchAgencyConsultantList: vi.fn().mockResolvedValue([]),
	apiPutDearchive: vi.fn().mockResolvedValue(undefined),
	apiSendEnquiry: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../api/apiTemporaryAccount', () => ({
	apiGetTemporaryAccount: vi.fn(() => Promise.resolve(null)),
	apiPutMessageRetention: vi.fn()
}));
vi.mock('../../api/apiPostError', () => ({
	apiPostError: vi.fn().mockResolvedValue(undefined),
	ERROR_LEVEL_WARN: 'warn'
}));
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ ready: true, encryptRoom: mocks.encryptRoom })
}));
vi.mock('../../hooks/useE2EEViewElements', () => ({
	useE2EEViewElements: () => ({ visible: false, setState: mocks.draftChange })
}));
vi.mock('../../hooks/useTimeoutOverlay', () => ({
	useTimeoutOverlay: () => ({ visible: false })
}));
vi.mock('./useDraftMessage', () => ({
	useDraftMessage: (enabled: boolean, _load: unknown, options: any) => ({
		...((mocks.draftEnabled = enabled), {}),
		loaded: true,
		onChange: mocks.draftChange,
		clearDraftMessage: mocks.clearDraft,
		draftScope: `draft-of-${options.sessionId}`,
		retireDraftScope: mocks.retireDraft
	})
}));
vi.mock('./TipTapComposer', async () => {
	const react = await import('react');
	return {
		TipTapComposer: react.forwardRef((props: any, ref) => {
			const valueRef = react.useRef('');
			valueRef.current = props.value ?? '';
			mocks.typeDraft = props.onChange;
			mocks.startLastEdit = props.onEditLast;
			mocks.dropFiles = props.onFilesSelected;
			react.useImperativeHandle(ref, () => ({
				getHTML: () => valueRef.current,
				clear: () => mocks.composerClear(),
				runAction: () => {},
				isActionActive: () => false,
				setInsertionMarker: () => {},
				setText: () => {},
				focus: () => {}
			}));
			return (
				<div
					contentEditable={!props.readOnly}
					suppressContentEditableWarning
					data-testid="composer-draft"
				>
					{props.value}
				</div>
			);
		})
	};
});

const DRAFT = 'Please read page 2';
const SEND = { name: 'enquiry.write.input.button.title' };
const session = {
	rid: null,
	isGroup: false,
	isSession: true,
	item: {
		id: 360,
		agencyId: 101,
		matrixRoomId: '!case:example.org',
		status: 'ACTIVE',
		registrationType: 'REGISTERED',
		messageDate: 1,
		conversationType: 'AGENCY_COUNSELLING'
	},
	consultant: {},
	user: { username: 'client', sessionData: {} }
};

function Composer({
	activeSession = session,
	userId = 'counsellor',
	...props
}: Partial<React.ComponentProps<typeof MessageSubmitInterfaceComponent>> & {
	activeSession?: typeof session;
	userId?: string;
}) {
	return (
		<MemoryRouter>
			<ActiveSessionContext.Provider
				value={
					{
						activeSession,
						reloadActiveSession: mocks.reload
					} as any
				}
			>
				<UserDataContext.Provider
					value={
						{
							userData: {
								userId,
								grantedAuthorities: ['CONSULTANT'],
								agencies: []
							}
						} as any
					}
				>
					<SessionTypeContext.Provider
						value={{ type: 'session', path: '/sessions' } as any}
					>
						<E2EEContext.Provider
							value={{ isE2eeEnabled: true } as any}
						>
							<MessageSubmitInterfaceComponent
								placeholder="Message"
								autoFocusEditor={false}
								{...props}
							/>
						</E2EEContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</ActiveSessionContext.Provider>
		</MemoryRouter>
	);
}

const makeFile = (
	name = 'befund.pdf',
	size = 2048,
	type = 'application/pdf'
) => {
	const file = new File(['pdf'], name, { type });
	Object.defineProperty(file, 'size', { value: size });
	return file;
};

const pickFile = async (container: HTMLElement, file: File) => {
	const input = container.querySelector(
		'input[type="file"]'
	) as HTMLInputElement;
	Object.defineProperty(input, 'files', {
		configurable: true,
		value: [file]
	});
	await act(async () => {
		fireEvent.change(input);
	});
};

const clickSend = async () => {
	await act(async () => {
		fireEvent.click(screen.getByRole('button', SEND));
	});
};

const draftText = () => screen.getByTestId('composer-draft').textContent;
const sendMock = () => vi.mocked(apiSendMatrixAttachmentMessage);

const QUOTES = [
	{ id: 'q1', eventId: '$ev1', author: 'Client', excerpt: 'marked passage' }
];

beforeEach(() => {
	vi.clearAllMocks();
	sendMock().mockResolvedValue(undefined);
	Object.assign(URL, {
		createObjectURL: vi.fn(() => 'blob:preview'),
		revokeObjectURL: vi.fn()
	});
});
afterEach(() => {
	cleanup();
	appSnackbarStack.clear();
});

describe('sending queued passage quotes (PR #2232 review)', () => {
	it('sends the quotes together with the typed text (unchanged)', async () => {
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		expect(onSendPendingQuotes).toHaveBeenCalledWith(DRAFT);
	});

	it('sends every collected passage and the typed text as one message, then clears', async () => {
		const collected = [
			...QUOTES,
			{
				id: 'q2',
				eventId: '$ev2',
				author: 'Client',
				excerpt: 'second passage',
				voiceDurationSec: 4
			},
			{
				id: 'q3',
				eventId: '$ev3',
				author: 'Client',
				excerpt: 'third passage',
				replyText: 'We sort the letters on Thursday.'
			}
		];
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				pendingQuotes={collected}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		for (const excerpt of [
			'marked passage',
			'second passage',
			'third passage'
		]) {
			expect(screen.getByText(new RegExp(excerpt))).toBeTruthy();
		}
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		// One call: the owner of the collected list sends them all at once.
		expect(onSendPendingQuotes).toHaveBeenCalledTimes(1);
		expect(onSendPendingQuotes).toHaveBeenCalledWith(DRAFT);
		expect(sendMock()).not.toHaveBeenCalled();
		expect(mocks.composerClear).toHaveBeenCalled();
		expect(mocks.clearDraft).toHaveBeenCalled();
	});

	it('does not send quotes past the length limit, and keeps the draft', async () => {
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		const tooLong = 'x'.repeat(7501);
		act(() => mocks.typeDraft(tooLong));
		await clickSend();
		expect(onSendPendingQuotes).not.toHaveBeenCalled();
		expect(mocks.clearDraft).not.toHaveBeenCalled();
		expect(draftText()).toBe(tooLong);
	});

	it('does not send quotes while a refused file waits on the card', async () => {
		const onSendPendingQuotes = vi.fn();
		const { container } = render(
			<Composer
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await pickFile(container, makeFile('gross.pdf', 10_000_001));
		await clickSend();
		expect(onSendPendingQuotes).not.toHaveBeenCalled();
		expect(draftText()).toBe(DRAFT);
		expect(
			(screen.getByRole('button', SEND) as HTMLButtonElement).disabled
		).toBe(true);
	});

	it('submits an active edit as the edit and keeps the queued quotes', async () => {
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
				editingMessage={{ eventId: '$edited', text: 'old text' }}
				onCancelEdit={vi.fn()}
			/>
		);
		const editTextMessage = vi
			.spyOn(chatTransportService, 'editTextMessage')
			.mockResolvedValue(undefined as any);
		act(() => mocks.typeDraft('corrected text'));
		await clickSend();
		expect(editTextMessage).toHaveBeenCalledWith(
			expect.objectContaining({
				matrixRoomId: '!case:example.org',
				targetEventId: '$edited',
				message: expect.stringContaining('corrected text')
			})
		);
		expect(onSendPendingQuotes).not.toHaveBeenCalled();
		expect(screen.getByText(/marked passage/)).toBeTruthy();
	});

	it('keeps a failed keyboard edit in its side room and retries with formatting', async () => {
		const onLocalMessageEdit = vi.fn();
		const roomId = '!supervision:example.org';
		const editTextMessage = vi
			.spyOn(chatTransportService, 'editTextMessage')
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce({ success: true, event_id: '$replacement' });
		render(
			<Composer
				messages={[
					{
						_id: '$edited',
						message:
							'[VISIBLE_TO:supervisor-1] [SUPERVISOR_FEEDBACK] old text',
						messageDate: null,
						messageTime: '',
						displayName: '',
						username: '',
						userId: 'counsellor',
						isNotRead: false,
						t: null,
						rid: roomId
					}
				]}
				isOwnMessage={() => true}
				targetRoomId={roomId}
				onLocalMessageEdit={onLocalMessageEdit}
			/>
		);
		act(() => {
			expect(mocks.startLastEdit()).toBe(true);
		});
		const message = '<p><strong>corrected text</strong></p>';
		expect(draftText()).toBe('<p>old text</p>');
		const encoded = `[VISIBLE_TO:supervisor-1] [SUPERVISOR_FEEDBACK] ${message}`;
		act(() => mocks.typeDraft(message));
		await clickSend();
		expect(editTextMessage).toHaveBeenCalledWith({
			matrixRoomId: roomId,
			targetEventId: '$edited',
			message: encoded
		});
		expect(appSnackbarStack.getSnapshot()[0]?.announcement).toContain(
			'message.submit.editFailedTitle'
		);
		expect(draftText()).toBe(message);
		expect(onLocalMessageEdit).not.toHaveBeenCalled();

		await clickSend();
		expect(editTextMessage).toHaveBeenCalledTimes(2);
		expect(onLocalMessageEdit).toHaveBeenCalledWith('$edited', encoded);
		expect(draftText()).toBe('');
		expect(appSnackbarStack.getSnapshot()).toHaveLength(0);
	});

	it('edits the latest own reply in this thread through its original room', async () => {
		const matrixRoomId = session.item.matrixRoomId;
		const ownMessage = {
			messageDate: null,
			messageTime: '',
			displayName: '',
			username: '',
			userId: 'counsellor',
			isNotRead: false,
			t: null,
			rid: matrixRoomId
		};
		const editTextMessage = vi
			.spyOn(chatTransportService, 'editTextMessage')
			.mockResolvedValue({ success: true, event_id: '$replacement' });
		render(
			<Composer
				messages={[
					{
						...ownMessage,
						_id: '$reply',
						threadRootEventId: '$thread',
						message: 'a reply in the thread'
					},
					{
						...ownMessage,
						_id: '$main',
						message: 'a newer main-room message'
					}
				]}
				isOwnMessage={() => true}
				threadRootId="$thread"
				isSupervisor
				supervisionRoomId="!side:example.org"
			/>
		);
		act(() => {
			expect(mocks.startLastEdit()).toBe(true);
		});
		expect(draftText()).toContain('a reply in the thread');
		const message = '<p><em>Corrected reply</em></p>';
		act(() => mocks.typeDraft(message));
		await clickSend();
		expect(editTextMessage).toHaveBeenCalledWith({
			matrixRoomId,
			targetEventId: '$reply',
			message
		});
	});

	const archived = {
		...session,
		item: { ...session.item, status: 4 as unknown as string }
	};

	it('keeps quotes and draft in an archived chat that may not be re-opened', async () => {
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				activeSession={archived}
				allowDearchive={false}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		expect(onSendPendingQuotes).not.toHaveBeenCalled();
		expect(vi.mocked(apiPutDearchive)).not.toHaveBeenCalled();
		expect(mocks.clearDraft).not.toHaveBeenCalled();
		expect(draftText()).toBe(DRAFT);
	});

	it('re-opens an archived chat before the quotes go out', async () => {
		const order: string[] = [];
		vi.mocked(apiPutDearchive).mockImplementation(async () => {
			order.push('dearchive');
		});
		const onSendPendingQuotes = vi.fn(() => order.push('quotes'));
		render(
			<Composer
				activeSession={archived}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		expect(order).toEqual(['dearchive', 'quotes']);
		expect(onSendPendingQuotes).toHaveBeenCalledWith(DRAFT);
		expect(mocks.clearDraft).toHaveBeenCalled();
	});

	const pendingDearchive = () => {
		let resolve!: () => void;
		vi.mocked(apiPutDearchive).mockImplementationOnce(
			() => new Promise<void>((done) => (resolve = done)) as any
		);
		return () => act(async () => resolve());
	};

	it('sends the quotes once when send is pressed twice while re-opening', async () => {
		const finish = pendingDearchive();
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				activeSession={archived}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		await clickSend();
		await finish();
		expect(vi.mocked(apiPutDearchive)).toHaveBeenCalledTimes(1);
		expect(onSendPendingQuotes).toHaveBeenCalledTimes(1);
	});

	it('sends the quotes once when a file goes out and send is pressed twice while re-opening', async () => {
		const finish = pendingDearchive();
		const onSendPendingQuotes = vi.fn();
		const { container } = render(
			<Composer
				activeSession={archived}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		await pickFile(container, makeFile());
		await clickSend();
		await clickSend();
		await finish();
		expect(vi.mocked(apiPutDearchive)).toHaveBeenCalledTimes(1);
		expect(onSendPendingQuotes).toHaveBeenCalledTimes(1);
		expect(onSendPendingQuotes).toHaveBeenCalledWith('');
	});

	it('keeps text typed while the chat re-opens', async () => {
		const finish = pendingDearchive();
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				activeSession={archived}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		act(() => mocks.typeDraft(`${DRAFT} and page 3`));
		await finish();
		expect(onSendPendingQuotes).toHaveBeenCalledWith(DRAFT);
		expect(mocks.clearDraft).not.toHaveBeenCalled();
		expect(draftText()).toBe(`${DRAFT} and page 3`);
	});

	it('leaves the next chat alone when it is opened while the first re-opens', async () => {
		const finish = pendingDearchive();
		const onSendPendingQuotes = vi.fn();
		const view = render(
			<Composer
				activeSession={archived}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		const nextChat = {
			...session,
			item: {
				...session.item,
				id: 361,
				matrixRoomId: '!next:example.org'
			}
		};
		view.rerender(
			<Composer
				activeSession={nextChat}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await finish();
		expect(mocks.composerClear).not.toHaveBeenCalled();
		expect(mocks.clearDraft).not.toHaveBeenCalled();
		expect(draftText()).toBe(DRAFT);
	});

	it('sends a file with the caption typed in its own chat when another chat opens while it re-opens', async () => {
		const finish = pendingDearchive();
		const view = render(<Composer activeSession={archived} />);
		const file = makeFile();
		await pickFile(view.container, file);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		const nextChat = {
			...session,
			item: {
				...session.item,
				id: 361,
				matrixRoomId: '!next:example.org'
			}
		};
		view.rerender(<Composer activeSession={nextChat} />);
		act(() => mocks.typeDraft('Text for the other chat'));
		await finish();
		await act(async () => {});
		expect(sendMock()).toHaveBeenCalledTimes(1);
		expect(sendMock().mock.calls[0][0]).toBe('!case:example.org');
		expect(sendMock().mock.calls[0][1]).toBe(file);
		expect(sendMock().mock.calls[0][2]).toMatchObject({ caption: DRAFT });
		expect(mocks.composerClear).not.toHaveBeenCalled();
		expect(draftText()).toBe('Text for the other chat');
	});

	const switchToNextChat = (view: ReturnType<typeof render>) =>
		view.rerender(
			<Composer
				activeSession={{
					...session,
					item: {
						...session.item,
						id: 361,
						matrixRoomId: '!next:example.org'
					}
				}}
			/>
		);

	describe('navigation after reopening an archived chat', () => {
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		});
		afterEach(() => {
			vi.useRealTimers();
			vi.unstubAllGlobals();
			mocks.tenantId = 1;
			mocks.authIdentity = 'sender';
			mocks.practiceWorld = null;
		});

		const sendFile = async () => {
			const finish = pendingDearchive();
			const view = render(<Composer activeSession={archived} />);
			await pickFile(view.container, makeFile());
			await clickSend();
			expect(apiPutDearchive).toHaveBeenCalledWith(archived.item.id);
			return { view, finish };
		};

		const advance = async (ms: number) => {
			await act(async () => {
				await vi.advanceTimersByTimeAsync(ms);
			});
		};

		it('still opens the same chat after the delay', async () => {
			const { view, finish } = await sendFile();
			await finish();
			view.rerender(<Composer activeSession={session} />);
			await advance(999);
			expect(mocks.reload).toHaveBeenCalledTimes(1);
			expect(mocks.navigate).not.toHaveBeenCalled();
			await advance(1);
			expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith(
				'/sessions/!case:example.org/360'
			);
		});

		it('returns to the list on a phone if the same chat is still open', async () => {
			vi.stubGlobal('innerWidth', 375);
			const { finish } = await sendFile();
			await finish();
			await advance(1000);
			expect(mocks.mobileList).toHaveBeenCalledTimes(1);
			expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith('/sessions');
		});

		it.each(['account', 'tenant'])(
			'drops the mobile redirect on a change of %s',
			async (change) => {
				vi.stubGlobal('innerWidth', 375);
				const { view, finish } = await sendFile();
				await finish();
				if (change === 'tenant') mocks.tenantId = 2;
				view.rerender(
					<Composer
						userId={change === 'account' ? 'another' : 'counsellor'}
					/>
				);
				await advance(1000);
				expect(mocks.mobileList).not.toHaveBeenCalled();
				expect(mocks.navigate).not.toHaveBeenCalled();
			}
		);

		it.each(['account', 'tenant', 'authentication', 'practice'])(
			'never starts the queued send after a change of %s during reopening',
			async (change) => {
				const { view, finish } = await sendFile();
				if (change === 'authentication')
					mocks.authIdentity = 'new sender';
				if (change === 'practice') mocks.practiceWorld = {};
				if (change === 'account')
					view.rerender(<Composer userId="another" />);
				if (change === 'tenant') {
					mocks.tenantId = 2;
					view.rerender(<Composer />);
				}
				await finish();
				await advance(1200);
				expect(sendMock()).not.toHaveBeenCalled();
				if (change === 'account' || change === 'tenant') {
					expect(screen.queryByText('befund.pdf')).toBeNull();
				}
				expect(mocks.reload).not.toHaveBeenCalled();
				expect(mocks.navigate).not.toHaveBeenCalled();
			}
		);

		it.each(['authentication', 'practice'])(
			'does not reopen an old draft after a silent change of %s before send',
			async (change) => {
				const view = render(<Composer activeSession={archived} />);
				await pickFile(view.container, makeFile());
				act(() => mocks.typeDraft(DRAFT));
				if (change === 'authentication')
					mocks.authIdentity = 'new sender';
				else mocks.practiceWorld = {};
				await clickSend();
				expect(apiPutDearchive).not.toHaveBeenCalled();
				expect(sendMock()).not.toHaveBeenCalled();
				expect(draftText()).toBe(DRAFT);
			}
		);

		it.each(['file', 'quotes'])(
			'shows a failed reopen and preserves the %s for a deliberate retry',
			async (kind) => {
				vi.mocked(apiPutDearchive).mockRejectedValueOnce(
					new TypeError('Failed to fetch')
				);
				const onSendPendingQuotes = vi.fn();
				const view = render(
					<Composer
						activeSession={archived}
						pendingQuotes={QUOTES}
						onSendPendingQuotes={onSendPendingQuotes}
					/>
				);
				if (kind === 'file') await pickFile(view.container, makeFile());
				act(() => mocks.typeDraft(DRAFT));
				await clickSend();
				await advance(1200);
				expect(onSendPendingQuotes).not.toHaveBeenCalled();
				expect(sendMock()).not.toHaveBeenCalled();
				expect(mocks.reload).not.toHaveBeenCalled();
				expect(mocks.navigate).not.toHaveBeenCalled();
				expect(mocks.clearDraft).not.toHaveBeenCalled();
				expect(draftText()).toBe(DRAFT);
				if (kind === 'file')
					expect(screen.getByText('befund.pdf')).toBeTruthy();
				expect(
					screen.getByText('statusOverlay.error.text')
				).toBeTruthy();
				await clickSend();
				expect(onSendPendingQuotes).toHaveBeenCalledExactlyOnceWith(
					kind === 'file' ? '' : DRAFT
				);
				expect(sendMock()).toHaveBeenCalledTimes(
					kind === 'file' ? 1 : 0
				);
				expect(
					screen.queryByText('statusOverlay.error.text')
				).toBeNull();
			}
		);

		it('does not report a failed reopen in a different chat', async () => {
			const open = Promise.withResolvers<void>();
			vi.mocked(apiPutDearchive).mockReturnValueOnce(open.promise);
			const view = render(<Composer activeSession={archived} />);
			await pickFile(view.container, makeFile());
			await clickSend();
			expect(apiPutDearchive).toHaveBeenCalledTimes(1);
			switchToNextChat(view);
			await act(async () => open.reject(new Error('TIMEOUT')));
			expect(screen.queryByText('statusOverlay.error.text')).toBeNull();
			expect(sendMock()).not.toHaveBeenCalled();
		});

		it.each(['active', 'archived'])(
			'reports a silent account change before sending from an %s chat and keeps an unsent file',
			async (kind) => {
				const onSendPendingQuotes = vi.fn();
				const view = render(
					<Composer
						activeSession={kind === 'active' ? session : archived}
						pendingQuotes={QUOTES}
						onSendPendingQuotes={onSendPendingQuotes}
					/>
				);
				await pickFile(view.container, makeFile());
				act(() => mocks.typeDraft(DRAFT));
				mocks.authIdentity = 'next';
				await clickSend();
				expect(onSendPendingQuotes).not.toHaveBeenCalled();
				expect(apiPutDearchive).not.toHaveBeenCalled();
				expect(sendMock()).not.toHaveBeenCalled();
				expect(mocks.clearDraft).not.toHaveBeenCalled();
				expect(draftText()).toBe(DRAFT);
				expect(screen.getByText('befund.pdf')).toBeTruthy();
				expect(
					screen.getByText('statusOverlay.error.text')
				).toBeTruthy();
			}
		);

		describe('account changes between renders', () => {
			const login = (sub: string, exp = 1) =>
				setValueInCookie(
					'keycloak',
					'header.' +
						btoa(JSON.stringify({ sub, tenantId: 1, exp })) +
						'.signature'
				);
			beforeEach(() => login('original'));
			afterEach(() => deleteCookieByName('keycloak'));

			it('cancels only the pending send when the account changes and returns while reopening', async () => {
				const { finish } = await sendFile();
				login('other');
				login('original');
				await finish();
				expect(sendMock()).not.toHaveBeenCalled();
				expect(mocks.reload).not.toHaveBeenCalled();
				expect(
					screen.getByText('statusOverlay.error.text')
				).toBeTruthy();
				expect(screen.getByText('befund.pdf')).toBeTruthy();
				await clickSend();
				expect(sendMock()).toHaveBeenCalledTimes(1);
			});

			it.each(['local', 'other tab', 'token refresh'])(
				'checks account continuity during an upload (%s)',
				async (change) => {
					const pending = Promise.withResolvers<void>();
					sendMock().mockReturnValueOnce(pending.promise);
					const view = render(<Composer />);
					await pickFile(view.container, makeFile());
					await clickSend();
					const { canSend } = sendMock().mock.calls[0][2];
					expect(canSend()).toBe(true);
					if (change === 'other tab') {
						// The shared revision is visible before any storage event arrives here.
						window.localStorage.setItem(
							'oriso.accountRevision',
							'peer-change'
						);
					} else if (change === 'local') {
						login('other');
						login('original');
					} else {
						login('original', 2);
					}
					expect(canSend()).toBe(change === 'token refresh');
					await act(async () => pending.resolve());
				}
			);
		});

		it('keeps the owner of a handed-off upload when the composer closes', async () => {
			const pending = Promise.withResolvers<void>();
			sendMock().mockReturnValueOnce(pending.promise);
			const view = render(<Composer />);
			await pickFile(view.container, makeFile());
			await clickSend();
			const { canSend } = sendMock().mock.calls[0][2];
			view.unmount();
			expect(canSend()).toBe(true);
			mocks.authIdentity = 'other';
			expect(canSend()).toBe(false);
			await act(async () => pending.resolve());
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it('does not adopt a silent replacement login on a thread switch', async () => {
			const view = render(<Composer />);
			mocks.authIdentity = 'next';
			view.rerender(<Composer threadRootId="$later" />);
			await pickFile(view.container, makeFile());
			await clickSend();
			expect(sendMock()).not.toHaveBeenCalled();
			expect(screen.getByText('befund.pdf')).toBeTruthy();
			expect(screen.getByText('statusOverlay.error.text')).toBeTruthy();
		});

		it('keeps an interrupted upload for a fresh click after the same account returns', async () => {
			const pending = Promise.withResolvers<void>();
			sendMock().mockReturnValueOnce(pending.promise);
			const view = render(<Composer />);
			await pickFile(view.container, makeFile());
			act(() => mocks.typeDraft(DRAFT));
			await clickSend();
			const options = sendMock().mock.calls[0][2];
			act(() => options.uploadProgress(100));
			window.localStorage.setItem('oriso.accountRevision', 'interrupted');
			await act(async () =>
				pending.reject(new DOMException('cancelled', 'AbortError'))
			);
			expect(screen.getByText('statusOverlay.error.text')).toBeTruthy();
			expect(screen.getByText('befund.pdf')).toBeTruthy();
			expect(draftText()).toBe(DRAFT);
			await clickSend();
			expect(sendMock()).toHaveBeenCalledTimes(2);
			expect(sendMock().mock.calls[1][2]).toMatchObject({
				caption: DRAFT
			});
		});

		it('leaves the next account’s draft alone when the upload completes', async () => {
			let complete!: () => void;
			sendMock().mockImplementationOnce(
				() => new Promise<void>((done) => (complete = done))
			);
			const { view, finish } = await sendFile();
			await finish();
			expect(sendMock()).toHaveBeenCalledTimes(1);
			view.rerender(<Composer userId="another" />);
			mocks.composerClear.mockClear();
			act(() => mocks.typeDraft('Message for the same room'));
			await act(async () => complete());
			await advance(1200);
			expect(mocks.composerClear).not.toHaveBeenCalled();
			expect(mocks.clearDraft).not.toHaveBeenCalled();
			expect(draftText()).toBe('Message for the same room');
			await clickSend();
			expect(sendMock()).toHaveBeenCalledTimes(1);
			expect(screen.queryByText('befund.pdf')).toBeNull();
			expect(mocks.reload).not.toHaveBeenCalled();
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it('checks the login again just before navigating', async () => {
			const { finish } = await sendFile();
			await finish();
			mocks.authIdentity = 'new sender';
			await advance(1000);
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it('does not send the queued quotes after the account changes and changes back', async () => {
			const finish = pendingDearchive();
			const props = {
				pendingQuotes: QUOTES,
				onSendPendingQuotes: vi.fn()
			};
			const view = render(
				<Composer activeSession={archived} {...props} />
			);
			await clickSend();
			view.rerender(<Composer {...props} userId="another" />);
			view.rerender(<Composer {...props} />);
			await finish();
			expect(props.onSendPendingQuotes).not.toHaveBeenCalled();
			expect(mocks.reload).not.toHaveBeenCalled();
		});

		it('sends an authorised file to its original room without reloading the new chat', async () => {
			const { view, finish } = await sendFile();
			switchToNextChat(view);
			await finish();
			await advance(1200);
			expect(sendMock()).toHaveBeenCalledTimes(1);
			expect(sendMock().mock.calls[0][0]).toBe('!case:example.org');
			expect(mocks.reload).not.toHaveBeenCalled();
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it.each([
			{ threadRootId: '$later' },
			{ targetRoomId: '!side:example.org' }
		])('cancels a pending redirect on a switch to %j', async (next) => {
			const { view, finish } = await sendFile();
			await finish();
			view.rerender(<Composer {...next} />);
			await advance(1200);
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it('cancels a pending redirect when the composer closes', async () => {
			const { view, finish } = await sendFile();
			await finish();
			await advance(999);
			expect(sendMock()).toHaveBeenCalledTimes(1);
			view.unmount();
			await advance(1);
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it('ignores a late completion after the composer closes', async () => {
			const { view, finish } = await sendFile();
			view.unmount();
			await finish();
			await advance(1200);
			expect(sendMock()).not.toHaveBeenCalled();
			expect(mocks.reload).not.toHaveBeenCalled();
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it('never restores the old room when the same session gets a replacement room', async () => {
			const { view, finish } = await sendFile();
			await finish();
			view.rerender(
				<Composer
					activeSession={{
						...session,
						item: {
							...session.item,
							matrixRoomId: '!new:example.org'
						}
					}}
				/>
			);
			await advance(1200);
			expect(mocks.navigate).not.toHaveBeenCalled();
		});

		it('leaves a new visit alone when an earlier request completes after switching back', async () => {
			const { view, finish } = await sendFile();
			switchToNextChat(view);
			view.rerender(<Composer activeSession={session} />);
			await finish();
			await advance(1200);
			expect(mocks.navigate).not.toHaveBeenCalled();
		});
	});

	it('keeps a new draft with identical text after leaving and revisiting a chat', async () => {
		const finish = pendingDearchive();
		const props = { pendingQuotes: QUOTES, onSendPendingQuotes: vi.fn() };
		const view = render(<Composer activeSession={archived} {...props} />);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		switchToNextChat(view);
		view.rerender(<Composer {...props} />);
		act(() => mocks.typeDraft(DRAFT));
		await finish();
		expect(props.onSendPendingQuotes).toHaveBeenCalledExactlyOnceWith(
			DRAFT
		);
		expect(mocks.clearDraft).not.toHaveBeenCalled();
		expect(draftText()).toBe(DRAFT);
	});

	it('sends quotes for the original thread without clearing or reloading a new thread', async () => {
		const finish = pendingDearchive();
		const props = { pendingQuotes: QUOTES, onSendPendingQuotes: vi.fn() };
		const view = render(
			<Composer
				activeSession={archived}
				threadRootId="$first"
				{...props}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		view.rerender(<Composer threadRootId="$later" {...props} />);
		act(() => mocks.typeDraft(DRAFT));
		await finish();
		expect(props.onSendPendingQuotes).toHaveBeenCalledExactlyOnceWith(
			DRAFT
		);
		expect(mocks.clearDraft).not.toHaveBeenCalled();
		expect(mocks.reload).not.toHaveBeenCalled();
		expect(draftText()).toBe(DRAFT);
	});

	it('mentions only who was mentioned in the chat the file goes to', async () => {
		const finish = pendingDearchive();
		const view = render(<Composer activeSession={archived} />);
		await pickFile(view.container, makeFile());
		act(() =>
			mocks.typeDraft(
				'<p>Hallo <span data-mention-matrix-id="@anna:oriso.test">@Anna</span></p>'
			)
		);
		await clickSend();
		switchToNextChat(view);
		act(() =>
			mocks.typeDraft(
				'<p>Frage an <span data-mention-matrix-id="@ben:oriso.test">@Ben</span></p>'
			)
		);
		await finish();
		await act(async () => {});
		expect(sendMock().mock.calls[0][2]).toMatchObject({
			mentionedUserIds: ['@anna:oriso.test']
		});
	});

	it('keeps a file staged in the next chat when the first chat’s file is sent', async () => {
		const finish = pendingDearchive();
		const view = render(<Composer activeSession={archived} />);
		const first = makeFile('erste.pdf');
		await pickFile(view.container, first);
		await clickSend();
		switchToNextChat(view);
		await pickFile(view.container, makeFile('zweite.pdf'));
		await finish();
		await act(async () => {});
		expect(sendMock().mock.calls[0][1]).toBe(first);
		expect(screen.getByText('zweite.pdf')).toBeTruthy();
	});

	it('keeps a refused file on the next chat’s card when the first chat’s file is sent', async () => {
		const finish = pendingDearchive();
		const view = render(<Composer activeSession={archived} />);
		await pickFile(view.container, makeFile('erste.pdf'));
		await clickSend();
		switchToNextChat(view);
		await pickFile(view.container, makeFile('gross.pdf', 10_000_001));
		await finish();
		await act(async () => {});
		expect(sendMock()).toHaveBeenCalledTimes(1);
		expect(screen.getByText('gross.pdf')).toBeTruthy();
	});

	it('keeps saving the draft while the chat re-opens', async () => {
		const finish = pendingDearchive();
		render(
			<Composer
				activeSession={archived}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={vi.fn()}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		// Text typed now must reach the draft store, also when the user
		// switches chats before the re-open settles.
		expect(mocks.draftEnabled).toBe(true);
		await finish();
	});

	it('keeps the draft when re-opening the archived chat fails', async () => {
		vi.mocked(apiPutDearchive).mockRejectedValueOnce(new Error('403'));
		const onSendPendingQuotes = vi.fn();
		render(
			<Composer
				activeSession={archived}
				pendingQuotes={QUOTES}
				onSendPendingQuotes={onSendPendingQuotes}
			/>
		);
		act(() => mocks.typeDraft(DRAFT));
		await clickSend();
		expect(onSendPendingQuotes).not.toHaveBeenCalled();
		expect(draftText()).toBe(DRAFT);
	});
});
