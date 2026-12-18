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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MessageSubmitInterfaceComponent } from './messageSubmitInterfaceComponent';
import {
	buildMockActiveSession,
	buildMockGroupSession,
	buildMockInternalGroupSession,
	ComposerStoryDecorator,
	mockComposerUserData
} from './__storybook__/composerStoryDecorator';
import { AUTHORITIES, SessionTypeContext } from '../../globalState';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import en from '../../resources/i18n/en/common.json';
import { chatTransportService } from '../../services/chatTransportService';
import { SUPERVISOR_FEEDBACK_PREFIX } from '../message/messageConstants';

// Browser drawing is outside the recipient/hydration contract.
vi.hoisted(() => {
	Object.defineProperty(document, 'elementFromPoint', {
		configurable: true,
		value: () => null
	});
	Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
		configurable: true,
		value: () =>
			new Proxy(
				{},
				{
					get: (_target, key) =>
						key === 'measureText' ? () => ({ width: 0 }) : () => {}
				}
			)
	});
});

vi.mock('../../api/apiPostError', async (original) => ({
	...(await original<typeof import('../../api/apiPostError')>()),
	apiPostError: async () => ({})
}));

const attachmentSend = vi.hoisted(() => vi.fn());
vi.mock('../../api/apiSendMatrixAttachmentMessage', () => ({
	apiSendMatrixAttachmentMessage: attachmentSend
}));

vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ ready: true, encryptRoom: async () => {} })
}));

const i18n = createInstance().use(initReactI18next);
const session = buildMockGroupSession();
session.user.username = 'group-chat-system-40';
session.item.askerMatrixUserId = '@group-chat-system-40:predev.oriso.org';
session.consultant = { username: 'bart', displayName: 'Bart' };
const userData = {
	...mockComposerUserData,
	userName: 'bart',
	displayName: 'Bart'
};
const homer = { userId: '@homer:predev.oriso.org', name: 'Homer' };
const marge = { userId: '@marge:predev.oriso.org', name: 'Marge' };
const system = {
	userId: '@group-chat-system-40:predev.oriso.org',
	name: 'group-chat-system-40'
};

function Composer({
	members,
	user = userData,
	chat = session,
	...props
}: {
	members: (typeof homer)[];
	user?: typeof userData;
	chat?: typeof session;
} & Partial<React.ComponentProps<typeof MessageSubmitInterfaceComponent>>) {
	return (
		<I18nextProvider i18n={i18n}>
			<MemoryRouter>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: '/sessions'
					}}
				>
					<ComposerStoryDecorator
						activeSession={chat}
						userData={user}
						roomMembers={members}
					>
						<MessageSubmitInterfaceComponent
							autoFocusEditor={false}
							placeholder="Synthetic message"
							{...props}
						/>
					</ComposerStoryDecorator>
				</SessionTypeContext.Provider>
			</MemoryRouter>
		</I18nextProvider>
	);
}

beforeEach(async () => {
	localStorage.clear();
	vi.restoreAllMocks();
	await i18n.init({
		lng: 'en',
		fallbackLng: false,
		resources: { en: { translation: en } }
	});
});
afterEach(() => {
	cleanup();
	localStorage.clear();
});

async function sendPrivateDraft() {
	const editor = screen.getByRole('textbox');
	const user = userEvent.setup();
	await user.click(editor);
	await user.type(editor, 'Synthetic private draft');
	await user.click(
		screen.getByRole('button', {
			name: i18n.t('enquiry.write.input.button.title')
		})
	);
	return editor;
}

async function waitForSendToSettle() {
	const button = screen.getByRole('button', {
		name: i18n.t('enquiry.write.input.button.title')
	});
	// Transport completion precedes the pause that lets the draft clear.
	await waitFor(
		() => expect(button.classList.contains('sendButton--empty')).toBe(true),
		{ timeout: 3000 }
	);
}

// Product owner, 11 Dec 2026: the "send to only some people" feature and its
// recipient menu are gone from every chat. Every message goes to the whole
// room it is written in; nothing narrows its audience.
// The removed menu was a split button next to the field ("Alle" + chevron).
const pickerShown = () =>
	document.querySelector(
		'.textarea__wrapper-send-message .splitButton, .textarea__audienceSelector'
	) !== null;

// Options rebuild at 700 ms and 1800 ms after mount; a picker would be back
// by then.
const letRosterSettle = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 2000));
	});

const storeStaleRecipient = (chatId: number) =>
	localStorage.setItem(
		`oriso.audienceSelection.${chatId}`,
		JSON.stringify([homer.userId])
	);

