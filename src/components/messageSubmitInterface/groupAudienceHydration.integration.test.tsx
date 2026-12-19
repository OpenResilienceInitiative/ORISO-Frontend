// @vitest-environment jsdom
import * as React from 'react';
import {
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
	buildMockGroupSession,
	buildMockInternalGroupSession,
	ComposerStoryDecorator,
	mockComposerUserData
} from './__storybook__/composerStoryDecorator';
import { AUTHORITIES, SessionTypeContext } from '../../globalState';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import en from '../../resources/i18n/en/common.json';
import { chatTransportService } from '../../services/chatTransportService';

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
	members: (typeof homer & { membership?: string })[];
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

async function chooseHomer() {
	fireEvent.click(
		await screen.findByRole('button', {
			name: i18n.t('message.audience.all')
		})
	);
	fireEvent.click(screen.getByRole('button', { name: 'Homer' }));
	fireEvent.click(
		screen.getByRole('button', {
			name: i18n.t('message.audience.closeMenu')
		})
	);
}

it('only offers joined people in the circle recipient menu', async () => {
	render(
		<Composer
			members={[
				homer,
				marge,
				{
					userId: '@invitee:predev.oriso.org',
					name: 'Invited counsellor',
					membership: 'invite'
				},
				{
					userId: '@departed:predev.oriso.org',
					name: 'Departed counsellor',
					membership: 'leave'
				},
				{
					userId: '@removed:predev.oriso.org',
					name: 'Removed counsellor',
					membership: 'ban'
				}
			]}
		/>
	);
	fireEvent.click(
		await screen.findByRole('button', {
			name: i18n.t('message.audience.all')
		})
	);
	expect(screen.getByRole('button', { name: 'Homer' })).not.toBeNull();
	expect(screen.getByRole('button', { name: 'Marge' })).not.toBeNull();
	expect(
		screen.queryByRole('button', { name: /Invited|Departed|Removed/ })
	).toBeNull();
});

it.each([false, true])(
	'does not broaden a deliberate human audience when membership shrinks and returns (restoreFull=%s)',
	async (restoreFull) => {
		const send = vi.spyOn(chatTransportService, 'sendTextMessage');
		const view = render(<Composer members={[system, homer, marge]} />);
		await chooseHomer();
		view.rerender(<Composer members={[system, homer]} />);
		if (restoreFull)
			view.rerender(<Composer members={[system, homer, marge]} />);
		const editor = await sendPrivateDraft();
		await screen.findByRole('alert');
		expect(send).not.toHaveBeenCalled();
		expect(editor.textContent).toBe('Synthetic private draft');
		expect(localStorage.getItem('oriso.audienceSelection.9001')).toBe(
			JSON.stringify([homer.userId])
		);
	}
);

it.each([homer.userId, marge.userId])(
	'preserves a stored human restriction before all members have loaded: %s',
	async (recipient) => {
		const send = vi.spyOn(chatTransportService, 'sendTextMessage');
		localStorage.setItem(
			'oriso.audienceSelection.9001',
			JSON.stringify([recipient])
		);
		const writes = vi.spyOn(Storage.prototype, 'setItem');
		const view = render(<Composer members={[]} />);
		view.rerender(<Composer members={[system, homer]} />);
		view.rerender(<Composer members={[system, homer, marge]} />);
		const editor = await sendPrivateDraft();
		await screen.findByRole('alert');
		expect(send).not.toHaveBeenCalled();
		expect(editor.textContent).toBe('Synthetic private draft');
		expect(localStorage.getItem('oriso.audienceSelection.9001')).toBe(
			JSON.stringify([recipient])
		);
		expect(
			writes.mock.calls
				.filter(([key]) => key === 'oriso.audienceSelection.9001')
				.every(([, value]) => value === JSON.stringify([recipient]))
		).toBe(true);
	}
);

