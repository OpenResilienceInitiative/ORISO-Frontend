// @vitest-environment jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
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
import * as api from '../../api';
import { STATUS_ARCHIVED } from '../../globalState/interfaces/SessionsDataInterface';
import { LiveChatEndNoticeScope } from '../session/LiveChatEndNoticeScope';

const mocks = vi.hoisted(() => ({
	clearDraft: vi.fn().mockResolvedValue(undefined),
	draftChange: vi.fn(),
	draftEnabled: vi.fn(),
	draftOptions: vi.fn(),
	encryptRoom: vi.fn().mockResolvedValue(undefined),
	translate: (key: string) => key,
	matrixService: { getClient: () => null }
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: mocks.translate })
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
		useTenant: () => ({ settings: {} }),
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
	useDraftMessage: (enabled: boolean, _load: unknown, options: unknown) => {
		mocks.draftEnabled(enabled);
		mocks.draftOptions(options);
		return {
			loaded: true,
			onChange: mocks.draftChange,
			clearDraftMessage: mocks.clearDraft
		};
	}
}));
vi.mock('./TipTapComposer', async () => {
	const react = await import('react');
	return {
		TipTapComposer: react.forwardRef(
			(
				props: { value: string; onChange: (text: string) => void },
				ref
			) => {
				react.useImperativeHandle(ref, () => ({
					getHTML: () => props.value,
					clear: () => {},
					runAction: () => {},
					isActionActive: () => false,
					setInsertionMarker: () => {}
				}));
				return (
					<textarea
						aria-label="Test composer"
						value={props.value}
						onChange={(event) => props.onChange(event.target.value)}
					/>
				);
			}
		)
	};
});

const session = (
	status: number | string,
	item: Record<string, unknown> = {}
) => ({
	rid: '!room:x',
	isGroup: false,
	isSession: true,
	item: {
		id: 13,
		agencyId: 1,
		matrixRoomId: '!room:x',
		status,
		registrationType: 'REGISTERED',
		messageDate: 1,
		...item
	},
	consultant: { id: 'counsellor' },
	user: { username: 'client', sessionData: {} }
});

const Composer = ({
	status = 2,
	item,
	authorities = ['CONSULTANT'],
	roomMessages,
	...props
}: Partial<React.ComponentProps<typeof MessageSubmitInterfaceComponent>> & {
	status?: number | string;
	item?: Record<string, unknown>;
	authorities?: string[];
	/** The client room's timeline, as the open conversation hands it on. */
	roomMessages?: Array<{
		_id: string;
		rid: string;
		messageTime?: string;
		message: string;
	}>;
}) => (
	<MemoryRouter initialEntries={['/notifications']}>
		<ActiveSessionContext.Provider
			value={
				{
					activeSession: session(status, item),
					reloadActiveSession: () => undefined
				} as any
			}
		>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: 'counsellor',
							grantedAuthorities: authorities,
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
						<LiveChatEndNoticeScope messages={roomMessages}>
							<MessageSubmitInterfaceComponent
								placeholder="Message"
								autoFocusEditor={false}
								{...props}
							/>
						</LiveChatEndNoticeScope>
					</E2EEContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</ActiveSessionContext.Provider>
	</MemoryRouter>
);

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

const submit = async (text: string) => {
	fireEvent.change(screen.getByLabelText('Test composer'), {
		target: { value: text }
	});
	await act(async () => {
		fireEvent.submit(
			screen
				.getByRole('button', {
					name: 'enquiry.write.input.button.title'
				})
				.closest('form')!
		);
	});
};

