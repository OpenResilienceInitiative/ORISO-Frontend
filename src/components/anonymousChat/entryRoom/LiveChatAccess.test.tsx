// @vitest-environment oriso-jsdom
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
import { apiPutSessionData } from '../../../api/apiPutSessionData';
import { apiPatchUserData } from '../../../api/apiPatchUserData';
import { apiGetAnonymousEnquiryDetails } from '../../../api/apiGetAnonymousEnquiryDetails';
import { purgeAppWebStorage } from '../../../services/clientStorageHygiene';
import {
	rememberConfirmedEntryName,
	readConfirmedEntryName
} from './entryRoomIdentity';
import { LiveChatEntryRoom } from './LiveChatEntryRoom';
import { LocaleContext } from '../../../globalState';
import { TenantContext } from '../../../globalState/provider/TenantProvider';
import { accountPolicyTenant } from '../../../test/fixtures/askerAccountPolicyFixtures';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('react-router-dom', () => ({
	useNavigate: () => vi.fn()
}));
/* The frame needs the stage, a router and the legal links; none of that is
   what this test is about. */
vi.mock('./EntryRoomShell', () => ({
	EntryRoomShell: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	)
}));
vi.mock('../../legalLinks/LegalLinks', () => ({
	__esModule: true,
	default: () => <span />
}));
/* The later stages pull in the lottie player, and jsdom has no canvas. */
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../../api/apiPutSessionData', () => ({
	apiPutSessionData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn(() => Promise.resolve({}))
}));
vi.mock('../../../api/apiGetConsultantAvailability', () => ({
	apiGetConsultantAvailability: vi.fn(() =>
		Promise.resolve({ numAvailableConsultants: 1 })
	)
}));

/* #2988: the names are offered only before the link is redeemed — the
   chosen User-ID becomes the login there. A room for a session that already
   exists never offers names (see the #2988 block below). */
let redeem: ReturnType<typeof vi.fn<(userId: string) => Promise<number>>>;
const door = (tenantId?: number) => (
	<LiveChatEntryRoom
		invite={{
			topicId: 3,
			tenantId,
			redeem: (userId: string) => redeem(userId)
		}}
	/>
);
const atTheDoor = () => screen.findAllByRole('radio');

const names = () =>
	screen.getAllByRole('radio').map((radio) => radio.textContent);
const checked = () =>
	screen
		.getAllByRole('radio')
		.filter((radio) => radio.getAttribute('aria-checked') === 'true');

beforeEach(() => {
	vi.clearAllMocks();
	sessionStorage.clear();
	localStorage.clear();
	redeem = vi.fn((_userId: string) => Promise.resolve(7));
});
afterEach(cleanup);

