// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	renderHook,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

/**
 * #1799: accepting a first request must never end silently. Any failure that
 * is not a known conflict or AVV refusal shows an error instead of leaving the
 * enquiry in place with no feedback.
 */
vi.mock('react-i18next', () => {
	const t = (key: string) => key;
	return { useTranslation: () => ({ t, i18n: { language: 'de' } }) };
});
vi.mock('react-router-dom', () => ({
	useParams: () => ({}),
	useNavigate: () => vi.fn()
}));
vi.mock('../../globalState', async () => {
	const { createContext } = await import('react');
	return {
		ActiveSessionContext: createContext(null),
		buildExtendedSession: vi.fn(),
		// Rejection authority is out of scope here: no counsellor authority.
		UserDataContext: createContext({ userData: {} }),
		SessionTypeContext: createContext({ path: '' }),
		hasUserAuthority: () => false,
		AUTHORITIES: { CONSULTANT_DEFAULT: 'AUTHORIZATION_CONSULTANT_DEFAULT' }
	};
});
vi.mock('./session.styles', () => ({}));
vi.mock('../../resources/img/illustrations/x.svg', () => ({
	ReactComponent: () => null
}));
vi.mock('../../api', () => ({
	apiEnquiryAcceptance: vi.fn(),
	apiRejectEnquiry: vi.fn(),
	FETCH_ERRORS: {
		ABORT: 'ABORT',
		CATCH_ALL: 'CATCH_ALL',
		CONFLICT: 'CONFLICT',
		EMPTY: 'EMPTY',
		FORBIDDEN: 'FORBIDDEN'
	}
}));
vi.mock('../../api/apiAcceptAnonymousEnquiry', () => ({
	apiAcceptAnonymousEnquiry: vi.fn()
}));
const runningLiveChat = vi.hoisted(() => ({
	fetch: vi.fn(() => Promise.resolve(null))
}));
vi.mock('./runningLiveChat', () => ({
	fetchRunningLiveChat: runningLiveChat.fetch
}));
const finishAnonymous = vi.hoisted(() => vi.fn());
vi.mock('../../api/apiFinishAnonymousConversation', () => ({
	apiFinishAnonymousConversation: finishAnonymous
}));
vi.mock('../m3Dialog/M3Dialog', () => ({
	M3Dialog: ({ title, description, actions, children }: any) => (
		<div role="alertdialog" aria-label={title}>
			<p>{description}</p>
			{children}
			{actions.map((action: any) => (
				<button
					key={action.label}
					onClick={action.onClick}
					disabled={action.disabled}
				>
					{action.label}
				</button>
			))}
		</div>
	)
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomBySessionId: vi.fn(() => new Promise(() => {}))
}));
vi.mock('../../api/counsellingDpaFailure', () => ({
	getCounsellingDpaFailure: () => null
}));
vi.mock('./getModality', () => ({
	getModality: (session: { item?: { conversationType?: string } }) =>
		session.item?.conversationType ?? 'REGISTERED',
	Modality: { LIVE_CHAT: 'LIVE_CHAT' }
}));
vi.mock('./sessionHelpers', () => ({ SESSION_LIST_TAB: {} }));
vi.mock('../../hooks/useSearchParams', () => ({
	useSearchParam: () => undefined
}));
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ encryptRoom: vi.fn(() => Promise.resolve()) })
}));
vi.mock('../../hooks/useE2EEViewElements', () => ({
	useE2EEViewElements: () => ({
		visible: false,
		setState: vi.fn(),
		overlay: null
	})
}));
vi.mock('../../hooks/useTimeoutOverlay', () => ({
	useTimeoutOverlay: () => ({ visible: false, overlay: null })
}));
const watcher = vi.hoisted(() => ({
	start: vi.fn(),
	running: true,
	poll: (): unknown => undefined
}));
vi.mock('../../hooks/useWatcher', () => ({
	useWatcher: (poll: () => unknown) => {
		watcher.poll = poll;
		return [watcher.start, vi.fn(), watcher.running];
	}
}));
vi.mock('../../utils/matrixRoomUtils', () => ({
	resolveSessionRoomRouteId: vi.fn()
}));
vi.mock('../button/Button', () => ({
	Button: ({ item, buttonHandle }: any) => (
		<button onClick={buttonHandle}>{item.label}</button>
	),
	BUTTON_TYPES: { PRIMARY: 'PRIMARY', SECONDARY: 'SECONDARY' }
}));
vi.mock('../overlay/Overlay', () => ({
	Overlay: ({ item }: any) => (
		<div role="dialog">
			<span data-testid="overlay-headline">{item.headline}</span>
			<span data-testid="overlay-copy">{item.copy}</span>
		</div>
	),
	OVERLAY_FUNCTIONS: { CLOSE: 'CLOSE' }
}));

