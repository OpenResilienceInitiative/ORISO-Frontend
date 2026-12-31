// @vitest-environment oriso-jsdom
/**
 * #2976: in a room with the AI image check on, the first picture waits for
 * the consent notice. Confirm stores the consent and sends; cancel sends
 * nothing; without the check the composer sends as before.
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
import { MessageSubmitInterfaceComponent } from './messageSubmitInterfaceComponent';
import {
	ActiveSessionContext,
	E2EEContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { apiSendMatrixAttachmentMessage } from '../../api';
import {
	apiGetMediaAiConsent,
	apiGiveMediaAiConsent
} from '../../api/apiMediaAiConsent';
import { forgetMediaAiConsents } from '../aiImageConsent/mediaAiConsentStore';

const mocks = vi.hoisted(() => ({
	clearDraft: vi.fn().mockResolvedValue(undefined),
	retireDraft: vi.fn().mockResolvedValue(undefined),
	draftChange: vi.fn(),
	encryptRoom: vi.fn().mockResolvedValue(undefined),
	translate: (key: string) => key,
	composerClear: vi.fn(),
	typeDraft: (_text: string) => {},
	dropFiles: (_files: File[]) => {},
	matrixService: { getClient: () => null },
	tenantSettings: {} as Record<string, boolean>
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
		useTenant: () => ({ settings: mocks.tenantSettings }),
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
vi.mock('../../api/apiMediaAiConsent', () => ({
	apiGetMediaAiConsent: vi.fn(),
	apiGiveMediaAiConsent: vi.fn(),
	apiRevokeMediaAiConsent: vi.fn()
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
						reloadActiveSession: mocks.draftChange
					} as any
				}
			>
				<UserDataContext.Provider
					value={
						{
							userData: {
								userId: 'counsellor',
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

const sendMock = () => vi.mocked(apiSendMatrixAttachmentMessage);
const AI_ON = {
	featureMediaAiScanEnabled: false,
	featureMediaAiScanOneOnOneChatsEnabled: true
};
const consent = (consented: boolean) => ({
	roomId: '!case:example.org',
	consented,
	consentedAt: consented ? '2026-12-20T10:00:00Z' : null,
	revokedAt: null
});
const picture = () => makeFile('foto.png', 2048, 'image/png');

beforeEach(() => {
	vi.useFakeTimers({
		toFake: ['setTimeout', 'clearTimeout'],
		shouldAdvanceTime: true
	});
	vi.clearAllMocks();
	forgetMediaAiConsents();
	mocks.tenantSettings = AI_ON;
	sendMock().mockResolvedValue(undefined);
	Object.assign(URL, {
		createObjectURL: vi.fn(() => 'blob:preview'),
		revokeObjectURL: vi.fn()
	});
});
afterEach(async () => {
	try {
		await act(async () => {
			await vi.runOnlyPendingTimersAsync();
		});
	} finally {
		vi.useRealTimers();
		cleanup();
	}
});

describe('AI image check consent before the first picture (#2976)', () => {
	it('holds the picture until the notice is confirmed, then sends it', async () => {
		vi.mocked(apiGetMediaAiConsent).mockResolvedValue(consent(false));
		vi.mocked(apiGiveMediaAiConsent).mockResolvedValue(consent(true));
		const { container } = render(<Composer />);
		await pickFile(container, picture());

		await clickSend();

		const dialog = await screen.findByRole('dialog');
		expect(dialog.textContent).toContain('aiImageConsent.dialog.notice');
		expect(apiGetMediaAiConsent).toHaveBeenCalledWith('!case:example.org');
		expect(sendMock()).not.toHaveBeenCalled();

		await act(async () => {
			fireEvent.click(
				screen.getByRole('button', {
					name: 'aiImageConsent.dialog.confirm'
				})
			);
		});

		await waitFor(() => expect(sendMock()).toHaveBeenCalledTimes(1));
		expect(apiGiveMediaAiConsent).toHaveBeenCalledWith('!case:example.org');
	});

	it('sends nothing when the person cancels, and keeps the picture', async () => {
		vi.mocked(apiGetMediaAiConsent).mockResolvedValue(consent(false));
		const { container } = render(<Composer />);
		await pickFile(container, picture());

		await clickSend();
		await act(async () => {
			fireEvent.click(
				await screen.findByRole('button', { name: 'app.cancel' })
			);
		});

		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(sendMock()).not.toHaveBeenCalled();
		expect(apiGiveMediaAiConsent).not.toHaveBeenCalled();
		expect(screen.getByText('foto.png')).toBeTruthy();
	});

	it('sends at once when the consent for this room is already stored', async () => {
		vi.mocked(apiGetMediaAiConsent).mockResolvedValue(consent(true));
		const { container } = render(<Composer />);
		await pickFile(container, picture());

		await clickSend();

		await waitFor(() => expect(sendMock()).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('asks nothing for other files', async () => {
		const { container } = render(<Composer />);
		await pickFile(container, makeFile());

		await clickSend();

		await waitFor(() => expect(sendMock()).toHaveBeenCalledTimes(1));
		expect(apiGetMediaAiConsent).not.toHaveBeenCalled();
	});

	it('asks nothing while the check is off for the chat type', async () => {
		mocks.tenantSettings = {
			featureMediaAiScanEnabled: false,
			featureMediaAiScanOneOnOneChatsEnabled: false
		};
		const { container } = render(<Composer />);
		await pickFile(container, picture());

		await clickSend();

		await waitFor(() => expect(sendMock()).toHaveBeenCalledTimes(1));
		expect(apiGetMediaAiConsent).not.toHaveBeenCalled();
	});

	it('asks nothing where the check is on only by the old default', async () => {
		mocks.tenantSettings = {
			featureMediaAiScanEnabled: true,
			featureMediaAiScanOneOnOneChatsEnabled: true
		};
		const { container } = render(<Composer />);
		await pickFile(container, picture());

		await clickSend();

		await waitFor(() => expect(sendMock()).toHaveBeenCalledTimes(1));
		expect(apiGetMediaAiConsent).not.toHaveBeenCalled();
	});

	it.each([
		[
			'the supervision room',
			{ targetRoomId: '!supervision:example.org', accent: 'supervision' },
			'featureMediaAiScanSupervisionChatsEnabled',
			'!supervision:example.org'
		],
		[
			'the supervision room for a supervisor, not the client room',
			{ isSupervisor: true, supervisionRoomId: '!side:example.org' },
			'featureMediaAiScanSupervisionChatsEnabled',
			'!side:example.org'
		]
	] as const)(
		'follows the switch of %s the picture goes to',
		async (_, props, roomSwitch, roomId) => {
			vi.mocked(apiGetMediaAiConsent).mockResolvedValue(consent(false));
			mocks.tenantSettings = {
				featureMediaAiScanEnabled: false,
				[roomSwitch]: true
			};
			const { container } = render(<Composer {...props} />);
			await pickFile(container, picture());

			await clickSend();

			expect(await screen.findByRole('dialog')).toBeTruthy();
			expect(apiGetMediaAiConsent).toHaveBeenCalledWith(roomId);
			expect(sendMock()).not.toHaveBeenCalled();
		}
	);

	it.each(['another thread opens', 'the picture is replaced'])(
		'sends nothing when %s while the consent is read',
		async (change) => {
			let answer: (value: ReturnType<typeof consent>) => void = () => {};
			vi.mocked(apiGetMediaAiConsent).mockReturnValue(
				new Promise((resolve) => {
					answer = resolve;
				})
			);
			const view = render(<Composer threadRootId="$one" />);
			await pickFile(view.container, picture());
			await clickSend();
			expect(apiGetMediaAiConsent).toHaveBeenCalled();

			if (change === 'another thread opens') {
				await act(async () =>
					view.rerender(<Composer threadRootId="$two" />)
				);
			} else {
				await act(async () => mocks.dropFiles([picture()]));
			}
			await act(async () => answer(consent(true)));

			expect(sendMock()).not.toHaveBeenCalled();
		}
	);

	it('uploads and asks nothing for a supervisor without a supervision room', async () => {
		mocks.tenantSettings = {
			featureMediaAiScanEnabled: false,
			featureMediaAiScanSupervisionChatsEnabled: true
		};
		const { container } = render(<Composer isSupervisor />);
		await pickFile(container, picture());

		await clickSend();

		expect(apiGetMediaAiConsent).not.toHaveBeenCalled();
		expect(sendMock()).not.toHaveBeenCalled();
	});
});