it('blocks a stored technical target until Everyone is deliberately chosen without offering the technical account', async () => {
	const send = vi
		.spyOn(chatTransportService, 'sendTextMessage')
		.mockResolvedValue({ event_id: '$synthetic' });
	localStorage.setItem(
		'oriso.audienceSelection.9001',
		JSON.stringify(['group-chat-system-40'])
	);
	render(<Composer members={[system, homer, marge]} />);
	const editor = await sendPrivateDraft();
	const alert = await screen.findByRole('alert');
	expect(alert.textContent).toContain(
		i18n.t('message.audience.unresolved.headline')
	);
	expect(send).not.toHaveBeenCalled();
	expect(editor.textContent).toBe('Synthetic private draft');
	fireEvent.click(
		screen.getByRole('button', {
			name: i18n.t('message.audience.menuHeading')
		})
	);
	expect(screen.queryByText('group-chat-system-40')).toBeNull();
	fireEvent.click(
		screen.getByRole('button', {
			name: i18n.t('message.audience.selectAllBottom')
		})
	);
	await userEvent.setup().click(
		screen.getByRole('button', {
			name: i18n.t('enquiry.write.input.button.title')
		})
	);
	await waitFor(() => expect(send).toHaveBeenCalledOnce());
	await waitForSendToSettle();
	expect(send.mock.calls[0][0].matrixRoomId).toBe(
		'!storybook-group:example.org'
	);
});

it('keeps Everyone through a reload with only a technical owner before the human roster arrives (#1805)', async () => {
	localStorage.setItem(
		'oriso.audienceSelection.9001',
		JSON.stringify(['__all__'])
	);
	const view = render(<Composer members={[]} />);
	view.rerender(<Composer members={[system, homer]} />);
	// A two-person room has no audience restriction to choose.
	expect(
		screen.queryByRole('button', { name: i18n.t('message.audience.all') })
	).toBeNull();
	view.rerender(<Composer members={[system, homer, marge]} />);
	const everyone = await screen.findByRole('button', {
		name: i18n.t('message.audience.all')
	});
	await waitFor(() =>
		expect(localStorage.getItem('oriso.audienceSelection.9001')).toBe(
			'["__all__"]'
		)
	);
	fireEvent.click(everyone);
	expect(screen.queryByText('group-chat-system-40')).toBeNull();
	expect(screen.getByRole('button', { name: 'Homer' })).toBeTruthy();
	expect(screen.getByRole('button', { name: 'Marge' })).toBeTruthy();
});

it('reports an unsupported narrowed send as a message failure, retains the draft and never falls back to the main room', async () => {
	const send = vi.spyOn(chatTransportService, 'sendTextMessage');
	render(<Composer members={[system, homer, marge]} />);
	fireEvent.click(
		await screen.findByRole('button', {
			name: i18n.t('message.audience.all')
		})
	);
	fireEvent.click(screen.getByRole('button', { name: 'Homer' }));
	fireEvent.click(
		screen.getByRole('button', {
			name: i18n.t('message.audience.closeMenu')
		})
	);
	const editor = screen.getByRole('textbox');
	const user = userEvent.setup();
	await user.click(editor);
	await user.type(editor, 'Synthetic private draft');
	await user.click(
		screen.getByRole('button', {
			name: i18n.t('enquiry.write.input.button.title')
		})
	);
	const alert = await screen.findByRole('alert');
	expect(alert.textContent).toContain(i18n.t('statusOverlay.error.headline'));
	expect(alert.textContent).not.toContain(
		i18n.t('attachments.error.other.headline')
	);
	expect(editor.textContent).toBe('Synthetic private draft');
	expect(send).not.toHaveBeenCalled();
});