const { apiEnquiryAcceptance } = await import('../../api');
const { apiAcceptAnonymousEnquiry } = await import(
	'../../api/apiAcceptAnonymousEnquiry'
);
const { apiGetSessionRoomBySessionId } = await import(
	'../../api/apiGetSessionRooms'
);
const { ActiveSessionContext, buildExtendedSession } = await import(
	'../../globalState'
);
const { AcceptAssign } = await import('./AcceptAssign');
const { useSessionSupervisorsRevision } = await import(
	'./sessionSupervisorsRefresh'
);

const renderAccept = (
	activeSession: object = { item: { id: 76 }, isEnquiry: true }
) =>
	render(
		<ActiveSessionContext.Provider
			value={
				{
					activeSession,
					reloadActiveSession: vi.fn()
				} as any
			}
		>
			<AcceptAssign btnLabel="enquiry.acceptButton.known" />
		</ActiveSessionContext.Provider>
	);

afterEach(() => {
	cleanup();
	vi.mocked(apiEnquiryAcceptance).mockReset();
	vi.mocked(apiAcceptAnonymousEnquiry).mockReset();
	runningLiveChat.fetch.mockReset();
	runningLiveChat.fetch.mockResolvedValue(null);
	finishAnonymous.mockReset();
	watcher.start.mockReset();
	watcher.running = true;
});

describe('AcceptAssign', () => {
	it('shows an error when accepting fails for an unexpected reason', async () => {
		vi.mocked(apiEnquiryAcceptance).mockRejectedValue(
			new Error('CATCH_ALL')
		);
		vi.spyOn(console, 'error').mockImplementation(() => {});

		renderAccept();
		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));

		await waitFor(() =>
			expect(screen.getByTestId('overlay-headline').textContent).toBe(
				'error.statusCodes.500.headline'
			)
		);
		expect(screen.getByTestId('overlay-copy').textContent).toBe(
			'error.statusCodes.500.description'
		);
		expect(apiEnquiryAcceptance).toHaveBeenCalledWith(76);
	});

	it('keeps the taken-by-colleague notice for a conflict', async () => {
		vi.mocked(apiEnquiryAcceptance).mockRejectedValue(
			new Error('CONFLICT')
		);

		renderAccept();
		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));

		await waitFor(() =>
			expect(screen.getByTestId('overlay-headline').textContent).toBe(
				'session.anonymous.takenByOtherConsultant.overlay.headline'
			)
		);
	});

	it.each([
		[
			'LIVE_CHAT_QUEUE_NOT_FIRST',
			'session.anonymous.queueNotFirst.headline'
		],
		[null, 'session.anonymous.takenByOtherConsultant.overlay.headline']
	])(
		'explains an anonymous accept conflict with reason %s',
		async (reason, headline) => {
			vi.mocked(apiAcceptAnonymousEnquiry).mockRejectedValue(
				new Response(null, {
					status: 409,
					headers: reason ? { 'X-Reason': reason } : undefined
				})
			);
			renderAccept({
				item: { id: 76, conversationType: 'LIVE_CHAT' },
				isEnquiry: true
			});
			fireEvent.click(screen.getByText('enquiry.acceptButton.known'));

			// The running live chat is looked up first (one at a time).
			await waitFor(() =>
				expect(apiAcceptAnonymousEnquiry).toHaveBeenCalledWith(76)
			);
			await waitFor(() =>
				expect(screen.getByTestId('overlay-headline').textContent).toBe(
					headline
				)
			);
		}
	);

	it('asks the open conversation to look up its supervisors again once the accept returns (#2386)', async () => {
		const { result } = renderHook(() => useSessionSupervisorsRevision(76));
		const before = result.current;
		vi.mocked(apiEnquiryAcceptance).mockResolvedValue(undefined as any);
		renderAccept();

		fireEvent.click(
			screen.getByRole('button', { name: 'enquiry.acceptButton.known' })
		);

		// The server attaches the standing supervisor inside the accept
		// request; the room routing that follows may still be loading.
		await waitFor(() => expect(result.current).not.toBe(before));
	});

	it('does not announce a supervisor change when accepting fails', async () => {
		const { result } = renderHook(() => useSessionSupervisorsRevision(76));
		const before = result.current;
		vi.mocked(apiEnquiryAcceptance).mockRejectedValue(new Error('boom'));
		renderAccept();

		fireEvent.click(
			screen.getByRole('button', { name: 'enquiry.acceptButton.known' })
		);

		await screen.findByRole('dialog');
		expect(result.current).toBe(before);
	});

	it('watches an open enquiry for a colleague taking it over', () => {
		watcher.running = false;
		renderAccept();
		expect(watcher.start).toHaveBeenCalled();
	});

	it('neither polls nor leaves an empty footer once the case is rejected', () => {
		watcher.running = false;
		const { container } = renderAccept({
			item: { id: 76, status: 5 },
			isEnquiry: false
		});
		expect(watcher.start).not.toHaveBeenCalled();
		expect(container.querySelector('.session__acceptance')).toBeNull();
	});
});

