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
import { apiSendMatrixAttachmentMessage } from '../../api';
import { apiPutDearchive } from '../../api/apiPutDearchive';
import { apiPostError } from '../../api/apiPostError';
import { resetArchiveChecks } from './staleArchiveCheck';
import { apiGetSessionRoomBySessionId } from '../../api/apiGetSessionRooms';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

const mocks = vi.hoisted(() => ({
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
	reload: vi.fn(),
	draftEnabled: true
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
vi.mock('../../api/apiPutDearchive', () => ({
	apiPutDearchive: vi.fn()
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomBySessionId: vi.fn()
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

const SEND = { name: 'enquiry.write.input.button.title' };
const STATUS_ACTIVE = 2;
const STATUS_ARCHIVED = 4;
const session = {
	rid: null,
	isGroup: false,
	isSession: true,
	item: {
		id: 360,
		agencyId: 101,
		matrixRoomId: '!case:example.org',
		status: STATUS_ACTIVE as unknown as string,
		registrationType: 'REGISTERED',
		messageDate: 1,
		conversationType: 'AGENCY_COUNSELLING'
	},
	consultant: {},
	user: { username: 'client', sessionData: {} }
};

function Composer({
	activeSession = session,
	...props
}: Partial<React.ComponentProps<typeof MessageSubmitInterfaceComponent>> & {
	activeSession?: typeof session;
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
								userId: 'asker',
								grantedAuthorities: ['ASKER'],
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

const clickSend = async () => {
	await act(async () => {
		fireEvent.click(screen.getByRole('button', SEND));
	});
};

const serverStatus = (status: number) =>
	vi.mocked(apiGetSessionRoomBySessionId).mockResolvedValue({
		sessions: [{ session: { id: 360, status } }]
	} as any);

const makeFile = () => {
	const file = new File(['pdf'], 'befund.pdf', { type: 'application/pdf' });
	Object.defineProperty(file, 'size', { value: 2048 });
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

beforeEach(() => {
	vi.clearAllMocks();
	resetArchiveChecks();
	vi.mocked(apiSendMatrixAttachmentMessage).mockResolvedValue(undefined);
	vi.mocked(apiPutDearchive).mockResolvedValue(undefined);
	Object.assign(URL, {
		createObjectURL: vi.fn(() => 'blob:preview'),
		revokeObjectURL: vi.fn()
	});
});
afterEach(() => {
	cleanup();
	appSnackbarStack.clear();
});

// #2345: the advice seeker's tab was open while the counsellor archived the
// case. The tab still shows the case as active, so a send used to skip the
// re-open and the case stayed in the counsellor's archive.
describe('sending from a tab that missed the archive (#2345)', () => {
	const sendFile = async (props = {}) => {
		const view = render(<Composer {...props} />);
		await pickFile(view.container, makeFile());
		await clickSend();
		return view;
	};

	it('re-opens the case after the message went out when the server says it is archived', async () => {
		serverStatus(STATUS_ARCHIVED);
		const order: string[] = [];
		vi.mocked(apiPutDearchive).mockImplementation(async () => {
			order.push('dearchive');
		});
		vi.mocked(apiSendMatrixAttachmentMessage).mockImplementation(
			async () => {
				order.push('file');
			}
		);
		await sendFile();
		expect(apiGetSessionRoomBySessionId).toHaveBeenCalledWith(360);
		expect(order).toEqual(['file', 'dearchive']);
		expect(mocks.reload).toHaveBeenCalled();
	});

	it('does not wait for the check before sending', async () => {
		let answer!: (value: unknown) => void;
		vi.mocked(apiGetSessionRoomBySessionId).mockImplementationOnce(
			() => new Promise((done) => (answer = done)) as any
		);
		await sendFile();
		expect(apiSendMatrixAttachmentMessage).toHaveBeenCalledOnce();
		await act(async () =>
			answer({ sessions: [{ session: { status: STATUS_ACTIVE } }] })
		);
		expect(apiPutDearchive).not.toHaveBeenCalled();
	});

	it('leaves an active case alone', async () => {
		serverStatus(STATUS_ACTIVE);
		await sendFile();
		expect(apiSendMatrixAttachmentMessage).toHaveBeenCalledOnce();
		expect(apiPutDearchive).not.toHaveBeenCalled();
		expect(mocks.reload).not.toHaveBeenCalled();
	});

	it('does not check when the send failed', async () => {
		serverStatus(STATUS_ARCHIVED);
		vi.mocked(apiSendMatrixAttachmentMessage).mockRejectedValue(
			new Error('offline')
		);
		await sendFile();
		expect(apiGetSessionRoomBySessionId).not.toHaveBeenCalled();
		expect(apiPutDearchive).not.toHaveBeenCalled();
	});

	it('reports a failed re-open without an error page', async () => {
		serverStatus(STATUS_ARCHIVED);
		vi.mocked(apiPutDearchive).mockRejectedValue(new Error('403'));
		await sendFile();
		expect(apiPutDearchive).toHaveBeenCalledWith(360, [
			'CATCH_ALL_EXCEPT_UNAUTHORIZED'
		]);
		expect(apiPostError).toHaveBeenCalledWith(
			expect.objectContaining({ name: 'StaleTabDearchiveFailed' })
		);
	});

	it('does not ask when nothing goes out', async () => {
		serverStatus(STATUS_ARCHIVED);
		render(<Composer />);
		await clickSend();
		expect(apiGetSessionRoomBySessionId).not.toHaveBeenCalled();
	});

	it('does not ask for a group chat or an enquiry', async () => {
		serverStatus(STATUS_ARCHIVED);
		await sendFile({ activeSession: { ...session, isGroup: true } });
		cleanup();
		await sendFile({
			activeSession: {
				...session,
				item: { ...session.item, status: 1 as unknown as string }
			}
		});
		expect(apiGetSessionRoomBySessionId).not.toHaveBeenCalled();
		expect(apiPutDearchive).not.toHaveBeenCalled();
	});

	it('never re-opens a live chat, for a guest or a registered live-chat user', async () => {
		serverStatus(STATUS_ARCHIVED);
		await sendFile({
			activeSession: {
				...session,
				item: { ...session.item, conversationType: 'LIVE_CHAT' }
			}
		});
		cleanup();
		await sendFile({
			activeSession: {
				...session,
				item: {
					...session.item,
					conversationType: undefined as unknown as string,
					registrationType: 'ANONYMOUS'
				}
			}
		});
		expect(apiSendMatrixAttachmentMessage).toHaveBeenCalledTimes(2);
		expect(apiGetSessionRoomBySessionId).not.toHaveBeenCalled();
		expect(apiPutDearchive).not.toHaveBeenCalled();
		expect(apiPostError).not.toHaveBeenCalled();
	});

	it('does not re-open when the server knows the case as a live chat', async () => {
		vi.mocked(apiGetSessionRoomBySessionId).mockResolvedValue({
			sessions: [
				{
					session: {
						id: 360,
						status: STATUS_ARCHIVED,
						conversationType: 'LIVE_CHAT'
					}
				}
			]
		} as any);
		await sendFile();
		expect(apiGetSessionRoomBySessionId).toHaveBeenCalledWith(360);
		expect(apiPutDearchive).not.toHaveBeenCalled();
		expect(apiPostError).not.toHaveBeenCalled();
	});

	it('does not re-open from a composer that may not re-open', async () => {
		serverStatus(STATUS_ARCHIVED);
		await sendFile({ allowDearchive: false });
		expect(apiGetSessionRoomBySessionId).not.toHaveBeenCalled();
	});

	it('does not re-open the case for a note in a side room', async () => {
		serverStatus(STATUS_ARCHIVED);
		await sendFile({ teamDiscussion: true, targetRoomId: '!team:x.org' });
		cleanup();
		await sendFile({ targetRoomId: '!supervision:x.org' });
		expect(apiGetSessionRoomBySessionId).not.toHaveBeenCalled();
		expect(apiPutDearchive).not.toHaveBeenCalled();
	});
});