describe('a reviewed voice note (#1805)', () => {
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
	beforeEach(() => {
		attachmentSend.mockReset().mockResolvedValue(undefined);
		vi.stubGlobal('MediaRecorder', Recorder);
		Object.assign(URL, {
			createObjectURL: () => 'blob:synthetic-voice',
			revokeObjectURL: () => {}
		});
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: {
				getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] })
			}
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	async function recordAndSend() {
		fireEvent.click(
			screen.getByRole('button', {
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
	}

	it('is kept, not sent, when a narrowed audience cannot travel with an attachment', async () => {
		render(
			<Composer
				members={[system, homer, marge]}
				supervisionRoomId="!synthetic-side:example.org"
			/>
		);
		await chooseHomer();
		await recordAndSend();
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain(
			i18n.t('message.audience.attachmentBlocked.headline')
		);
		expect(attachmentSend).not.toHaveBeenCalled();
		expect(
			screen.getByRole('button', {
				name: i18n.t('voice.recording.discard')
			})
		).toBeTruthy();
	});

	it('still goes to the group room when everyone is the audience', async () => {
		render(
			<Composer
				members={[system, homer, marge]}
				supervisionRoomId="!synthetic-side:example.org"
			/>
		);
		await screen.findByRole('button', {
			name: i18n.t('message.audience.all')
		});
		await recordAndSend();
		await waitFor(() => expect(attachmentSend).toHaveBeenCalledOnce());
		await waitForSendToSettle();
		expect(attachmentSend.mock.calls[0][0]).toBe(
			'!storybook-group:example.org'
		);
	});
});

describe('stale stored recipients in a group session (#1805)', () => {
	const asker = {
		...userData,
		userName: 'homer',
		displayName: 'Homer',
		grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
	};
	const storeStaleRecipient = () =>
		localStorage.setItem(
			'oriso.audienceSelection.9001',
			JSON.stringify(['@lisa:predev.oriso.org'])
		);

	it('do not block an asker, who has no recipient picker', async () => {
		const send = vi
			.spyOn(chatTransportService, 'sendTextMessage')
			.mockResolvedValue({ event_id: '$synthetic' });
		storeStaleRecipient();
		render(<Composer members={[system, homer, marge]} user={asker} />);
		await sendPrivateDraft();
		await waitFor(() => expect(send).toHaveBeenCalledOnce());
		await waitForSendToSettle();
		expect(send.mock.calls[0][0].matrixRoomId).toBe(
			'!storybook-group:example.org'
		);
		expect(send.mock.calls[0][0].message).not.toContain('VISIBLE_TO');
		expect(screen.queryByRole('alert')).toBeNull();
	});

	// Product owner, 11 Dec 2026: the picker exists only in the event chat
	// itself. The supervision composer next to it has none, so a stale
	// restriction is dropped and the message goes to the whole side room.
	it.each([
		['one counterpart', [system, homer]],
		['several counterparts', [system, homer, marge]]
	] as const)(
		'are dropped in the supervision composer, which has no picker (%s)',
		async (_label, members) => {
			const send = vi
				.spyOn(chatTransportService, 'sendTextMessage')
				.mockResolvedValue({ event_id: '$synthetic' });
			storeStaleRecipient();
			render(
				<Composer
					members={[...members]}
					isSupervisor
					supervisionRoomId="!synthetic-side:example.org"
				/>
			);
			await sendPrivateDraft();
			await waitFor(() => expect(send).toHaveBeenCalledOnce());
			await waitForSendToSettle();
			expect(
				document.querySelector('.textarea__audienceSelector')
			).toBeNull();
			expect(screen.queryByRole('alert')).toBeNull();
			expect(send.mock.calls[0][0].matrixRoomId).toBe(
				'!synthetic-side:example.org'
			);
			expect(send.mock.calls[0][0].message).not.toContain('VISIBLE_TO');
			expect(send.mock.calls[0][0].message).not.toContain('@lisa');
		}
	);
});

describe('internal colleagues chat ("Nachricht an die Kolleg:innen")', () => {
	const internal = buildMockInternalGroupSession();

	it('shows the picker in the event chat but not in the colleagues chat', async () => {
		const view = render(<Composer members={[system, homer, marge]} />);
		await waitFor(() =>
			expect(
				document.querySelector('.textarea__audienceSelector')
			).not.toBeNull()
		);
		view.unmount();
		render(<Composer chat={internal} members={[system, homer, marge]} />);
		await screen.findByRole('textbox');
		// Let the roster settle (options rebuild at 700 ms and 1800 ms): a
		// picker would appear by then, so checking earlier proves nothing.
		await new Promise((resolve) => setTimeout(resolve, 2500));
		expect(
			document.querySelector('.textarea__audienceSelector')
		).toBeNull();
		expect(
			screen.queryByRole('button', {
				name: i18n.t('message.audience.all')
			})
		).toBeNull();
	}, 15000);

	it('ignores a stale stored restriction and sends to the whole room', async () => {
		const send = vi
			.spyOn(chatTransportService, 'sendTextMessage')
			.mockResolvedValue({ event_id: '$synthetic' });
		localStorage.setItem(
			`oriso.audienceSelection.${internal.item.id}`,
			JSON.stringify([homer.userId])
		);
		render(<Composer chat={internal} members={[system, homer, marge]} />);
		await sendPrivateDraft();
		await waitFor(() => expect(send).toHaveBeenCalledOnce());
		await waitForSendToSettle();
		expect(screen.queryByRole('alert')).toBeNull();
		expect(send.mock.calls[0][0].matrixRoomId).toBe(
			'!storybook-internal:example.org'
		);
		expect(send.mock.calls[0][0].message).not.toContain('VISIBLE_TO');
	});
});