describe('the live chat door offers a choice of names (#1341)', () => {
	it('shows four names with the first one already taken', async () => {
		render(door());

		const radios = await atTheDoor();
		expect(radios).toHaveLength(4);
		expect(new Set(names()).size).toBe(4);
		expect(checked()).toHaveLength(1);
		expect(radios[0].getAttribute('aria-checked')).toBe('true');
	});

	it('persists the chosen session alias without changing the login or account display name', async () => {
		render(door());

		const third = (await atTheDoor())[2];
		const chosen = third.textContent;
		fireEvent.click(third);
		expect(third.getAttribute('aria-checked')).toBe('true');
		expect(checked()).toHaveLength(1);

		fireEvent.click(screen.getByTestId('registration-footer-primary'));

		await waitFor(() =>
			expect(apiPutSessionData).toHaveBeenCalledWith(7, {
				displayName: chosen
			})
		);
		/* The alias is the login the link was redeemed under (#2988). */
		expect(redeem).toHaveBeenCalledWith(chosen);
		// The redeemed account keeps the guest's language (no LocaleContext here → 'de').
		expect(apiPatchUserData).toHaveBeenCalledWith({
			preferredLanguage: 'de'
		});
	});

	/* The account keeps the language on screen, as the ISO code the server
	   accepts: 'de@informal' failed the PATCH and kept the guest at the door. */
	it.each([
		['en', 'en'],
		['de@informal', 'de']
	])("stores the reader's language %s as %s", async (locale, stored) => {
		render(
			<LocaleContext.Provider
				value={{ locale } as React.ContextType<typeof LocaleContext>}
			>
				{door()}
			</LocaleContext.Provider>
		);
		await atTheDoor();
		fireEvent.click(screen.getByTestId('registration-footer-primary'));

		await waitFor(() =>
			expect(apiPatchUserData).toHaveBeenCalledWith(
				expect.objectContaining({ preferredLanguage: stored })
			)
		);
	});

	/* Frank, 2026-09-10: „wichtig ist, dass wir die User IDs nutzen". The door
	   shows the handle the guest meets everywhere else — animal_name_1234,
	   umlauts spelled out — and stores exactly that, so nothing is minted
	   behind their back. */
	it('offers User-IDs, not display names, and stores the one that was picked', async () => {
		render(door());
		const shown = (await atTheDoor()).map(
			(radio) => radio.textContent ?? ''
		);
		expect(shown).toHaveLength(4);
		shown.forEach((text) => {
			expect(text).toMatch(/^[a-z0-9]+_[a-z0-9]+_\d{4}$/);
			expect(text).not.toMatch(/[äöüÄÖÜß ]/);
		});

		fireEvent.click(screen.getAllByRole('radio')[1]);
		const chosen = screen.getAllByRole('radio')[1].textContent;
		fireEvent.click(screen.getByRole('button', { name: /Zum Warteraum/i }));

		await waitFor(() =>
			expect(apiPutSessionData).toHaveBeenCalledWith(7, {
				displayName: chosen
			})
		);
	});

	it('replaces the whole set on „Neu würfeln", first one taken again', async () => {
		render(door());
		await atTheDoor();

		fireEvent.click(screen.getAllByRole('radio')[3]);
		const before = names();

		fireEvent.click(screen.getByTestId('registration-footer-secondary'));

		const after = names();
		expect(after).toHaveLength(4);
		expect(after).not.toEqual(before);
		expect(new Set(after).size).toBe(4);
		expect(checked()).toHaveLength(1);
		expect(
			screen.getAllByRole('radio')[0].getAttribute('aria-checked')
		).toBe('true');
	});
});