/*
 * #3039 (Frank, 24 Dec 2026): counsellors hold several live chats at once
 * again. Accepting the next guest neither asks about nor ends a running one.
 */
describe('accepting a live chat while another one runs', () => {
	it('accepts at once and leaves the running chats alone', async () => {
		vi.mocked(apiAcceptAnonymousEnquiry).mockResolvedValue(
			undefined as any
		);
		runningLiveChat.fetch.mockResolvedValue({
			sessionId: 40,
			name: 'Fuchs'
		});
		renderAccept({
			item: { id: 91, conversationType: 'LIVE_CHAT' },
			isEnquiry: true
		});

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		await waitFor(() =>
			expect(apiAcceptAnonymousEnquiry).toHaveBeenCalledWith(91)
		);
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(screen.queryByRole('alertdialog')).toBeNull();
		expect(finishAnonymous).not.toHaveBeenCalled();
	});
});

/*
 * #3138: a waiting live chat the counsellor cannot accept stays visible with
 * the reason in the place of "Accept".
 */
describe('a live chat this counsellor cannot accept', () => {
	const waiting = {
		item: { id: 91, conversationType: 'LIVE_CHAT' },
		isEnquiry: true
	};
	const poll = async (acceptBlockedReason?: string) => {
		vi.mocked(buildExtendedSession).mockReturnValue({
			isEnquiry: true
		} as any);
		vi.mocked(apiGetSessionRoomBySessionId).mockResolvedValueOnce({
			sessions: [{ session: { id: 91 }, acceptBlockedReason }]
		} as any);
		await act(async () => {
			await watcher.poll();
		});
	};

	it.each([
		['CENTRE_LEGAL_TEXTS_MISSING', 'enquiry.acceptBlocked.legalTexts'],
		['CENTRE_INACTIVE', 'enquiry.acceptBlocked.inactive'],
		['DPA_NEW_COUNSELLING_NOT_ALLOWED', 'enquiry.acceptBlocked.agreement'],
		['A_REASON_OF_A_NEWER_SERVER', 'enquiry.acceptBlocked.other']
	])('shows why instead of "Accept": %s', (acceptBlockedReason, text) => {
		renderAccept({ ...waiting, acceptBlockedReason });

		expect(screen.getByRole('status').textContent).toBe(
			`enquiry.acceptBlocked.title ${text}`
		);
		expect(screen.queryByText('enquiry.acceptButton.known')).toBeNull();
	});

	it('offers "Accept" as soon as the block is lifted', async () => {
		renderAccept({ ...waiting, acceptBlockedReason: 'CENTRE_INACTIVE' });
		await poll(undefined);

		expect(screen.queryByRole('status')).toBeNull();
		expect(screen.getByText('enquiry.acceptButton.known')).toBeTruthy();
	});

	it('takes "Accept" away when a block starts meanwhile', async () => {
		renderAccept(waiting);
		await poll('CENTRE_INACTIVE');

		expect(screen.getByRole('status')).toBeTruthy();
		expect(screen.queryByText('enquiry.acceptButton.known')).toBeNull();
	});
});
