// @vitest-environment oriso-jsdom
/**
 * #2976: a picture forwarded into a chat with the AI image check on goes to
 * the AI like an uploaded one, so the same consent is asked first — for the
 * chats it goes to, never for the chat it comes from.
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
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { MessageForwarding } from './MessageForwarding';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { forgetMediaAiConsents } from '../aiImageConsent/mediaAiConsentStore';
import { canonicalAgencySettings } from '../../test/fixtures/conversationPolicyFixtures';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';

const forwardMessages = vi.hoisted(() => vi.fn());
vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({ matrixClientService: { forwardMessages } })
}));
const consentApi = vi.hoisted(() => ({
	apiGetMediaAiConsent: vi.fn(),
	apiGiveMediaAiConsent: vi.fn(),
	apiRevokeMediaAiConsent: vi.fn()
}));
vi.mock('../../api/apiMediaAiConsent', () => consentApi);
const apiGetAgenciesByIds = vi.hoisted(() => vi.fn());
vi.mock('../../api/apiGetAgenciesByIds', () => ({ apiGetAgenciesByIds }));
const deployment = vi.hoisted(() => ({ aiUrl: '' }));
vi.mock('../../resources/scripts/runtimeConfig', async (original) => ({
	...(await original<
		typeof import('../../resources/scripts/runtimeConfig')
	>()),
	getMediaScannerAiUrl: () => deployment.aiUrl
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options?.names ? `${key}:${options.names}` : key
	})
}));

/** Team Nord (agency 1) has the check on, Team Süd (agency 2) off. */
const chats = async () =>
	[
		['!nord:x', 'Team Nord', 1],
		['!sued:x', 'Team Süd', 2]
	].map(([matrixRoomId, topic, agencyId]) => ({
		chat: {
			topic,
			matrixRoomId,
			assignedAgencies: [{ id: agencyId }],
			conversationType: 'INTERNAL_GROUP',
			subscribed: true,
			active: true
		}
	})) as unknown as ListItemInterface[];

const agency = (id: number, on: boolean) => ({
	id,
	settings: canonicalAgencySettings({
		featureMediaAiScanEnabled: false,
		featureMediaAiScanGroupChatsEnabled: on
	})
});

const consent = (roomId: string, consented: boolean) => ({
	roomId,
	consented,
	consentedAt: null,
	revokedAt: null
});

const forwardTo = async (names: string[], holdsPicture = true) => {
	const ids = ['$1'];
	render(
		<MessageForwarding
			selection={{
				active: true,
				selectedIds: ids,
				selected: new Set(ids),
				start: vi.fn(),
				toggle: vi.fn(),
				clear: vi.fn()
			}}
			sourceRoomId="!source:x"
			loadConversations={chats}
			mayHoldPicture={() => holdsPicture}
		/>
	);
	fireEvent.click(
		screen.getByRole('button', { name: /message.forwarded.action/ })
	);
	for (const name of names) {
		fireEvent.click(await screen.findByRole('checkbox', { name }));
	}
	await act(async () => {
		fireEvent.click(screen.getByTestId('forward-target-submit'));
	});
};

const confirmButton = () =>
	screen.queryByRole('button', { name: 'aiImageConsent.dialog.confirm' });