describe('the live chat waiting-room availability (#1400)', () => {
	/* `fetchData` allows 30 s per request against a 4 s interval. If polls were
	   allowed to overlap, answers could land out of order and two zeros that were
	   never consecutive would close the room (#1270). So a tick that finds the
	   previous request still open is skipped. */
	it('does not start another poll while the previous one is unanswered', async () => {
		vi.useFakeTimers();
		type Details = Awaited<
			ReturnType<typeof apiGetAnonymousEnquiryDetails>
		>;
		const responses: Array<(details: Details) => void> = [];
		vi.mocked(apiGetAnonymousEnquiryDetails).mockImplementation(
			() => new Promise((resolve) => responses.push(resolve))
		);
		try {
			/* #2988: a session that exists is in the waiting room at once. */
			await act(async () => {
				render(<LiveChatEntryRoom sessionId={7} />);
			});
			expect(responses).toHaveLength(1);

			await act(async () => {
				vi.advanceTimersByTime(12000);
			});
			/* Three intervals went by with the first request still open. */
			expect(responses).toHaveLength(1);

			await act(async () => {
				responses[0]({ numAvailableConsultants: 0, status: 'NEW' });
			});
			/* One zero is not closed; the next tick polls again. */
			expect(
				screen.queryByText('Der Live-Chat ist gerade geschlossen.')
			).toBeNull();
			await act(async () => {
				vi.advanceTimersByTime(4000);
			});
			expect(responses).toHaveLength(2);
		} finally {
			cleanup();
			vi.useRealTimers();
		}
	});

	it('does not close the room on zeros that were not consecutive, however the answers arrive', async () => {
		vi.useFakeTimers();
		type Details = Awaited<
			ReturnType<typeof apiGetAnonymousEnquiryDetails>
		>;
		const responses: Array<(details: Details) => void> = [];
		vi.mocked(apiGetAnonymousEnquiryDetails).mockImplementation(
			() => new Promise((resolve) => responses.push(resolve))
		);
		try {
			/* #2988: a session that exists is in the waiting room at once. */
			await act(async () => {
				render(<LiveChatEntryRoom sessionId={7} />);
			});
			await act(async () => {
				vi.advanceTimersByTime(8000);
			});
			/* The worst case: the oldest and the newest request say nobody, the
			   one in between says somebody. Whatever requests exist, answer them
			   in that order. */
			const last = responses.length - 1;
			await act(async () => {
				responses[0]({ numAvailableConsultants: 0, status: 'NEW' });
			});
			if (last > 0) {
				await act(async () => {
					responses[last]({
						numAvailableConsultants: 0,
						status: 'NEW'
					});
				});
			}
			for (let i = 1; i < last; i += 1) {
				await act(async () => {
					responses[i]({
						numAvailableConsultants: 1,
						status: 'NEW'
					});
				});
			}
			expect(
				screen.queryByText('Der Live-Chat ist gerade geschlossen.')
			).toBeNull();
		} finally {
			cleanup();
			vi.useRealTimers();
		}
	});

	it('stays open when a zero sample is followed by an available consultant', async () => {
		vi.useFakeTimers();
		vi.mocked(apiGetAnonymousEnquiryDetails)
			.mockResolvedValueOnce({
				numAvailableConsultants: 0,
				peopleAhead: 0,
				status: 'NEW'
			})
			.mockResolvedValue({
				numAvailableConsultants: 1,
				peopleAhead: 0,
				status: 'NEW'
			});

		try {
			render(<LiveChatEntryRoom sessionId={7} />);

			await act(async () => {
				await Promise.resolve();
				await Promise.resolve();
				await Promise.resolve();
			});
			expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledTimes(1);
			expect(
				screen.queryByText('Der Live-Chat ist gerade geschlossen.')
			).toBeNull();

			await act(async () => {
				vi.advanceTimersByTime(4000);
				await Promise.resolve();
			});

			expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledTimes(2);
			expect(
				screen.queryByText('Der Live-Chat ist gerade geschlossen.')
			).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('shows the closed screen after two consecutive zero samples', async () => {
		vi.useFakeTimers();
		vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
			numAvailableConsultants: 0,
			peopleAhead: 0,
			status: 'NEW'
		});

		try {
			render(<LiveChatEntryRoom sessionId={7} />);

			await act(async () => {
				await Promise.resolve();
				await Promise.resolve();
				await Promise.resolve();
			});
			expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledTimes(1);
			expect(
				screen.queryByText('Der Live-Chat ist gerade geschlossen.')
			).toBeNull();

			await act(async () => {
				vi.advanceTimersByTime(4000);
				await Promise.resolve();
			});

			expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledTimes(2);
			expect(
				screen.queryByText('Der Live-Chat ist gerade geschlossen.')
			).not.toBeNull();
			vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
				numAvailableConsultants: 1,
				status: 'NEW'
			});
			await act(async () => {
				vi.advanceTimersByTime(4000);
			});
			expect(
				screen.queryByText('Der Live-Chat ist gerade geschlossen.')
			).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('resuming a confirmed live-chat identity (#1404)', () => {
	it.each([false, true])(
		'returns to waiting without rewriting the name (new tab: %s)',
		async (newTab) => {
			vi.mocked(apiGetAnonymousEnquiryDetails).mockResolvedValue({
				status: 'NEW',
				numAvailableConsultants: 1,
				peopleAhead: 0
			});
			redeem.mockResolvedValue(17);
			const first = render(door());
			fireEvent.click((await atTheDoor())[1]);
			const chosen = screen.getAllByRole('radio')[1].textContent;
			fireEvent.click(
				screen.getByRole('button', { name: /Zum Warteraum/i })
			);
			await waitFor(() =>
				expect(screen.queryAllByRole('radio')).toHaveLength(0)
			);
			first.unmount();
			if (newTab) sessionStorage.clear();
			vi.clearAllMocks();
			render(<LiveChatEntryRoom sessionId={17} />);
			await waitFor(() =>
				expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledWith(
					17,
					expect.any(AbortSignal),
					// How long the guest has not used the page (Staging demo, Dec 2026).
					expect.any(Number)
				)
			);
			expect(screen.queryAllByRole('radio')).toHaveLength(0);
			expect(apiPutSessionData).not.toHaveBeenCalled();
			expect(apiPatchUserData).not.toHaveBeenCalled();
			expect(sessionStorage.getItem('anonymous-pseudonym-name-17')).toBe(
				chosen
			);
		}
	);

	/* #2988: before, session 18 was offered four fresh User-IDs here. A
	   session that exists keeps its login as its one name, so no names. */
	it('does not reuse another session name', () => {
		sessionStorage.setItem(
			'anonymous-pseudonym-name-17',
			'katze_mika_1234'
		);
		render(<LiveChatEntryRoom sessionId={18} />);
		expect(screen.queryAllByRole('radio')).toHaveLength(0);
		expect(readConfirmedEntryName(18)).toBeNull();
	});
});

describe('confirmed identity boundaries', () => {
	it('clears the confirmed identity on logout', () => {
		rememberConfirmedEntryName(17, 'katze_mika_1234');
		purgeAppWebStorage();
		expect(readConfirmedEntryName(17)).toBeNull();
	});
	it('does not transfer confirmation when the session changes', () => {
		rememberConfirmedEntryName(17, 'katze_mika_1234');
		const view = render(<LiveChatEntryRoom sessionId={17} />);
		view.rerender(<LiveChatEntryRoom sessionId={18} />);
		/* #2988: no names for an existing session; it was 4 before. */
		expect(screen.queryAllByRole('radio')).toHaveLength(0);
		expect(readConfirmedEntryName(18)).toBeNull();
	});
	it('makes an existing tab confirmation available on reopening', () => {
		sessionStorage.setItem(
			'anonymous-pseudonym-name-17',
			'katze_mika_1234'
		);
		const view = render(<LiveChatEntryRoom sessionId={17} />);
		view.unmount();
		sessionStorage.clear();
		expect(readConfirmedEntryName(17)).toBe('katze_mika_1234');
	});
});

const policyRoom = (editable: boolean) => (
	<TenantContext.Provider
		value={{
			tenant: accountPolicyTenant({
				featureDisplayNameEditable: editable,
				featureDisplayNameEditableLiveChatEnabled: true
			}),
			setTenant: vi.fn(),
			updateTenantSettings: vi.fn()
		}}
	>
		{door(1)}
	</TenantContext.Provider>
);

describe('the canonical display-name typing permission', () => {
	it('retains four generated choices and a read-only name when typing is forbidden', async () => {
		render(policyRoom(false));
		expect(await atTheDoor()).toHaveLength(4);
		expect(
			screen.getByRole<HTMLInputElement>('textbox', {
				name: 'profile.data.displayName'
			}).readOnly
		).toBe(true);
	});
	it('saves a typed alias to this session only and preserves the chosen avatar', async () => {
		const view = render(policyRoom(true));
		await atTheDoor();
		const pictures = view.container.querySelectorAll('img');
		const before = Array.from(pictures).map((image) => image.src);
		fireEvent.change(
			screen.getByRole('textbox', { name: 'profile.data.displayName' }),
			{
				target: { value: 'My private alias' }
			}
		);
		expect(
			Array.from(view.container.querySelectorAll('img')).map(
				(image) => image.src
			)
		).toEqual(before);
		fireEvent.click(screen.getByTestId('registration-footer-primary'));
		await waitFor(() =>
			expect(apiPutSessionData).toHaveBeenCalledWith(7, {
				displayName: 'My private alias'
			})
		);
		expect(apiPatchUserData).toHaveBeenCalledWith({
			preferredLanguage: 'de'
		});
	});
	it('does not submit a previously typed alias after typing is forbidden', async () => {
		const view = render(policyRoom(true));
		const generated = (await atTheDoor())[0].textContent;
		fireEvent.change(
			screen.getByRole('textbox', { name: 'profile.data.displayName' }),
			{
				target: { value: 'Custom alias' }
			}
		);
		view.rerender(policyRoom(false));
		fireEvent.click(screen.getByTestId('registration-footer-primary'));
		await waitFor(() =>
			expect(apiPutSessionData).toHaveBeenCalledWith(7, {
				displayName: generated
			})
		);
	});
});

it('does not patch another account after the name save outlives its entry room', async () => {
	let finishSave = () => {};
	vi.mocked(apiPutSessionData).mockReturnValueOnce(
		new Promise<void>((resolve) => {
			finishSave = resolve;
		})
	);
	const view = render(policyRoom(false));
	await atTheDoor();
	fireEvent.click(screen.getByTestId('registration-footer-primary'));
	await waitFor(() => expect(apiPutSessionData).toHaveBeenCalled());
	view.unmount();
	await act(async () => {
		finishSave();
	});
	expect(apiPatchUserData).not.toHaveBeenCalled();
});

/* #2988 (Frank, 11 Dec 2026): a live-chat guest has one identity — the login
   User-ID. A room opened for a session that already exists (redeemed on
   arrival, or walked back into after a reload, #1404) must not offer other
   User-IDs: saving one as the alias split the guest in two, and the server
   now refuses an alias that differs from the login. */
describe('an existing session keeps its login as its one name (#2988)', () => {
	const existingRoom = (editable: boolean) => (
		<TenantContext.Provider
			value={{
				tenant: accountPolicyTenant({
					featureDisplayNameEditable: editable,
					featureDisplayNameEditableLiveChatEnabled: true
				}),
				setTenant: vi.fn(),
				updateTenantSettings: vi.fn()
			}}
		>
			<LiveChatEntryRoom sessionId={7} />
		</TenantContext.Provider>
	);

	it.each([false, true])(
		'resumes an existing session without a confirmed name in the waiting room and never PUTs a different User-ID (typing allowed: %s)',
		async (editable) => {
			render(existingRoom(editable));

			await waitFor(() =>
				expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalledWith(
					7,
					expect.any(AbortSignal),
					expect.any(Number)
				)
			);
			expect(screen.queryAllByRole('radio')).toHaveLength(0);
			expect(
				screen.queryByRole('textbox', {
					name: 'profile.data.displayName'
				})
			).toBeNull();
			expect(apiPutSessionData).not.toHaveBeenCalled();
			/* The language the guest reads is still kept on the account. */
			await waitFor(() =>
				expect(apiPatchUserData).toHaveBeenCalledWith({
					preferredLanguage: 'de'
				})
			);
			/* The chat behind the room must not ask for a name either. */
			expect(sessionStorage.getItem('anonymous-pseudonym-7')).toBe('1');
		}
	);

	it('reaches the waiting room even when the language cannot be stored', async () => {
		vi.mocked(apiPatchUserData).mockRejectedValueOnce(new Error('offline'));
		render(<LiveChatEntryRoom sessionId={7} />);

		await waitFor(() =>
			expect(apiGetAnonymousEnquiryDetails).toHaveBeenCalled()
		);
		expect(screen.queryAllByRole('radio')).toHaveLength(0);
		expect(apiPutSessionData).not.toHaveBeenCalled();
	});

	it('keeps the redeemed login when the name save failed and the guest rolls again', async () => {
		vi.mocked(apiPutSessionData).mockRejectedValueOnce(
			new Error('offline')
		);
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			render(door());
			const chosen = (await atTheDoor())[0].textContent;
			fireEvent.click(screen.getByTestId('registration-footer-primary'));
			await waitFor(() =>
				expect(apiPutSessionData).toHaveBeenCalledTimes(1)
			);
			expect(redeem).toHaveBeenCalledWith(chosen);

			/* The account exists now under `chosen`: the door shows only that
			   card, and "Neu würfeln" is off — another roll would be a second
			   name. */
			await waitFor(() =>
				expect(
					(
						screen.getByTestId(
							'registration-footer-secondary'
						) as HTMLButtonElement
					).disabled
				).toBe(true)
			);
			expect(screen.queryAllByRole('radio')).toHaveLength(1);
			fireEvent.click(screen.getByTestId('registration-footer-primary'));

			await waitFor(() =>
				expect(apiPutSessionData).toHaveBeenCalledTimes(2)
			);
			expect(redeem).toHaveBeenCalledTimes(1);
			expect(vi.mocked(apiPutSessionData).mock.calls[1]).toEqual([
				7,
				{ displayName: chosen }
			]);
		} finally {
			spy.mockRestore();
		}
	});
});
