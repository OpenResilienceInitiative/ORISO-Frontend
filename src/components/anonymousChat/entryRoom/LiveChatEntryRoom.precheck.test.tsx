// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { apiGetConsultantAvailability } from '../../../api/apiGetConsultantAvailability';
import { apiGetAnonymousEnquiryDetails } from '../../../api/apiGetAnonymousEnquiryDetails';
import { apiPutSessionData } from '../../../api/apiPutSessionData';
import { LiveChatEntryRoom } from './LiveChatEntryRoom';
import { apiGetPublicTenantById } from '../../../api/apiGetTenantTheming';
import { TenantContext } from '../../../globalState/provider/TenantProvider';
import { accountPolicyTenant } from '../../../test/fixtures/askerAccountPolicyFixtures';

vi.mock('../../../api/apiGetTenantTheming', () => ({
	apiGetPublicTenantById: vi.fn()
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
const navigation = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', () => ({
	useNavigate: () => navigation
}));
vi.mock('./EntryRoomShell', () => ({
	EntryRoomShell: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	)
}));
vi.mock('../../legalLinks/LegalLinks', () => ({
	__esModule: true,
	default: () => <span />
}));
vi.mock('lottie-react', () => ({ default: () => null }));
/* jsdom has no canvas. */
vi.mock('../../orbitalTrails/OrbitalTrails', () => ({
	OrbitalTrails: ({
		label,
		variant
	}: {
		label: string;
		variant?: string;
	}) => (
		<div data-testid="orbital-trails" data-variant={variant}>
			{label}
		</div>
	)
}));
const account = vi.hoisted(() => ({ conversionPageUseful: true }));
vi.mock('../../liveChatConversion/lastingLiveChatAccount', () => ({
	useLiveChatAccount: () => account
}));
vi.mock('../../../api/apiGetConsultantAvailability', () => ({
	apiGetConsultantAvailability: vi.fn()
}));
vi.mock('../../../api/apiPutSessionData', () => ({
	apiPutSessionData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn(() => Promise.resolve({}))
}));

const live = (n: number) => ({ available: n > 0, numAvailableConsultants: n });
const flush = (ms = 0) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
const nameCards = () => screen.queryAllByRole('radio');
const closedHeadline = () =>
	screen.queryByText('Der Live-Chat ist gerade geschlossen.');