describe('forwarding a picture into a chat with the AI image check (#2976)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		forgetMediaAiConsents();
		appSnackbarStack.clear();
		deployment.aiUrl = 'https://hs.test/_media_ai';
		forwardMessages.mockResolvedValue({
			messages: 1,
			skipped: [],
			failedRoomIds: [],
			delivered: []
		});
		apiGetAgenciesByIds.mockResolvedValue([
			agency(1, true),
			agency(2, false)
		]);
		consentApi.apiGetMediaAiConsent.mockImplementation(
			async (roomId: string) => consent(roomId, false)
		);
		consentApi.apiGiveMediaAiConsent.mockImplementation(
			async (roomId: string) => consent(roomId, true)
		);
	});
	afterEach(cleanup);

	it('asks for the chat with the check on, then forwards', async () => {
		await forwardTo(['Team Nord', 'Team Süd']);

		expect(forwardMessages).not.toHaveBeenCalled();
		expect(
			screen.getByText('aiImageConsent.dialog.forwardDetails:Team Nord')
		).toBeTruthy();
		await act(async () => fireEvent.click(confirmButton()!));

		expect(consentApi.apiGiveMediaAiConsent.mock.calls).toEqual([
			['!nord:x']
		]);
		expect(forwardMessages).toHaveBeenCalledTimes(1);
		expect(forwardMessages.mock.calls[0][2]).toEqual([
			'!nord:x',
			'!sued:x'
		]);
	});

	it('forwards nothing when the person cancels', async () => {
		await forwardTo(['Team Nord']);
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'app.cancel' }));
		});

		expect(confirmButton()).toBeNull();
		expect(forwardMessages).not.toHaveBeenCalled();
	});

	it.each([
		[
			'the target dialog',
			() =>
				screen.getByRole('button', {
					name: 'message.forwarded.dialogCancel'
				})
		],
		[
			'the selection',
			() => document.querySelector('.messageForwardBar button')!
		]
	])(
		'forwards nothing once the person closed %s while the consent is read',
		async (_, closeButton) => {
			let answer: (value: unknown) => void = () => {};
			consentApi.apiGetMediaAiConsent.mockReturnValue(
				new Promise((resolve) => {
					answer = resolve;
				})
			);
			await forwardTo(['Team Nord']);
			await waitFor(() =>
				expect(consentApi.apiGetMediaAiConsent).toHaveBeenCalled()
			);
			await act(async () => {
				fireEvent.click(closeButton());
			});
			await act(async () => answer(consent('!nord:x', true)));

			expect(forwardMessages).not.toHaveBeenCalled();
			expect(confirmButton()).toBeNull();
		}
	);

	it('takes back every chat when the person cancels while storing, also if one failed', async () => {
		apiGetAgenciesByIds.mockResolvedValue([
			agency(1, true),
			agency(2, true)
		]);
		consentApi.apiRevokeMediaAiConsent.mockImplementation(
			async (roomId: string) => consent(roomId, false)
		);
		let fail: (error: Error) => void = () => {};
		consentApi.apiGiveMediaAiConsent.mockImplementation((roomId: string) =>
			roomId === '!nord:x'
				? Promise.resolve(consent(roomId, true))
				: new Promise((_, reject) => {
						fail = reject;
					})
		);
		await forwardTo(['Team Nord', 'Team Süd']);
		await act(async () => fireEvent.click(confirmButton()!));
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'app.cancel' }));
		});
		await act(async () => fail(new Error('500')));

		expect(
			consentApi.apiRevokeMediaAiConsent.mock.calls.flat().sort()
		).toEqual(['!nord:x', '!sued:x']);
		expect(forwardMessages).not.toHaveBeenCalled();
	});

	it('forwards nothing when the consent cannot be stored', async () => {
		consentApi.apiGiveMediaAiConsent.mockRejectedValue(new Error('500'));
		await forwardTo(['Team Nord']);
		await act(async () => fireEvent.click(confirmButton()!));

		expect(forwardMessages).not.toHaveBeenCalled();
		expect(appSnackbarStack.getSnapshot()).toHaveLength(1);
	});

	it('asks when the switch of the chat cannot be read', async () => {
		apiGetAgenciesByIds.mockRejectedValue(new Error('offline'));
		await forwardTo(['Team Süd']);

		expect(confirmButton()).not.toBeNull();
		expect(forwardMessages).not.toHaveBeenCalled();
	});

	it.each([
		['the consent is stored already', 'Team Nord', true, true],
		['the check is off in that chat', 'Team Süd', true, false],
		['no picture is among the messages', 'Team Nord', false, false]
	])('asks nothing when %s', async (_, name, holdsPicture, consented) => {
		consentApi.apiGetMediaAiConsent.mockImplementation(
			async (roomId: string) => consent(roomId, consented)
		);
		await forwardTo([name], holdsPicture);

		expect(confirmButton()).toBeNull();
		expect(forwardMessages).toHaveBeenCalledTimes(1);
	});

	it('asks nothing where the check is on only by the old default', async () => {
		apiGetAgenciesByIds.mockResolvedValue([
			{ id: 1, settings: canonicalAgencySettings() }
		]);
		await forwardTo(['Team Nord']);

		expect(confirmButton()).toBeNull();
		expect(consentApi.apiGetMediaAiConsent).not.toHaveBeenCalled();
		expect(forwardMessages).toHaveBeenCalledTimes(1);
	});

	it('looks nothing up where the check does not exist', async () => {
		deployment.aiUrl = '';
		await forwardTo(['Team Nord']);

		expect(apiGetAgenciesByIds).not.toHaveBeenCalled();
		expect(forwardMessages).toHaveBeenCalledTimes(1);
	});
});
