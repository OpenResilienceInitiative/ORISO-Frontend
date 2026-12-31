// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { apiGetAnonymousEnquiryDetails } from '../../../api/apiGetAnonymousEnquiryDetails';
import { apiPatchUserData } from '../../../api/apiPatchUserData';
import { apiPutSessionConsent } from '../../../api/apiPutSessionConsent';
import { rememberConfirmedEntryName } from './entryRoomIdentity';
import { LiveChatEntryRoom } from './LiveChatEntryRoom';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('./EntryRoomShell', () => ({
	EntryRoomShell: (props: any) => <div>{props.children}</div>
}));
const room = vi.hoisted(() => ({ props: null as any }));
vi.mock('./LiveChatWaitingRoom', () => ({
	LiveChatWaitingRoom: (props: any) => {
		room.props = props;
		return <div data-testid="waiting-room" />;
	}
}));
vi.mock('../../session/LiveChatEndedDialog', () => ({
	LiveChatEndedDialog: () => <div role="alertdialog" />
}));
const finish = vi.hoisted(() => vi.fn());
vi.mock('../../../api/apiFinishAnonymousConversation', () => ({
	apiFinishAnonymousConversation: finish
}));
vi.mock('../../logout/logout', () => ({ logout: vi.fn() }));
vi.mock('../../legalLinks/LegalLinks', () => ({
	__esModule: true,
	default: () => <span />
}));
vi.mock('../../../api/apiGetPublicTopicName', () => ({
	apiGetPublicTopicName: () => Promise.resolve(undefined)
}));
vi.mock('../../../api/apiGetAgencyId', () => ({
	apiGetAgencyById: () => Promise.resolve(null)
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn()
}));
vi.mock('../../../api/apiGetConsentText', () => ({
	apiGetConsentText: vi.fn(() =>
		Promise.resolve({
			status: 'ok',
			consentText: { sentence: 'Bei uns {{legal_links}}.', versionId: 5 }
		})
	)
}));
vi.mock('../../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiPutSessionConsent', () => ({
	apiPutSessionConsent: vi.fn(() => Promise.resolve())
}));

const flush = (ms = 0) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	localStorage.clear();
	sessionStorage.clear();
	room.props = null;
	rememberConfirmedEntryName(197, 'huendchen_briar_8345');
	vi.stubGlobal('location', { href: 'https://oriso.example/entry' });
	vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
		status: 'IN_PROGRESS',
		agencyId: 7,
		mainTopicId: 20,
		numAvailableConsultants: 1,
		peopleAhead: 0
	} as any);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

/**
 * ORISO-Frontend#1737. Starting the chat replaces the whole page, so the
 * closing animation cannot open onto it from here. It keeps its cover on until
 * the page is replaced, instead of opening onto the waiting room again.
 */
describe('LiveChatEntryRoom — starting the chat while the screen closes', () => {
	const start = async () => {
		render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
		await flush();
		let over = false;
		const wait = room.props.onAccept() as Promise<unknown>;
		wait.then(() => {
			over = true;
		});
		await flush(50);
		return () => over;
	};

	it('leaves for the chat and keeps the cover on until the page is replaced', async () => {
		const isOver = await start();

		expect(apiPatchUserData).toHaveBeenCalledTimes(1);
		expect(window.location.href).not.toBe('https://oriso.example/entry');
		expect(isOver(), 'the page is on its way, the cover stays').toBe(false);
	});

	it('lets the chat page open in the device scheme, without the registration waiting room', async () => {
		await start();

		expect(sessionStorage.getItem('oriso.deviceSchemeLoad')).toBe(
			'/sessions/user/view/session/197'
		);
		expect(
			sessionStorage.getItem('onlineBeratung_postRegistrationLoader')
		).toBeNull();
	});

	it('gives the screen back when the start failed, so the person can try again', async () => {
		vi.mocked(apiPatchUserData).mockRejectedValueOnce(new Error('offline'));
		const isOver = await start();

		expect(window.location.href).toBe('https://oriso.example/entry');
		expect(isOver()).toBe(true);
		expect(room.props.busy).toBe(false);
		expect(room.props.startFailed).toBe(true);
	});

	it('tells the closing animation the person stays when the start failed', async () => {
		vi.mocked(apiPatchUserData).mockRejectedValueOnce(new Error('offline'));
		render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
		await flush();

		await expect(room.props.onAccept() as Promise<unknown>).resolves.toBe(
			false
		);
	});
});

/**
 * #2988: a guest whose session already exists skips the door, so the
 * language is saved with the consent as well (retried there), not only by
 * the best-effort write when the room opens.
 */
describe('LiveChatEntryRoom — the guest keeps their language', () => {
	it('stores the reading language together with the consent', async () => {
		render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
		await flush();
		vi.mocked(apiPatchUserData).mockClear();
		void room.props.onAccept();
		await flush(50);

		expect(apiPatchUserData).toHaveBeenCalledWith(
			expect.objectContaining({
				dataPrivacyConfirmation: true,
				preferredLanguage: expect.any(String)
			})
		);
	});
});

describe('LiveChatEntryRoom — the chat ends before the guest started it (#3108)', () => {
	const answer = (status: string) =>
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
			status,
			agencyId: 7,
			mainTopicId: 20,
			numAvailableConsultants: 1,
			peopleAhead: 0
		} as any);

	it('says so on the next poll, without a click, and stops asking', async () => {
		render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
		await flush();
		await flush(4000);
		expect(screen.queryByRole('alertdialog')).toBeNull();

		answer('DONE');
		await flush(4000);
		expect(screen.getByRole('alertdialog')).toBeTruthy();
		// Gone with it: the consent and an open "Chat verlassen?".
		expect(screen.queryByTestId('waiting-room')).toBeNull();

		const calls = vi.mocked(apiGetAnonymousEnquiryDetails).mock.calls
			.length;
		await flush(12000);
		expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledTimes(calls);
	});

	it('says so when the chat was already over on the first poll', async () => {
		answer('DONE');
		render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
		await flush();
		expect(screen.getByRole('alertdialog')).toBeTruthy();
	});

	it.each([
		['the consent', apiPatchUserData],
		['the pinned wording', apiPutSessionConsent]
	])(
		'stays on the ended dialog when the chat ends while %s is being saved',
		async (_what, api) => {
			render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
			await flush();
			let saved: () => void = () => undefined;
			vi.mocked(api).mockReturnValueOnce(
				new Promise<any>((resolve) => {
					saved = () => resolve(undefined);
				})
			);
			const start = room.props.onAccept() as Promise<unknown>;
			await flush();

			answer('DONE');
			await flush(4000);
			expect(screen.getByRole('alertdialog')).toBeTruthy();

			saved();
			await flush();
			await expect(start).resolves.toBe(false);
			expect(window.location.href).toBe('https://oriso.example/entry');
			expect(screen.getByRole('alertdialog')).toBeTruthy();
		}
	);

	it('ignores a failed poll', async () => {
		render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
		await flush();
		vi.mocked(apiGetAnonymousEnquiryDetails).mockRejectedValue(
			new Error('CATCH_ALL')
		);
		await flush(4000);
		expect(screen.queryByRole('alertdialog')).toBeNull();
	});

	it('stays quiet when the guest leaves by themselves', async () => {
		finish.mockReturnValue(new Promise(() => undefined));
		render(<LiveChatEntryRoom sessionId={197} topicSlug="Migration" />);
		await flush();
		await act(async () => {
			void room.props.onLeave();
		});
		answer('DONE');
		await flush(4000);
		expect(screen.queryByRole('alertdialog')).toBeNull();
	});
});
