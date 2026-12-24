// @vitest-environment oriso-jsdom
/**
 * Dev test 2 Dec 2026: text typed while the first enquiry message was still
 * sending was discarded with it. The send clears only what went out.
 */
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
import { apiSendEnquiry } from '../../api';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { MessageSubmitInterfaceComponent } from './messageSubmitInterfaceComponent';
import {
	ActiveSessionContext,
	E2EEContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';

const mocks = vi.hoisted(() => ({
	sendEnquiry: vi.fn(),
	reloadActiveSession: vi.fn(),
	clearDraft: vi.fn().mockResolvedValue(undefined),
	retireDraft: vi.fn().mockResolvedValue(undefined),
	draftChange: vi.fn(),
	encryptRoom: vi.fn().mockResolvedValue(undefined),
	translate: (key: string) => key,
	composerClear: vi.fn(),
	typeDraft: (_text: string) => {},
	liveHtml: () => '',
	dropFiles: (_files: File[]) => {},
	matrixService: {
		getClient: () => null,
		sendMessage: vi.fn().mockResolvedValue({ event_id: '$event' })
	}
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
vi.mock('../../api/apiSendEnquiry', () => ({
	apiCheckEnquiryPermission: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('./messageEncryptionMode', async (importOriginal) => ({
	...(await importOriginal<typeof import('./messageEncryptionMode')>()),
	resolveEnquiryMatrixRoom: vi.fn(async () => ({
		status: 'ready',
		roomId: '!enquiry:example.org'
	})),
	sendEncryptedInitialEnquiry: mocks.sendEnquiry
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
	useDraftMessage: (_enabled: boolean, _load: unknown, options: any) => ({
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
			mocks.liveHtml = () => valueRef.current;
			mocks.typeDraft = props.onChange;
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
const SENT = '<p>Guten Tag, ich habe eine Mahnung bekommen.</p>';
const enquiry = {
	rid: null,
	isGroup: false,
	isSession: true,
	item: {
		id: 600,
		agencyId: 101,
		matrixRoomId: '!enquiry:example.org',
		status: 1,
		registrationType: 'REGISTERED',
		conversationType: 'AGENCY_COUNSELLING'
	},
	consultant: null,
	user: { username: 'lisa', sessionData: {} }
};

const EnquiryComposer = () => (
	<MemoryRouter>
		<ActiveSessionContext.Provider
			value={
				{
					activeSession: enquiry,
					reloadActiveSession: mocks.reloadActiveSession
				} as any
			}
		>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: 'lisa',
							grantedAuthorities: ['ASKER'],
							agencies: []
						}
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={{ type: 'enquiry', path: '/sessions/user' } as any}
				>
					<E2EEContext.Provider
						value={{ isE2eeEnabled: true } as any}
					>
						<MessageSubmitInterfaceComponent
							placeholder="Message"
							autoFocusEditor={false}
						/>
					</E2EEContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</ActiveSessionContext.Provider>
	</MemoryRouter>
);

const sendSlowly = async () => {
	let finish!: () => void;
	mocks.sendEnquiry.mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = () =>
					resolve({
						sessionId: 600,
						matrixRoomId: '!enquiry:example.org'
					});
			})
	);
	render(<EnquiryComposer />);
	act(() => mocks.typeDraft(SENT));
	fireEvent.click(screen.getByRole('button', SEND));
	await waitFor(() => expect(mocks.sendEnquiry).toHaveBeenCalledTimes(1));
	return () => act(async () => finish());
};

describe('the first enquiry message', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.sendEnquiry.mockReset();
	});
	afterEach(cleanup);

	it('acknowledges a confirmed first enquiry after the original login returns', async () => {
		const finish = await sendSlowly();
		window.localStorage.setItem('oriso.accountRevision', 'returned');
		await finish();
		expect(mocks.reloadActiveSession).toHaveBeenCalledTimes(1);
		expect(mocks.clearDraft).toHaveBeenCalledTimes(1);
	});

	it.each([true, false])(
		'finalizes the accepted event once without losing a later draft (edited: %s)',
		async (edited) => {
			const { sendEncryptedInitialEnquiry } = await vi.importActual<
				typeof import('./messageEncryptionMode')
			>('./messageEncryptionMode');
			const storage = new Map<string, string>();
			mocks.sendEnquiry.mockImplementation((input) =>
				sendEncryptedInitialEnquiry({
					...input,
					storage: {
						getItem: (key) => storage.get(key) ?? null,
						setItem: (key, value) => {
							storage.set(key, value);
						},
						removeItem: (key) => {
							storage.delete(key);
						}
					}
				})
			);
			vi.mocked(apiSendEnquiry)
				.mockRejectedValueOnce(new TypeError('offline'))
				.mockResolvedValueOnce({
					sessionId: 600,
					matrixRoomId: '!enquiry:example.org'
				} as any);
			render(<EnquiryComposer />);
			act(() => mocks.typeDraft(SENT));
			await act(async () => {
				fireEvent.click(screen.getByRole('button', SEND));
			});
			expect(apiSendEnquiry).toHaveBeenCalledTimes(1);
			expect([...storage.values()]).toEqual(['$event']);
			const next = '<p>Andere Frage.</p>';
			if (edited) act(() => mocks.typeDraft(next));
			await act(async () => {
				fireEvent.click(screen.getByRole('button', SEND));
			});
			expect(mocks.matrixService.sendMessage).toHaveBeenCalledTimes(1);
			expect(apiSendEnquiry).toHaveBeenCalledTimes(2);
			expect(storage.size).toBe(0);
			expect(mocks.liveHtml()).toBe(edited ? next : '');
			expect(mocks.clearDraft).toHaveBeenCalledTimes(edited ? 0 : 1);
			const options = mocks.matrixService.sendMessage.mock.calls[0][2];
			expect(options?.canSend).toBeTypeOf('function');
		}
	);

	it('keeps both steps of the first enquiry on the original login', async () => {
		const pending = Promise.withResolvers<void>();
		mocks.sendEnquiry.mockReturnValueOnce(pending.promise);
		const { container } = render(<EnquiryComposer />);
		expect(container.querySelector('input[type="file"]')).toBeNull();
		act(() => mocks.typeDraft(SENT));
		fireEvent.click(screen.getByRole('button', SEND));
		await waitFor(() => expect(mocks.sendEnquiry).toHaveBeenCalledTimes(1));
		const { sendEncryptedMatrixMessage, finalizeEnquiry } =
			mocks.sendEnquiry.mock.calls[0][0];
		window.localStorage.setItem('oriso.accountRevision', 'changed');
		await expect(sendEncryptedMatrixMessage('first')).rejects.toMatchObject(
			{ name: 'AbortError' }
		);
		await expect(finalizeEnquiry('$event')).rejects.toMatchObject({
			name: 'AbortError'
		});
		expect(mocks.matrixService.sendMessage).not.toHaveBeenCalled();
		expect(apiSendEnquiry).not.toHaveBeenCalled();
		await act(async () =>
			pending.reject(new DOMException('cancelled', 'AbortError'))
		);
		expect(mocks.clearDraft).not.toHaveBeenCalled();
		expect(screen.getByText('statusOverlay.error.text')).toBeTruthy();
	});

	it('keeps what was typed while it was sending', async () => {
		const finish = await sendSlowly();
		act(() =>
			mocks.typeDraft(`${SENT}<p>Und noch eine Frage zur Rate.</p>`)
		);
		await finish();
		await waitFor(() =>
			expect(screen.getByTestId('composer-draft').textContent).toBe(
				'<p>Und noch eine Frage zur Rate.</p>'
			)
		);
		expect(mocks.composerClear).not.toHaveBeenCalled();
		// The sent text's draft goes, the new text becomes the next draft.
		expect(mocks.clearDraft).toHaveBeenCalledTimes(1);
		expect(mocks.draftChange).toHaveBeenLastCalledWith(
			'<p>Und noch eine Frage zur Rate.</p>'
		);
	});

	it('reports a centre blocked for its legal texts in the error pop-up only (#3068)', async () => {
		mocks.sendEnquiry.mockRejectedValue(
			new Response('', {
				status: 403,
				headers: { 'X-Reason': 'CENTRE_LEGAL_TEXTS_MISSING' }
			})
		);
		render(<EnquiryComposer />);
		act(() => mocks.typeDraft(SENT));
		await act(async () => {
			fireEvent.click(screen.getByRole('button', SEND));
		});

		await waitFor(() =>
			expect(appSnackbarStack.getSnapshot().map(({ id }) => id)).toEqual([
				'counselling.legalTexts.blocked'
			])
		);
		expect(
			screen.queryByText('counselling.legalTexts.blocked.title')
		).toBeNull();
		expect(screen.getByTestId('composer-draft').textContent).toBe(SENT);
		appSnackbarStack.clear();
	});

	it('empties the composer when nothing was typed meanwhile', async () => {
		const finish = await sendSlowly();
		await finish();
		await waitFor(() => expect(mocks.composerClear).toHaveBeenCalled());
		expect(screen.getByTestId('composer-draft').textContent).toBe('');
		expect(mocks.clearDraft).toHaveBeenCalledTimes(1);
	});

	// Review of #2776: the next draft must be what the composer holds after
	// the old draft was deleted, not the snapshot taken before that wait.
	it('saves words typed while the old draft was being deleted', async () => {
		let draftDeleted!: () => void;
		mocks.clearDraft.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					draftDeleted = resolve;
				})
		);
		const finish = await sendSlowly();
		act(() =>
			mocks.typeDraft(`${SENT}<p>Und noch eine Frage zur Rate.</p>`)
		);
		await finish();
		await waitFor(() => expect(mocks.clearDraft).toHaveBeenCalledTimes(1));
		act(() =>
			mocks.typeDraft(
				'<p>Und noch eine Frage zur Rate. Und zur Frist.</p>'
			)
		);
		mocks.draftChange.mockClear();
		await act(async () => draftDeleted());
		await waitFor(() =>
			expect(mocks.draftChange).toHaveBeenLastCalledWith(
				'<p>Und noch eine Frage zur Rate. Und zur Frist.</p>'
			)
		);
	});
});