describe('composer outside its conversation (#1824: Activity Timeline preview)', () => {
	it('keeps the draft under the conversation’s path, not the page it is shown on', () => {
		render(
			<Composer draftActionPath="/sessions/consultant/sessionView/!room:x/13" />
		);
		expect(mocks.draftOptions).toHaveBeenLastCalledWith(
			expect.objectContaining({
				actionPath: '/sessions/consultant/sessionView/!room:x/13'
			})
		);
	});

	it('without an override, the draft path follows the current route (unchanged)', () => {
		render(<Composer />);
		expect(mocks.draftOptions).toHaveBeenLastCalledWith(
			expect.objectContaining({ actionPath: '/notifications' })
		);
	});

	it('never re-opens an archived conversation when dearchiving is not allowed', async () => {
		render(<Composer status={STATUS_ARCHIVED} allowDearchive={false} />);
		await submit('<p>Hallo</p>');
		expect(api.apiPutDearchive).not.toHaveBeenCalled();
		expect(mocks.clearDraft).not.toHaveBeenCalled();
	});

	it('still re-opens it inside the conversation (unchanged)', async () => {
		render(<Composer status={STATUS_ARCHIVED} />);
		await submit('<p>Hallo</p>');
		await waitFor(() =>
			expect(api.apiPutDearchive).toHaveBeenCalledWith(13)
		);
	});

	// Follow-up to the #3002 review: a direct-link or invite-link account
	// registers with postcode 00000. Without a conversationType its normal
	// case is not a live chat, so it is re-opened like any other case.
	it('re-opens an archived registered case with the 00000 postcode', async () => {
		render(
			<Composer
				status={STATUS_ARCHIVED}
				item={{ conversationType: undefined, postcode: '00000' }}
			/>
		);
		await submit('<p>Hallo</p>');
		await waitFor(() =>
			expect(api.apiPutDearchive).toHaveBeenCalledWith(13)
		);
	});

	// Frank, 11 Dec 2026: an archived live chat stays ended and read-only. A
	// tab that already knows it is archived must not re-open it.
	describe('an archived live chat', () => {
		const liveChat = { conversationType: 'LIVE_CHAT' };

		it.each([
			['the server type', liveChat],
			[
				'the registration of a guest',
				{ conversationType: undefined, registrationType: 'ANONYMOUS' }
			],
			[
				// The same rule as isArchivedOnServer: a postcode-0 case
				// without a registration type counts as a live chat there, so
				// it is not re-opened here. An explicit REGISTERED beats the
				// postcode (direct-link and invite-link accounts use 00000).
				'the postcode of a guest',
				{
					conversationType: undefined,
					registrationType: undefined,
					postcode: 0
				}
			]
		])(
			'is neither re-opened nor written to (known from %s)',
			async (_label, item) => {
				render(<Composer status={STATUS_ARCHIVED} item={item} />);
				await submit('<p>Hallo</p>');
				expect(api.apiPutDearchive).not.toHaveBeenCalled();
				expect(api.apiSendMessage).not.toHaveBeenCalled();
				expect(mocks.clearDraft).not.toHaveBeenCalled();
			}
		);

		it('is recognised with the status as a string too', async () => {
			render(<Composer status="4" item={liveChat} />);
			expect(
				await screen.findByText('liveChat.ended.title')
			).toBeTruthy();
			await submit('<p>Hallo</p>');
			expect(api.apiPutDearchive).not.toHaveBeenCalled();
			expect(api.apiSendMessage).not.toHaveBeenCalled();
			expect(mocks.clearDraft).not.toHaveBeenCalled();
		});

		it('does not block the supervision composer before its room id resolves', async () => {
			render(
				<Composer
					status={STATUS_ARCHIVED}
					item={liveChat}
					accent="supervision"
				/>
			);
			await act(async () => undefined);
			expect(screen.queryByText('liveChat.ended.title')).toBeNull();
		});

		it.each([
			['the counsellor', ['CONSULTANT']],
			['the advice seeker', ['ASKER']]
		])(
			'tells %s the chat has ended, not that a message re-opens it',
			async (_label, authorities) => {
				render(
					<Composer
						status={STATUS_ARCHIVED}
						item={liveChat}
						authorities={authorities}
					/>
				);
				expect(
					await screen.findByText('liveChat.ended.title')
				).toBeTruthy();
				expect(
					screen.getByText('archive.submitInfo.liveChatMessage')
				).toBeTruthy();
				expect(
					screen.queryByText('archive.submitInfo.message')
				).toBeNull();
			}
		);

		it('still lets a note go to its side room, without re-opening it', async () => {
			render(
				<Composer
					status={STATUS_ARCHIVED}
					item={liveChat}
					targetRoomId="!team:x"
					teamDiscussion
				/>
			);
			await submit('<p>Notiz</p>');
			await waitFor(() => expect(api.apiSendMessage).toHaveBeenCalled());
			expect(
				JSON.stringify(vi.mocked(api.apiSendMessage).mock.calls[0])
			).toContain('!team:x');
			expect(api.apiPutDearchive).not.toHaveBeenCalled();
			expect(screen.queryByText('liveChat.ended.title')).toBeNull();
		});

		// Frank, 11 Dec 2026: an ended live chat (status 3, "Chat beenden")
		// is read-only like an archived one. A restored live chat comes back
		// from the server as ended (status 3), so it stays read-only too.
		it.each([
			['ended with "Chat beenden"', 3],
			['ended, as a string', '3']
		])(
			'an ended live chat (%s) is read-only with the same notice',
			async (_label, status) => {
				render(<Composer status={status} item={liveChat} />);
				expect(
					await screen.findByText('liveChat.ended.title')
				).toBeTruthy();
				await submit('<p>Hallo</p>');
				expect(api.apiSendMessage).not.toHaveBeenCalled();
				expect(api.apiPutDearchive).not.toHaveBeenCalled();
				expect(mocks.clearDraft).not.toHaveBeenCalled();
			}
		);

		it('a retry of a failed message is not sent into an ended live chat', async () => {
			const onRetrySettled = vi.fn();
			render(
				<Composer
					status={3}
					item={liveChat}
					onRetrySettled={onRetrySettled}
					retryRequest={{
						requestId: 'retry-ended',
						failedSendId: 'failed-1',
						message: 'Hallo',
						transportMessage: 'Hallo',
						isAside: false,
						mentionedUserIds: [],
						targetRoomId: '!room:x',
						feedbackMailIntent: false
					}}
				/>
			);
			await waitFor(() =>
				expect(onRetrySettled).toHaveBeenCalledWith('retry-ended')
			);
			expect(api.apiSendMessage).not.toHaveBeenCalled();
			expect(screen.getByText('liveChat.ended.title')).toBeTruthy();
		});

		it('an ended live chat still lets a note go to its side room', async () => {
			render(
				<Composer
					status={3}
					item={liveChat}
					targetRoomId="!team:x"
					teamDiscussion
				/>
			);
			await submit('<p>Notiz</p>');
			await waitFor(() => expect(api.apiSendMessage).toHaveBeenCalled());
			expect(
				JSON.stringify(vi.mocked(api.apiSendMessage).mock.calls[0])
			).toContain('!team:x');
			expect(api.apiPutDearchive).not.toHaveBeenCalled();
			expect(screen.queryByText('liveChat.ended.title')).toBeNull();
		});

		it('an ordinary finished case (status 3) stays writable', async () => {
			render(
				<Composer
					status={3}
					item={{ registrationType: 'REGISTERED', postcode: '12345' }}
				/>
			);
			await submit('<p>Hallo</p>');
			await waitFor(() => expect(api.apiSendMessage).toHaveBeenCalled());
			expect(screen.queryByText('liveChat.ended.title')).toBeNull();
		});

		it('a restored live chat (archived, then back as ended) stays read-only', async () => {
			const view = render(
				<Composer status={STATUS_ARCHIVED} item={liveChat} />
			);
			expect(
				await screen.findByText('liveChat.ended.title')
			).toBeTruthy();
			view.rerender(<Composer status={3} item={liveChat} />);
			expect(
				await screen.findByText('liveChat.ended.title')
			).toBeTruthy();
			await submit('<p>Hallo</p>');
			expect(api.apiSendMessage).not.toHaveBeenCalled();
			expect(api.apiPutDearchive).not.toHaveBeenCalled();
		});

		// Typing in the client room is a signal to the guest ("… schreibt"):
		// an ended live chat takes none, as nothing will follow it.
		it('typing in an ended live chat sends no typing signal', async () => {
			const isTyping = vi.fn();
			render(<Composer status={3} item={liveChat} isTyping={isTyping} />);
			expect(
				await screen.findByText('liveChat.ended.title')
			).toBeTruthy();
			fireEvent.change(screen.getByLabelText('Test composer'), {
				target: { value: '<p>Hallo</p>' }
			});
			expect(isTyping).not.toHaveBeenCalled();
		});

		it('typing in a running live chat still signals it', () => {
			const isTyping = vi.fn();
			render(<Composer status={2} item={liveChat} isTyping={isTyping} />);
			fireEvent.change(screen.getByLabelText('Test composer'), {
				target: { value: '<p>Hallo</p>' }
			});
			expect(isTyping).toHaveBeenCalledWith(false);
		});

		it('a running live chat (status 2) stays writable', async () => {
			render(<Composer status={2} item={liveChat} />);
			await submit('<p>Hallo</p>');
			await waitFor(() => expect(api.apiSendMessage).toHaveBeenCalled());
			expect(screen.queryByText('liveChat.ended.title')).toBeNull();
		});

		it('still re-opens an ordinary archived case', async () => {
			render(
				<Composer
					status={STATUS_ARCHIVED}
					item={{ registrationType: 'REGISTERED', postcode: '12345' }}
				/>
			);
			await submit('<p>Hallo</p>');
			await waitFor(() =>
				expect(api.apiPutDearchive).toHaveBeenCalledWith(13)
			);
		});
	});
});

