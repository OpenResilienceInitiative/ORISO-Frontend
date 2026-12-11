// @vitest-environment oriso-jsdom
import { RejectedGuestPasswordError } from '../../../api/apiRedeemInviteLink';
import * as React from 'react';
import {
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
import { allPasswordCriteriaPass } from '../../registration/accountData/passwordRules';
import { LiveChatEntryRoom } from './LiveChatEntryRoom';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('react-router-dom', () => ({
	useNavigate: () => vi.fn()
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
vi.mock('../../../api/apiPutSessionData', () => ({
	apiPutSessionData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn(() =>
		Promise.resolve({ status: 'NEW', numAvailableConsultants: 1 })
	)
}));
vi.mock('../../../api/apiGetConsultantAvailability', () => ({
	apiGetConsultantAvailability: vi.fn(() =>
		Promise.resolve({ numAvailableConsultants: 1 })
	)
}));

/* #2988 (Frank, 11 Dec 2026, Q1–Q3 = A): a live-chat guest has one
   identity — the User-ID and a password. The door rolls both, shows both
   with a copy button, and sends the password with the redeem, so the guest
   can sign in again after the 15-minute sign-out. */
let redeem: ReturnType<
	typeof vi.fn<(userId: string, password: string) => Promise<number>>
>;
const door = () => (
	<LiveChatEntryRoom
		invite={{
			topicId: 3,
			redeem: (userId: string, password: string) =>
				redeem(userId, password)
		}}
	/>
);
const atTheDoor = () => screen.findAllByRole('radio');
const passwordField = () =>
	screen.getByLabelText('Passwort', {
		selector: 'input'
	}) as HTMLInputElement;
const usernameField = () =>
	screen.getByLabelText('Benutzername', {
		selector: 'input'
	}) as HTMLInputElement;
const toTheWaitingRoom = () =>
	fireEvent.click(screen.getByTestId('registration-footer-primary'));
const writeText = vi.fn<(value: string) => Promise<void>>();

beforeEach(() => {
	vi.clearAllMocks();
	sessionStorage.clear();
	localStorage.clear();
	redeem = vi.fn((_userId: string, _password: string) => Promise.resolve(7));
	writeText.mockResolvedValue(undefined);
	Object.assign(navigator, { clipboard: { writeText } });
});
afterEach(cleanup);

describe('the door rolls a password with the User-ID (#2988)', () => {
	it('shows the chosen User-ID and a rolled password that meets the registration rule', async () => {
		render(door());
		const radios = await atTheDoor();

		expect(usernameField().value).toBe(radios[0].textContent);
		fireEvent.click(radios[2]);
		expect(usernameField().value).toBe(radios[2].textContent);
		expect(allPasswordCriteriaPass(passwordField().value)).toBe(true);
		expect(
			screen.getByText(
				'Notieren Sie Benutzername und Passwort. Damit kommen Sie in diesen Chat zurück, falls die Verbindung abbricht.'
			)
		).toBeTruthy();
	});

	it('sends the password on screen with the redeem', async () => {
		render(door());
		const chosen = (await atTheDoor())[1];
		fireEvent.click(chosen);
		const shown = passwordField().value;

		toTheWaitingRoom();

		await waitFor(() =>
			expect(redeem).toHaveBeenCalledWith(chosen.textContent, shown)
		);
	});

	it('sends the password the guest typed instead, when it meets the rule', async () => {
		render(door());
		await atTheDoor();
		fireEvent.change(passwordField(), {
			target: { value: 'MeinEigenesPasswort-42' }
		});

		toTheWaitingRoom();

		await waitFor(() =>
			expect(redeem).toHaveBeenCalledWith(
				expect.any(String),
				'MeinEigenesPasswort-42'
			)
		);
	});

	it('rolls a new password with „Neu würfeln"', async () => {
		render(door());
		await atTheDoor();
		const before = passwordField().value;

		fireEvent.click(screen.getByTestId('registration-footer-secondary'));

		const after = passwordField().value;
		expect(after).not.toBe(before);
		expect(allPasswordCriteriaPass(after)).toBe(true);
	});

	/* #2988 review: a typed password may already be written down; the dice
	   must not swap it for a hidden new one. */
	it('keeps a password the guest typed when they roll new names', async () => {
		render(door());
		await atTheDoor();
		fireEvent.change(passwordField(), {
			target: { value: 'MeinEigenesPasswort-42' }
		});

		fireEvent.click(screen.getByTestId('registration-footer-secondary'));

		expect(passwordField().value).toBe('MeinEigenesPasswort-42');
	});

	it('keeps „Zum Warteraum" closed for a weak typed password and names the rule', async () => {
		render(door());
		await atTheDoor();
		fireEvent.change(passwordField(), { target: { value: 'kurz' } });

		toTheWaitingRoom();

		expect(
			await screen.findByText(
				'Das Passwort erfüllt noch nicht alle Regeln.'
			)
		).toBeTruthy();
		expect(passwordField().getAttribute('aria-invalid')).toBe('true');
		/* The registration's own rule chips say which rules are open. */
		expect(
			screen.getByRole('list', {
				name: 'registration.account.password.criteriaLabel'
			})
		).toBeTruthy();
		expect(redeem).not.toHaveBeenCalled();

		fireEvent.change(passwordField(), {
			target: { value: 'MeinEigenesPasswort-42' }
		});
		toTheWaitingRoom();
		await waitFor(() => expect(redeem).toHaveBeenCalledTimes(1));
	});

	it('keeps the door open with the rule message when the server refuses the password (400)', async () => {
		redeem.mockRejectedValueOnce(new RejectedGuestPasswordError());
		render(door());
		await atTheDoor();

		toTheWaitingRoom();

		expect(
			await screen.findByText(
				'Das Passwort erfüllt noch nicht alle Regeln.'
			)
		).toBeTruthy();
		expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
		expect(apiPutSessionData).not.toHaveBeenCalled();
	});

	it('never writes the password to storage, the URL or the page HTML', async () => {
		const setItem = vi.spyOn(Storage.prototype, 'setItem');
		try {
			render(door());
			await atTheDoor();
			const password = passwordField().value;

			toTheWaitingRoom();
			await waitFor(() =>
				expect(apiPutSessionData).toHaveBeenCalledWith(
					7,
					expect.anything()
				)
			);
			await waitFor(() =>
				expect(screen.queryAllByRole('radio')).toHaveLength(0)
			);

			for (const call of setItem.mock.calls) {
				expect(call.join(' ')).not.toContain(password);
			}
			for (const storage of [localStorage, sessionStorage]) {
				for (let i = 0; i < storage.length; i++) {
					const key = storage.key(i) ?? '';
					expect(key).not.toContain(password);
					expect(storage.getItem(key) ?? '').not.toContain(password);
				}
			}
			expect(window.location.href).not.toContain(password);
			expect(document.documentElement.outerHTML).not.toContain(password);
		} finally {
			setItem.mockRestore();
		}
	});

	it('copies the User-ID and the password with their own buttons', async () => {
		render(door());
		await atTheDoor();
		const username = usernameField().value;
		const password = passwordField().value;

		fireEvent.click(
			screen.getByRole('button', { name: 'Benutzername kopieren' })
		);
		await waitFor(() => expect(writeText).toHaveBeenCalledWith(username));

		fireEvent.click(
			screen.getByRole('button', { name: 'Passwort kopieren' })
		);
		await waitFor(() =>
			expect(writeText).toHaveBeenLastCalledWith(password)
		);
		expect(writeText).toHaveBeenCalledTimes(2);
		expect(await screen.findByText('Passwort kopiert.')).toBeTruthy();
	});
});

describe('the waiting room keeps the credentials at hand (#2988)', () => {
	it('shows a guest redeemed on arrival their User-ID and password, with copy buttons', async () => {
		render(
			<LiveChatEntryRoom
				sessionId={7}
				credentials={{
					username: 'katze_sam_4821',
					password: 'Gerollt-Passwort-42'
				}}
			/>
		);

		/* They never saw a door: the credentials are open from the start. */
		expect(usernameField().value).toBe('katze_sam_4821');
		expect(passwordField().value).toBe('Gerollt-Passwort-42');
		expect(passwordField().readOnly).toBe(true);

		fireEvent.click(
			screen.getByRole('button', { name: 'Passwort kopieren' })
		);
		await waitFor(() =>
			expect(writeText).toHaveBeenCalledWith('Gerollt-Passwort-42')
		);
	});

	it('offers the door guest their credentials again in the waiting room', async () => {
		render(door());
		const chosen = (await atTheDoor())[0].textContent;
		const password = passwordField().value;
		toTheWaitingRoom();
		await waitFor(() =>
			expect(screen.queryAllByRole('radio')).toHaveLength(0)
		);

		fireEvent.click(
			screen.getByRole('button', { name: 'Zugangsdaten anzeigen' })
		);

		expect(usernameField().value).toBe(chosen);
		expect(passwordField().value).toBe(password);
	});

	it('shows no credentials for a session whose password this page does not know', async () => {
		render(<LiveChatEntryRoom sessionId={7} />);
		await waitFor(() =>
			expect(screen.queryByLabelText('Passwort')).toBeNull()
		);
		expect(
			screen.queryByRole('button', { name: 'Zugangsdaten anzeigen' })
		).toBeNull();
	});
});
