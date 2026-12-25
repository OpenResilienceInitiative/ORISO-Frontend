// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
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
const watcher = vi.hoisted(() => ({ start: vi.fn(), running: true }));
vi.mock('../../hooks/useWatcher', () => ({
	useWatcher: () => [watcher.start, vi.fn(), watcher.running]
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
const { ActiveSessionContext } = await import('../../globalState');
const { AcceptAssign } = await import('./AcceptAssign');
const { onRunningLiveChatLeft } = await import('./liveChatLeave');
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
 * One live chat per counsellor (product owner, 3 Dec 2026, after the Staging
 * demo): accepting the next guest ends the running chat, after a dialog that
 * says so. Nothing happens before the counsellor confirms.
 */
describe('accepting a live chat while another one runs', () => {
	const liveChatEnquiry = {
		item: { id: 91, conversationType: 'LIVE_CHAT' },
		isEnquiry: true
	};

	it('asks first, accepts the next guest, then ends the running chat', async () => {
		runningLiveChat.fetch.mockResolvedValue({
			sessionId: 40,
			name: 'Fuchs'
		});
		finishAnonymous.mockResolvedValue(undefined);
		vi.mocked(apiAcceptAnonymousEnquiry).mockResolvedValue(
			undefined as any
		);
		renderAccept(liveChatEnquiry);

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		const dialog = await screen.findByRole('alertdialog', {
			name: 'liveChat.oneAtATime.title'
		});
		expect(dialog.textContent).toContain('liveChat.oneAtATime.description');
		expect(runningLiveChat.fetch).toHaveBeenCalledWith(undefined, 91);
		expect(finishAnonymous).not.toHaveBeenCalled();
		expect(apiAcceptAnonymousEnquiry).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText('liveChat.oneAtATime.confirm'));
		await waitFor(() => expect(finishAnonymous).toHaveBeenCalledWith(40));
		expect(apiAcceptAnonymousEnquiry).toHaveBeenCalledWith(91);
		// Code review, Dec 2026: the old chat ends only once the new one is
		// really the counsellor's.
		expect(
			vi.mocked(apiAcceptAnonymousEnquiry).mock.invocationCallOrder[0]
		).toBeLessThan(finishAnonymous.mock.invocationCallOrder[0]);
	});

	it('keeps the running chat when a colleague took the next guest meanwhile', async () => {
		runningLiveChat.fetch.mockResolvedValue({
			sessionId: 40,
			name: 'Fuchs'
		});
		vi.mocked(apiAcceptAnonymousEnquiry).mockRejectedValue(
			new Error('CONFLICT')
		);
		renderAccept(liveChatEnquiry);

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		await screen.findByRole('alertdialog');
		fireEvent.click(screen.getByText('liveChat.oneAtATime.confirm'));

		await waitFor(() =>
			expect(apiAcceptAnonymousEnquiry).toHaveBeenCalledWith(91)
		);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(finishAnonymous).not.toHaveBeenCalled();
	});

	it('changes nothing when the counsellor keeps the running chat', async () => {
		runningLiveChat.fetch.mockResolvedValue({
			sessionId: 40,
			name: 'Fuchs'
		});
		renderAccept(liveChatEnquiry);

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		await screen.findByRole('alertdialog');
		fireEvent.click(screen.getByText('liveChat.oneAtATime.cancel'));

		await waitFor(() =>
			expect(screen.queryByRole('alertdialog')).toBeNull()
		);
		expect(finishAnonymous).not.toHaveBeenCalled();
		expect(apiAcceptAnonymousEnquiry).not.toHaveBeenCalled();
	});

	it('accepts at once when no live chat runs', async () => {
		runningLiveChat.fetch.mockResolvedValue(null);
		vi.mocked(apiAcceptAnonymousEnquiry).mockReturnValue(
			new Promise(() => {})
		);
		renderAccept(liveChatEnquiry);

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		await waitFor(() =>
			expect(apiAcceptAnonymousEnquiry).toHaveBeenCalledWith(91)
		);
		expect(screen.queryByRole('alertdialog')).toBeNull();
	});

	it('treats an already finished running chat as ended', async () => {
		runningLiveChat.fetch.mockResolvedValue({
			sessionId: 40,
			name: 'Fuchs'
		});
		finishAnonymous.mockRejectedValue(new Error('CONFLICT'));
		vi.mocked(apiAcceptAnonymousEnquiry).mockResolvedValue(
			undefined as any
		);
		const left = vi.fn();
		const stop = onRunningLiveChatLeft(left);
		renderAccept(liveChatEnquiry);

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		await screen.findByRole('alertdialog');
		fireEvent.click(screen.getByText('liveChat.oneAtATime.confirm'));
		await waitFor(() => expect(finishAnonymous).toHaveBeenCalledWith(40));
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(left).not.toHaveBeenCalled();
		stop();
	});

	it('brings up the leave dialog for the old chat when it could not be ended', async () => {
		runningLiveChat.fetch.mockResolvedValue({
			sessionId: 40,
			name: 'Fuchs'
		});
		finishAnonymous.mockRejectedValue(new Error('CATCH_ALL'));
		vi.mocked(apiAcceptAnonymousEnquiry).mockResolvedValue(
			undefined as any
		);
		const left = vi.fn();
		const stop = onRunningLiveChatLeft(left);
		renderAccept(liveChatEnquiry);

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		await screen.findByRole('alertdialog');
		fireEvent.click(screen.getByText('liveChat.oneAtATime.confirm'));

		// The new guest is accepted; the old chat still runs, and the
		// counsellor is asked again what happens to it.
		await waitFor(() =>
			expect(left).toHaveBeenCalledWith({ sessionId: 40, name: 'Fuchs' })
		);
		expect(apiAcceptAnonymousEnquiry).toHaveBeenCalledWith(91);
		stop();
	});

	it('does not look for a running live chat when accepting a registered enquiry', async () => {
		vi.mocked(apiEnquiryAcceptance).mockReturnValue(new Promise(() => {}));
		renderAccept();

		fireEvent.click(screen.getByText('enquiry.acceptButton.known'));
		await waitFor(() => expect(apiEnquiryAcceptance).toHaveBeenCalled());
		expect(runningLiveChat.fetch).not.toHaveBeenCalled();
	});
});