// Frank, 12 Dec 2026: the guest ends the chat while the counsellor has it
// open. The "chat ended" notice arrives live; the composer closes at once,
// without a reload. The open conversation (SessionStream) hands its composer
// the session through LiveChatEndNoticeScope; the Activity Timeline preview
// does not.
describe('the "chat ended" notice arrives in the open live chat', () => {
	const liveChat = { conversationType: 'LIVE_CHAT' };
	const hello = {
		_id: 'hello',
		rid: '!room:x',
		messageTime: String(Date.now() - 60_000),
		message: 'Hallo'
	};
	const userLeft = {
		_id: 'end',
		messageTime: String(Date.now() + 1000),
		rid: '!room:x',
		message: `[SYSTEM_NOTIFICATION]${JSON.stringify({
			type: 'USER_LEFT_CHAT',
			username: 'Fuchs',
			endedBy: 'ADVICE_SEEKER'
		})}`
	};

	it('closes the composer at once and sends nothing more', async () => {
		const isTyping = vi.fn();
		const view = render(
			<Composer
				status={2}
				item={liveChat}
				isTyping={isTyping}
				roomMessages={[hello]}
			/>
		);
		expect(screen.queryByText('liveChat.ended.title')).toBeNull();

		view.rerender(
			<Composer
				status={2}
				item={liveChat}
				isTyping={isTyping}
				roomMessages={[hello, userLeft]}
			/>
		);

		expect(await screen.findByText('liveChat.ended.title')).toBeTruthy();
		await submit('<p>Hallo</p>');
		expect(api.apiSendMessage).not.toHaveBeenCalled();
		expect(api.apiPutDearchive).not.toHaveBeenCalled();
		expect(isTyping).not.toHaveBeenCalled();
	});

	it('a running live chat without the notice stays writable', async () => {
		render(<Composer status={2} item={liveChat} roomMessages={[hello]} />);
		await submit('<p>Hallo</p>');
		await waitFor(() => expect(api.apiSendMessage).toHaveBeenCalled());
		expect(screen.queryByText('liveChat.ended.title')).toBeNull();
	});
});