let redeem: ReturnType<typeof vi.fn<(userId: string) => Promise<number>>>;
const renderInvite = () =>
	render(
		<LiveChatEntryRoom
			invite={{ topicId: 3, consultingTypeId: 1, redeem }}
			topicSlug="U25"
		/>
	);

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	sessionStorage.clear();
	redeem = vi.fn((_userId: string) => Promise.resolve(42));
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('LiveChatEntryRoom — who is live, before anything is created', () => {
	it('opens normal registration when nobody is live before redeeming', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		renderInvite();
		await flush(1000);
		fireEvent.click(
			screen.getByRole('button', {
				name: /Anfrage an eine Beratungsstelle schreiben/
			})
		);
		expect(navigation).toHaveBeenCalledWith('/registration');
		expect(redeem).not.toHaveBeenCalled();
	});
	it('keeps an already redeemed guest when choosing written counselling', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
			status: 'NEW',
			numAvailableConsultants: 0,
			peopleAhead: 1
		} as never);
		sessionStorage.setItem('anonymous-pseudonym-name-42', 'guest');
		render(<LiveChatEntryRoom sessionId={42} topicSlug="U25" />);
		await flush(4000);
		await flush(4000);
		fireEvent.click(
			screen.getByRole('button', {
				name: /Anfrage an eine Beratungsstelle schreiben/
			})
		);
		expect(navigation).toHaveBeenCalledWith('/live-chat/convert', {
			state: { topicId: undefined }
		});
	});

	it('offers a redeemed guest no written counselling where keeping the account is off (FE#2798)', async () => {
		account.conversionPageUseful = false;
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
			status: 'NEW',
			numAvailableConsultants: 0,
			peopleAhead: 1
		} as never);
		sessionStorage.setItem('anonymous-pseudonym-name-42', 'guest');
		render(<LiveChatEntryRoom sessionId={42} topicSlug="U25" />);
		await flush(4000);
		await flush(4000);
		expect(
			screen.queryByRole('button', {
				name: /Anfrage an eine Beratungsstelle schreiben/
			})
		).toBeNull();
		expect(screen.getByRole('button', { name: /Ich warte/ })).toBeTruthy();
		account.conversionPageUseful = true;
	});

	it('keeps the name read-only when only the landing tenant allows typing', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		vi.mocked(apiGetPublicTenantById).mockResolvedValue({
			...accountPolicyTenant(),
			id: 7
		});
		render(
			<TenantContext.Provider
				value={{
					tenant: accountPolicyTenant({
						featureDisplayNameEditableLiveChatEnabled: true
					}),
					setTenant: vi.fn(),
					updateTenantSettings: vi.fn()
				}}
			>
				<LiveChatEntryRoom
					invite={{ tenantId: 7, topicId: 3, redeem }}
				/>
			</TenantContext.Provider>
		);
		await flush();
		expect(apiGetPublicTenantById).toHaveBeenCalledWith(7);
		expect(
			screen.getByRole<HTMLInputElement>('textbox', {
				name: 'profile.data.displayName'
			}).readOnly
		).toBe(true);
		expect(redeem).not.toHaveBeenCalled();
	});

	it('uses the link tenant for the name rule when the landing tenant differs', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		vi.mocked(apiGetPublicTenantById).mockResolvedValue({
			...accountPolicyTenant({
				featureDisplayNameEditableLiveChatEnabled: true
			}),
			id: 7
		});
		render(
			<TenantContext.Provider
				value={{
					tenant: accountPolicyTenant({
						featureDisplayNameEditableLiveChatEnabled: false
					}),
					setTenant: vi.fn(),
					updateTenantSettings: vi.fn()
				}}
			>
				<LiveChatEntryRoom
					invite={{ tenantId: 7, topicId: 3, redeem }}
				/>
			</TenantContext.Provider>
		);
		await flush();
		expect(apiGetPublicTenantById).toHaveBeenCalledWith(7);
		/* By name: the door also shows the login (#2988), read-only. */
		expect(
			screen.getByRole<HTMLInputElement>('textbox', {
				name: 'profile.data.displayName'
			}).readOnly
		).toBe(false);
	});

	it('asks who is live first, with the loader, and creates nothing', async () => {
		vi.mocked(apiGetConsultantAvailability).mockReturnValue(
			new Promise(() => undefined)
		);
		renderInvite();
		await flush();

		expect(screen.getByTestId('orbital-trails').textContent).toMatch(
			/wer gerade live ist/
		);
		/* One orbit, not the grid of four (Frank, 2026-09-21). */
		expect(
			screen.getByTestId('orbital-trails').getAttribute('data-variant')
		).toBe('single');
		expect(apiGetConsultantAvailability).toHaveBeenCalledWith(
			3,
			1,
			expect.any(AbortSignal)
		);
		expect(nameCards()).toHaveLength(0);
		expect(redeem).not.toHaveBeenCalled();
	});

	it('offers the names when someone is live, and redeems only on continue', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		renderInvite();
		await flush();

		expect(nameCards().length).toBeGreaterThan(0);
		expect(redeem).not.toHaveBeenCalled();

		const chosen = nameCards()[0].textContent;
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush();

		expect(redeem).toHaveBeenCalledTimes(1);
		expect(apiPutSessionData).toHaveBeenCalledWith(42, {
			displayName: expect.any(String)
		});
		expect(chosen).toContain(
			vi.mocked(apiPutSessionData).mock.calls[0][1].displayName
		);
		expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledWith(
			42,
			expect.any(AbortSignal),
			// How long the guest has not used the page (Staging demo, Dec 2026).
			expect.any(Number)
		);
	});

	/* ORISO-Frontend#2346: the User-ID on the card is the login, not a label
	   on an `anon_N` account. */
	it('joins under the User-ID on the chosen card', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		renderInvite();
		await flush();

		const chosen = nameCards()[0].textContent ?? '';
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush();

		expect(redeem).toHaveBeenCalledTimes(1);
		const userId = redeem.mock.calls[0][0];
		expect(userId).toMatch(/^[a-z0-9_]{1,25}_[1-9][0-9]{3}$/);
		expect(chosen).toContain(userId);
	});

	it('offers fresh names when the chosen User-ID was taken meanwhile', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		redeem.mockRejectedValueOnce(new Response('', { status: 409 }));
		renderInvite();
		await flush();

		const firstOffer = nameCards().map((card) => card.textContent);
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush();

		const taken = redeem.mock.calls[0][0];
		expect(apiPutSessionData).not.toHaveBeenCalled();
		const secondOffer = nameCards().map((card) => card.textContent);
		expect(secondOffer).not.toEqual(firstOffer);
		expect(secondOffer.join(' ')).not.toContain(taken);

		const retry = screen.getByTestId('registration-footer-primary');
		expect(retry.getAttribute('data-cy-state')).toBe('retry');
		fireEvent.click(retry);
		await flush();

		expect(redeem).toHaveBeenCalledTimes(2);
		expect(redeem.mock.calls[1][0]).not.toBe(taken);
		expect(apiPutSessionData).toHaveBeenCalledWith(42, {
			displayName: expect.any(String)
		});
	});

	/* The last positive sample can be seconds old. Right before an account and
	   a queue entry are created, ask once more. */
	it('asks once more on continue, and does not redeem when nobody is live any more', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		renderInvite();
		await flush();
		expect(nameCards().length).toBeGreaterThan(0);

		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush(1000);

		expect(redeem).not.toHaveBeenCalled();
		expect(closedHeadline()).not.toBeNull();
	});

	/* One zero may be the server's own failed lookup: at the door too, it
	   takes a second zero to turn somebody away. */
	it('does not turn the guest away on a single zero at the door', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		renderInvite();
		await flush();

		vi.mocked(apiGetConsultantAvailability)
			.mockResolvedValueOnce(live(0))
			.mockResolvedValue(live(1));
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush(1000);

		expect(closedHeadline()).toBeNull();
		expect(redeem).toHaveBeenCalledTimes(1);
	});

	it('still redeems on continue when that last look cannot be answered', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		renderInvite();
		await flush();

		vi.mocked(apiGetConsultantAvailability).mockRejectedValue(
			new Error('timeout')
		);
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush();

		expect(redeem).toHaveBeenCalledTimes(1);
	});

	it('shows closed straight away — after a quick second look, not after a name', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		renderInvite();
		await flush();

		/* One zero may be a failed lookup the server reported as nobody. */
		expect(closedHeadline()).toBeNull();
		await flush(1000);

		expect(closedHeadline()).not.toBeNull();
		expect(apiGetConsultantAvailability).toHaveBeenCalledTimes(2);
		expect(nameCards()).toHaveLength(0);
		expect(redeem).not.toHaveBeenCalled();
		expect(screen.getByRole('button', { name: 'Ich warte' })).toBeTruthy();
	});

	it('steps from closed to the names the moment someone comes online', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		renderInvite();
		await flush(1000);
		expect(closedHeadline()).not.toBeNull();

		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		await flush(4000);

		expect(closedHeadline()).toBeNull();
		expect(nameCards().length).toBeGreaterThan(0);
		expect(redeem).not.toHaveBeenCalled();
	});

	it('keeps waiting quietly after "Ich warte", and still steps on', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		renderInvite();
		await flush(1000);

		fireEvent.click(screen.getByRole('button', { name: 'Ich warte' }));
		await flush();
		expect(closedHeadline()).toBeNull();
		expect(screen.getByTestId('orbital-trails')).toBeTruthy();

		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(2));
		await flush(4000);
		expect(nameCards().length).toBeGreaterThan(0);
	});

	/* A rejected request says nothing about who is live — the waiting room's
	   poll has always ignored rejections. Only an answered zero counts. */
	it('keeps looking through failed lookups, never calling them closed', async () => {
		vi.mocked(apiGetConsultantAvailability).mockRejectedValue(
			new Error('offline')
		);
		renderInvite();
		await flush(1000);
		await flush(4000);
		expect(closedHeadline()).toBeNull();
		expect(screen.getByTestId('orbital-trails')).toBeTruthy();

		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		await flush(4000);
		expect(nameCards().length).toBeGreaterThan(0);
	});

	/* The endpoint's contract: a rejection is unknown and must not block the
	   person. An outage that persists therefore opens the door as it did before
	   the pre-check — the waiting room's own poll takes over from there. */
	it('opens the names after repeated failed lookups instead of spinning forever', async () => {
		vi.mocked(apiGetConsultantAvailability).mockRejectedValue(
			new Error('503')
		);
		renderInvite();
		await flush(4000);
		expect(nameCards()).toHaveLength(0);

		await flush(8000);
		expect(nameCards().length).toBeGreaterThan(0);
		expect(closedHeadline()).toBeNull();
		expect(redeem).not.toHaveBeenCalled();
	});

	/* A server that accepts the connection and never answers would otherwise
	   hold each sample for fetchData's 30 s default — about a minute and a
	   half on the loader before the fallback. Each sample is bounded instead. */
	it('bounds each sample, so a silent server still opens the names within half a minute', async () => {
		vi.mocked(apiGetConsultantAvailability).mockImplementation(
			(_topic, _type, signal) =>
				new Promise((_resolve, reject) =>
					signal?.addEventListener('abort', () =>
						reject(new Error('aborted'))
					)
				)
		);
		renderInvite();
		await flush(25_000);

		expect(nameCards().length).toBeGreaterThan(0);
	});

	/* An answer without the number says nothing about who is live. */
	it('treats an answer without a count as unknown, not as zero', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue({} as never);
		renderInvite();
		await flush(1000);
		await flush(4000);

		expect(closedHeadline()).toBeNull();
	});

	/* After "Ich warte" the closed view is dismissed; if the outage fallback
	   then offers names and the door confirms nobody is live, the guest must be
	   told so — not see the button merely re-enable. */
	it('shows closed again when the door confirms it after "Ich warte"', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		renderInvite();
		await flush(1000);
		fireEvent.click(screen.getByRole('button', { name: 'Ich warte' }));

		vi.mocked(apiGetConsultantAvailability).mockRejectedValue(
			new Error('503')
		);
		await flush(4000 * 3);
		expect(nameCards().length).toBeGreaterThan(0);

		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush(1000);

		expect(redeem).not.toHaveBeenCalled();
		expect(closedHeadline()).not.toBeNull();
	});

	/* The outage fallback opened the names; once the door gets a real answer
	   ("nobody"), that fallback is over — "Ich warte" must wait again. */
	it('waits again after "Ich warte" once the door has confirmed closed', async () => {
		vi.mocked(apiGetConsultantAvailability).mockRejectedValue(
			new Error('503')
		);
		renderInvite();
		await flush(4000 * 3);
		expect(nameCards().length).toBeGreaterThan(0);

		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush(1000);
		expect(closedHeadline()).not.toBeNull();

		fireEvent.click(screen.getByRole('button', { name: 'Ich warte' }));
		await flush();

		expect(nameCards()).toHaveLength(0);
		expect(screen.getByTestId('orbital-trails')).toBeTruthy();
	});

	/* Zeros counted before the redeem describe the door, not the session the
	   guest now has: they must not show that session as closed. */
	it('does not show a freshly redeemed session as closed from pre-redeem zeros', async () => {
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(1));
		vi.mocked(apiGetAnonymousEnquiryDetails).mockRejectedValue(
			new Error('details down')
		);
		let finishRedeem: (id: number) => void = () => undefined;
		redeem = vi.fn(
			() =>
				new Promise<number>((resolve) => {
					finishRedeem = resolve;
				})
		);
		renderInvite();
		await flush();

		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush();
		/* While the redeem runs, the door sampler sees nobody twice. */
		vi.mocked(apiGetConsultantAvailability).mockResolvedValue(live(0));
		await flush(4000);
		await flush(1000);

		finishRedeem(42);
		await flush();

		expect(closedHeadline()).toBeNull();
	});

	it('does not let a failure between two zeros stand in for the second look', async () => {
		vi.mocked(apiGetConsultantAvailability)
			.mockResolvedValueOnce(live(0))
			.mockRejectedValueOnce(new Error('timeout'))
			.mockResolvedValue(live(0));
		renderInvite();
		await flush(1000);
		expect(closedHeadline()).toBeNull();

		await flush(4000);
		expect(closedHeadline()).not.toBeNull();
	});

	it('leaves a session the guest already has alone (#1404)', async () => {
		render(<LiveChatEntryRoom sessionId={41} topicSlug="U25" />);
		await flush();

		expect(apiGetConsultantAvailability).not.toHaveBeenCalled();
		/* #2988: the session already has its login, which is the guest's one
		   name — no other User-IDs are offered (before: the name cards). */
		expect(nameCards()).toHaveLength(0);
		expect(apiPutSessionData).not.toHaveBeenCalled();
		expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledWith(
			41,
			expect.any(AbortSignal),
			expect.any(Number)
		);
	});
});