describe('a Gesprächskreis (event chat)', () => {
	it('shows no recipient menu, also with many members', async () => {
		render(<Composer members={[system, homer, marge]} />);
		await screen.findByRole('textbox');
		await letRosterSettle();
		expect(pickerShown()).toBe(false);
		expect(
			screen.queryByRole('button', {
				name: i18n.t('message.audience.all')
			})
		).toBeNull();
	});

	it('sends to the whole group room, ignoring a recipient stored by an older version', async () => {
		const send = vi
			.spyOn(chatTransportService, 'sendTextMessage')
			.mockResolvedValue({ event_id: '$synthetic' });
		storeStaleRecipient(session.item.id);
		render(
			<Composer
				members={[system, homer, marge]}
				supervisionRoomId="!synthetic-side:example.org"
			/>
		);
		await letRosterSettle();
		await sendPrivateDraft();
		await waitFor(() => expect(send).toHaveBeenCalledOnce());
		await waitForSendToSettle();
		expect(screen.queryByRole('alert')).toBeNull();
		expect(send.mock.calls[0][0].matrixRoomId).toBe(
			'!storybook-group:example.org'
		);
		expect(send.mock.calls[0][0].message).not.toContain('VISIBLE_TO');
		expect(send.mock.calls[0][0].message).not.toContain(homer.userId);
		// The stored list of recipients is gone from the browser.
		expect(
			localStorage.getItem(`oriso.audienceSelection.${session.item.id}`)
		).toBeNull();
	});

	it('sends a reviewed voice note to the whole group room', async () => {
		class Recorder {
			static isTypeSupported = () => true;
			state = 'inactive';
			mimeType = 'audio/webm';
			ondataavailable: ((event: { data: Blob }) => void) | null = null;
			onstop: (() => void) | null = null;
			onerror: (() => void) | null = null;
			start() {
				this.state = 'recording';
			}
			stop() {
				this.state = 'inactive';
				this.ondataavailable?.({
					data: new Blob(['synthetic audio'], { type: this.mimeType })
				});
				this.onstop?.();
			}
		}
		attachmentSend.mockReset().mockResolvedValue(undefined);
		vi.stubGlobal('MediaRecorder', Recorder);
		const createObjectURL = vi
			.spyOn(URL, 'createObjectURL')
			.mockReturnValue('blob:synthetic-voice');
		const revokeObjectURL = vi
			.spyOn(URL, 'revokeObjectURL')
			.mockImplementation(() => {});
		const mediaDevices = Object.getOwnPropertyDescriptor(
			navigator,
			'mediaDevices'
		);
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: {
				getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] })
			}
		});
		try {
			storeStaleRecipient(session.item.id);
			render(<Composer members={[system, homer, marge]} />);
			fireEvent.click(
				await screen.findByRole('button', {
					name: i18n.t('message.submit.toolbar.voiceRecording.label')
				})
			);
			fireEvent.click(
				await screen.findByRole('button', { name: i18n.t('app.stop') })
			);
			await screen.findByRole('button', {
				name: i18n.t('voice.recording.discard')
			});
			await userEvent.setup().click(
				screen.getByRole('button', {
					name: i18n.t('enquiry.write.input.button.title')
				})
			);
			await waitFor(() => expect(attachmentSend).toHaveBeenCalledOnce());
			await waitForSendToSettle();
			expect(attachmentSend.mock.calls[0][0]).toBe(
				'!storybook-group:example.org'
			);
			expect(screen.queryByRole('alert')).toBeNull();
		} finally {
			vi.unstubAllGlobals();
			createObjectURL.mockRestore();
			revokeObjectURL.mockRestore();
			if (mediaDevices) {
				Object.defineProperty(navigator, 'mediaDevices', mediaDevices);
			} else {
				delete (navigator as { mediaDevices?: unknown }).mediaDevices;
			}
		}
	});
});

describe('an internal colleagues chat ("Nachricht an die Kolleg:innen")', () => {
	const internal = buildMockInternalGroupSession();

	it('shows no recipient menu and sends to the whole room', async () => {
		const send = vi
			.spyOn(chatTransportService, 'sendTextMessage')
			.mockResolvedValue({ event_id: '$synthetic' });
		storeStaleRecipient(internal.item.id);
		render(<Composer chat={internal} members={[system, homer, marge]} />);
		await letRosterSettle();
		expect(pickerShown()).toBe(false);
		await sendPrivateDraft();
		await waitFor(() => expect(send).toHaveBeenCalledOnce());
		await waitForSendToSettle();
		expect(send.mock.calls[0][0].matrixRoomId).toBe(
			'!storybook-internal:example.org'
		);
		expect(send.mock.calls[0][0].message).not.toContain('VISIBLE_TO');
	});
});

describe('an advice seeker in a Gesprächskreis', () => {
	it('sends to the whole group room', async () => {
		const send = vi
			.spyOn(chatTransportService, 'sendTextMessage')
			.mockResolvedValue({ event_id: '$synthetic' });
		render(
			<Composer
				members={[system, homer, marge]}
				user={{
					...userData,
					userName: 'homer',
					displayName: 'Homer',
					grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
				}}
			/>
		);
		await sendPrivateDraft();
		await waitFor(() => expect(send).toHaveBeenCalledOnce());
		await waitForSendToSettle();
		expect(pickerShown()).toBe(false);
		expect(send.mock.calls[0][0].matrixRoomId).toBe(
			'!storybook-group:example.org'
		);
		expect(send.mock.calls[0][0].message).not.toContain('VISIBLE_TO');
	});
});

describe('a supervisor in a 1:1 case', () => {
	it('sends feedback to the supervision side room, never to the client room', async () => {
		const send = vi
			.spyOn(chatTransportService, 'sendTextMessage')
			.mockResolvedValue({ event_id: '$synthetic' });
		const oneToOne = buildMockActiveSession();
		render(
			<Composer
				chat={oneToOne as typeof session}
				members={[system, homer]}
				isSupervisor
				supervisionRoomId="!synthetic-side:example.org"
			/>
		);
		await sendPrivateDraft();
		await waitFor(() => expect(send).toHaveBeenCalledOnce());
		await waitForSendToSettle();
		expect(pickerShown()).toBe(false);
		expect(send.mock.calls[0][0].matrixRoomId).toBe(
			'!synthetic-side:example.org'
		);
		expect(send.mock.calls[0][0].message).toContain(
			SUPERVISOR_FEEDBACK_PREFIX
		);
		expect(send.mock.calls[0][0].message).not.toContain('VISIBLE_TO');
	});
});
