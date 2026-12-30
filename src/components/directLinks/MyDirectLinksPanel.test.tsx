// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { UserDataContext } from '../../globalState';
import {
	apiDeleteDirectLink,
	apiGetOwnDirectLinks,
	apiRenewDirectInvitation,
	apiUpdateDirectLink,
	DIRECT_LINKS_CHANGED_EVENT,
	notifyDirectLinksChanged
} from '../../api/apiDirectLinks';
import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { apiGetTenantAgenciesTopics } from '../../api/apiGetTenantAgenciesTopics';
import { apiGetUpcomingAppointments } from '../../api/apiSessionAppointments';
import { DirectLink } from '../conversationCreate/directLink/directLink';
import { onAppointmentsChanged } from '../sessionsList/timeline/conversationAppointments';
import {
	CREATE_CHAT_PATH,
	MyDirectLinksPage,
	MyDirectLinksPanel
} from './MyDirectLinksPanel';

const navigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
	...(await importOriginal<typeof import('react-router-dom')>()),
	useNavigate: () => navigate,
	useLocation: () => ({ pathname: '/direct-links' })
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { name?: string }) =>
			options?.name ? `${key}:${options.name}` : key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('qrcode', () => ({
	default: { toDataURL: () => Promise.resolve('data:image/png;base64,') }
}));
vi.mock('../../api/apiDirectLinks', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiDirectLinks')>()),
	apiGetOwnDirectLinks: vi.fn(),
	apiUpdateDirectLink: vi.fn(),
	apiDeleteDirectLink: vi.fn(),
	apiRenewDirectInvitation: vi.fn()
}));
/* The dial and calendar have their own tests: here they only show a value. */
vi.mock('../form/OrisoDatePicker', () => ({
	OrisoDatePicker: ({ label }: { label: string }) => (
		<input aria-label={label} readOnly />
	)
}));
vi.mock('../form/OrisoTimePicker', () => ({
	OrisoTimePicker: ({ label }: { label: string }) => (
		<input aria-label={label} readOnly />
	)
}));
vi.mock('../../api/apiSessionAppointments', () => ({
	apiGetUpcomingAppointments: vi.fn()
}));
vi.mock('../../api/apiGetTenantAgenciesTopics', () => ({
	apiGetTenantAgenciesTopics: vi.fn()
}));

const flyer: DirectLink = {
	id: '7',
	name: 'Flyer Schule',
	topic: 'Schulden',
	topicId: 3,
	agencyId: 11,
	medium: 'VIDEO',
	temporary: true,
	active: true,
	url: 'https://app.example/invite/abc'
};

const renderPage = () =>
	render(
		<UserDataContext.Provider
			value={{ userData: { agencies: [] }, setUserData: vi.fn() } as any}
		>
			<MyDirectLinksPage />
			<M3SnackbarHost />
		</UserDataContext.Provider>
	);

beforeEach(() => {
	vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([flyer]);
	vi.mocked(apiGetUpcomingAppointments).mockResolvedValue([]);
	vi.mocked(apiGetTenantAgenciesTopics).mockResolvedValue([
		{ id: 3, name: 'Schulden' },
		{ id: 4, name: 'Sucht' }
	] as any);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	appSnackbarStack.clear();
});

describe('My direct links (#1894)', () => {
	it('shows the empty state, and the round button leads to "Create chat"', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([]);
		renderPage();

		/* #2252: the page is "Termine & Direkteinladungen" now. */
		expect(await screen.findByTestId('invitations-empty')).toBeTruthy();
		expect(
			screen.getByText('directInvitation.overview.emptyHeadline')
		).toBeTruthy();
		fireEvent.click(screen.getByTestId('invitations-create'));
		expect(navigate).toHaveBeenCalledWith(CREATE_CHAT_PATH);
	});

	it('shows a link that "Create chat" announces straight away', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValueOnce([]);
		renderPage();
		await screen.findByTestId('invitations-empty');

		vi.mocked(apiGetOwnDirectLinks).mockResolvedValueOnce([flyer]);
		act(() => notifyDirectLinksChanged());

		expect(await screen.findByText('Flyer Schule')).toBeTruthy();
	});

	it('greys a link out when it is switched off and saves it', async () => {
		vi.mocked(apiUpdateDirectLink).mockResolvedValue({
			...flyer,
			active: false
		});
		renderPage();
		const tile = (await screen.findByText('Flyer Schule')).closest('li')!;

		fireEvent.click(
			within(tile).getByRole('switch', {
				name: 'directLink.list.active:Flyer Schule'
			})
		);

		expect(tile.className).toContain('directLinkRow--off');
		expect(apiUpdateDirectLink).toHaveBeenCalledWith('7', {
			active: false
		});
		await waitFor(() =>
			expect(
				within(tile).getByRole('button', { name: 'directLink.copy' })
			).toHaveProperty('disabled', true)
		);
	});

	it('holds the switch until its request answers, then restores the value before it', async () => {
		let refuse: (error: Error) => void = () => undefined;
		vi.mocked(apiUpdateDirectLink).mockReturnValueOnce(
			new Promise((_resolve, reject) => {
				refuse = reject;
			})
		);
		renderPage();
		const tile = (await screen.findByText('Flyer Schule')).closest('li')!;
		const toggle = within(tile).getByRole('switch');

		fireEvent.click(toggle);
		expect(toggle).toHaveProperty('disabled', true);
		fireEvent.click(toggle);
		expect(apiUpdateDirectLink).toHaveBeenCalledOnce();

		await act(async () => refuse(new Error('500')));
		expect(toggle).toHaveProperty('disabled', false);
		expect(tile.className).not.toContain('directLinkTile--off');
	});

	it('switches back and says so when the server refuses', async () => {
		vi.mocked(apiUpdateDirectLink).mockRejectedValue(new Error('403'));
		renderPage();
		const tile = (await screen.findByText('Flyer Schule')).closest('li')!;

		fireEvent.click(within(tile).getByRole('switch'));

		/* #2252: a titled pop-up, not a box in the page. */
		const text = await screen.findByText('directLink.page.toggleFailed');
		expect(
			screen.getByText('directLink.page.toggleFailedTitle')
		).toBeTruthy();
		expect(screen.getByTestId('my-direct-links-page').contains(text)).toBe(
			false
		);
		expect(tile.className).not.toContain('directLinkTile--off');
	});

	it('edits the name and sends only what changed', async () => {
		vi.mocked(apiUpdateDirectLink).mockResolvedValue({
			...flyer,
			name: 'Flyer Rathaus'
		});
		renderPage();
		await screen.findByText('Flyer Schule');

		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Flyer Schule'
			})
		);
		const dialog = await screen.findByTestId('direct-link-edit-dialog');
		fireEvent.change(
			within(dialog).getByLabelText('directLink.edit.name'),
			{ target: { value: 'Flyer Rathaus' } }
		);
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));

		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenCalledWith('7', {
				name: 'Flyer Rathaus'
			})
		);
		expect(await screen.findByText('Flyer Rathaus')).toBeTruthy();
		await waitFor(() =>
			expect(screen.queryByTestId('direct-link-edit-dialog')).toBeNull()
		);
	});

	/* ORISO-Frontend#2142: the noted date and time shows on the tile and can be changed or removed. */
	/* FE#2597 *2: a future date; a past one is folded away in the list. */
	it('shows the noted date and time on the tile', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([
			{
				...flyer,
				scheduledAt: new Date(2099, 10, 20, 14, 30).toISOString()
			}
		]);
		renderPage();
		const time = await screen.findByTestId('direct-link-scheduled-at');
		expect(time.textContent).toContain('14:30');
		expect(time.getAttribute('datetime')).toBe(
			new Date(2099, 10, 20, 14, 30).toISOString()
		);
	});

	it('sets, and then removes, the date and time in the edit dialog', async () => {
		const at = new Date('2099-11-20T14:30').toISOString();
		vi.mocked(apiUpdateDirectLink).mockResolvedValueOnce({
			...flyer,
			scheduledAt: at
		});
		renderPage();
		await screen.findByText('Flyer Schule');
		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Flyer Schule'
			})
		);
		let dialog = await screen.findByTestId('direct-link-edit-dialog');
		fireEvent.change(
			within(dialog).getByLabelText('directLink.edit.scheduledAt'),
			{ target: { value: '2099-11-20T14:30' } }
		);
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));
		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenCalledWith('7', {
				scheduledAt: at
			})
		);
		await screen.findByTestId('direct-link-scheduled-at');

		vi.mocked(apiUpdateDirectLink).mockResolvedValueOnce(flyer);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Flyer Schule'
			})
		);
		dialog = await screen.findByTestId('direct-link-edit-dialog');
		expect(
			(
				within(dialog).getByLabelText(
					'directLink.edit.scheduledAt'
				) as HTMLInputElement
			).value
		).toBe('2099-11-20T14:30');
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directLink.edit.clearScheduledAt'
			})
		);
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));
		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenLastCalledWith('7', {
				clearScheduledAt: true
			})
		);
	});

	it('keeps the date when the edited date/time is incomplete', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([
			{
				...flyer,
				scheduledAt: new Date(2099, 10, 20, 14, 30).toISOString()
			}
		]);
		renderPage();
		await screen.findByText('Flyer Schule');
		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Flyer Schule'
			})
		);
		const dialog = await screen.findByTestId('direct-link-edit-dialog');
		const input = within(dialog).getByLabelText(
			'directLink.edit.scheduledAt'
		) as HTMLInputElement;
		Object.defineProperty(input, 'validity', {
			configurable: true,
			value: { badInput: true, valid: false }
		});
		fireEvent.change(input, { target: { value: '' } });
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));

		expect(apiUpdateDirectLink).not.toHaveBeenCalled();
		expect(
			within(dialog).getByText('directLink.card.scheduledAtIncomplete')
		).toBeTruthy();
	});

	/* UserService#1662: the guest account select replaces the switch. */
	it('changes the guest account mode for new people only', async () => {
		vi.mocked(apiUpdateDirectLink).mockResolvedValue({
			...flyer,
			temporary: false,
			guestAccountMode: 'PERMANENT'
		});
		renderPage();
		await screen.findByText('Flyer Schule');
		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Flyer Schule'
			})
		);
		const dialog = await screen.findByTestId('direct-link-edit-dialog');
		expect(within(dialog).queryByRole('switch')).toBeNull();
		expect(
			within(dialog).getByText(/guestAccountMode.newGuestsOnly/)
		).toBeTruthy();

		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'guestAccountMode.option.GUEST_CHOOSES'
			})
		);
		fireEvent.click(
			screen.getByRole('option', {
				name: 'guestAccountMode.option.PERMANENT'
			})
		);
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));

		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenCalledWith('7', {
				guestAccountMode: 'PERMANENT',
				temporary: false
			})
		);
	});

	it('keeps the dialog open with a message when saving fails', async () => {
		vi.mocked(apiUpdateDirectLink).mockRejectedValue(new Error('500'));
		renderPage();
		await screen.findByText('Flyer Schule');
		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Flyer Schule'
			})
		);
		const dialog = await screen.findByTestId('direct-link-edit-dialog');
		fireEvent.change(
			within(dialog).getByLabelText('directLink.edit.name'),
			{ target: { value: 'Neu' } }
		);
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));

		expect(
			await within(dialog).findByText('directLink.edit.failed')
		).toBeTruthy();
		expect(screen.getByText('Flyer Schule')).toBeTruthy();
	});

	it('opens the QR code of a link', async () => {
		renderPage();
		await screen.findByText('Flyer Schule');

		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.list.qr' })
		);

		expect(
			await screen.findByTestId('direct-link-share-dialog')
		).toBeTruthy();
	});

	it('offers a retry when the list cannot be loaded', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockRejectedValueOnce(new Error('x'));
		renderPage();

		fireEvent.click(
			await screen.findByRole('button', { name: 'directLink.page.retry' })
		);

		expect(await screen.findByText('Flyer Schule')).toBeTruthy();
	});
});

describe('Termine & Direkteinladungen (#2252)', () => {
	const inTwoDays = (hour: number) => {
		const date = new Date();
		date.setDate(date.getDate() + 2);
		date.setHours(hour, 0, 0, 0);
		return date.toISOString();
	};
	const meeting: DirectLink = {
		...flyer,
		id: '9',
		name: 'Termin Frau M.',
		url: 'https://app.example/invite/t9',
		appointment: { id: 'a-9', start: inTwoDays(10), end: inTwoDays(11) },
		validityMinutes: 1440,
		access: 'guests',
		knock: false
	};

	it('lists an invitation with a date under the upcoming appointments, not as a tile', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([flyer, meeting]);
		renderPage();

		const row = await screen.findByTestId('upcoming-invitation');
		expect(within(row).getByText('Termin Frau M.')).toBeTruthy();
		expect(
			within(row).getByText('directInvitation.dialog.access.guests')
		).toBeTruthy();
		expect(screen.getByText('Flyer Schule').closest('li')).not.toBe(row);
		expect(screen.getAllByTestId('upcoming-invitation')).toHaveLength(1);
	});

	it('lists an expired invitation with "Neuen Link senden", which renews it', async () => {
		const past = (hour: number) => {
			const date = new Date();
			date.setDate(date.getDate() - 3);
			date.setHours(hour, 0, 0, 0);
			return date.toISOString();
		};
		const expired: DirectLink = {
			...meeting,
			appointment: { id: 'a-9', start: past(10), end: past(11) },
			expired: true
		};
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([expired]);
		vi.mocked(apiRenewDirectInvitation).mockResolvedValue({
			...meeting,
			url: 'https://app.example/invite/new'
		});
		renderPage();

		const row = await screen.findByTestId('expired-invitation');
		expect(within(row).getByText('Termin Frau M.')).toBeTruthy();
		fireEvent.click(
			within(row).getByRole('button', {
				name: 'directInvitation.overview.sendNewLink:Termin Frau M.'
			})
		);

		expect(
			await screen.findByTestId('direct-link-share-dialog')
		).toBeTruthy();
		expect(apiRenewDirectInvitation).toHaveBeenCalledWith('9');
	});

	it('adds the 1:1 appointments, once each, with the person they are with', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([meeting]);
		vi.mocked(apiGetUpcomingAppointments).mockResolvedValue([
			{
				id: 'a-9',
				sessionId: 5,
				startTime: inTwoDays(10),
				endTime: inTwoDays(11),
				status: 'SCHEDULED'
			},
			{
				id: 'a-2',
				sessionId: 6,
				startTime: inTwoDays(15),
				endTime: inTwoDays(16),
				status: 'SCHEDULED',
				counterpart: { displayName: 'Ali' }
			}
		]);
		renderPage();

		await waitFor(() =>
			expect(screen.getAllByTestId('upcoming-invitation')).toHaveLength(2)
		);
		expect(
			screen.getByText('directInvitation.overview.oneToOne:Ali')
		).toBeTruthy();
	});

	it('does not call appointments still loading "nothing yet"', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([]);
		let answer!: (items: unknown) => void;
		vi.mocked(apiGetUpcomingAppointments).mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}) as any
		);
		renderPage();
		await waitFor(() => expect(apiGetOwnDirectLinks).toHaveBeenCalled());
		await act(async () => undefined);

		expect(screen.queryByTestId('invitations-empty')).toBeNull();
		expect(
			screen.queryByText('directInvitation.overview.noUpcoming')
		).toBeNull();

		await act(async () =>
			answer([
				{
					id: 'a-2',
					sessionId: 6,
					startTime: inTwoDays(15),
					endTime: inTwoDays(16),
					status: 'SCHEDULED',
					counterpart: { displayName: 'Ali' }
				}
			])
		);
		expect(
			await screen.findByText('directInvitation.overview.oneToOne:Ali')
		).toBeTruthy();
	});

	it('still shows the invitations when the 1:1 appointments cannot be read', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([meeting]);
		vi.mocked(apiGetUpcomingAppointments).mockRejectedValue(new Error('x'));
		renderPage();

		expect(await screen.findByTestId('upcoming-invitation')).toBeTruthy();
	});

	it('says so, with a retry, when the 1:1 appointments cannot be read', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([flyer, meeting]);
		vi.mocked(apiGetUpcomingAppointments)
			.mockRejectedValueOnce(new Error('CATCH_ALL'))
			.mockResolvedValueOnce([
				{
					id: 'a-2',
					sessionId: 6,
					startTime: inTwoDays(15),
					endTime: inTwoDays(16),
					status: 'SCHEDULED',
					counterpart: { displayName: 'Ali' }
				}
			]);
		renderPage();

		const alert = await screen.findByTestId('upcoming-appointments-failed');
		expect(
			within(alert).getByText(
				'directInvitation.overview.appointmentsFailed'
			)
		).toBeTruthy();
		/* Never "no appointments"; the invitations stay. */
		expect(
			screen.queryByText('directInvitation.overview.noUpcoming')
		).toBeNull();
		expect(screen.getByText('Flyer Schule')).toBeTruthy();
		expect(screen.getByTestId('upcoming-invitation')).toBeTruthy();

		fireEvent.click(
			within(alert).getByRole('button', {
				name: 'directInvitation.overview.appointmentsRetry'
			})
		);
		expect(
			await screen.findByText('directInvitation.overview.oneToOne:Ali')
		).toBeTruthy();
		expect(screen.queryByTestId('upcoming-appointments-failed')).toBeNull();
		expect(apiGetUpcomingAppointments).toHaveBeenCalledTimes(2);
		expect(apiGetOwnDirectLinks).toHaveBeenCalledTimes(1);
	});

	it('does not call a failed read of the appointments "nothing yet"', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([]);
		vi.mocked(apiGetUpcomingAppointments).mockRejectedValue(
			new Error('CATCH_ALL')
		);
		renderPage();

		expect(
			await screen.findByTestId('upcoming-appointments-failed')
		).toBeTruthy();
		expect(screen.queryByTestId('invitations-empty')).toBeNull();
	});

	it('counts a backend without the appointments endpoint (404) as none', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([]);
		vi.mocked(apiGetUpcomingAppointments).mockRejectedValue(
			new Error('NO_MATCH')
		);
		renderPage();

		expect(await screen.findByTestId('invitations-empty')).toBeTruthy();
		expect(screen.queryByTestId('upcoming-appointments-failed')).toBeNull();
	});

	it('edits an appointment invitation in the shared dialog and saves its settings', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([meeting]);
		vi.mocked(apiUpdateDirectLink).mockResolvedValue({
			...meeting,
			knock: true
		});
		renderPage();
		const row = await screen.findByTestId('upcoming-invitation');

		fireEvent.click(
			within(row).getByRole('button', {
				name: 'directInvitation.overview.edit:Termin Frau M.'
			})
		);
		const dialog = await screen.findByTestId('invitation-dialog');
		fireEvent.click(
			within(dialog).getByRole('switch', {
				name: 'directInvitation.dialog.knock'
			})
		);
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			})
		);

		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenCalledWith('9', {
				knock: true
			})
		);
		await waitFor(() =>
			expect(screen.queryByTestId('invitation-dialog')).toBeNull()
		);
	});

	it('edits who may enter of an invitation without appointment in the shared dialog', async () => {
		const open: DirectLink = {
			...flyer,
			id: '11',
			name: 'Offene Einladung',
			access: 'accounts',
			knock: true
		};
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([open]);
		vi.mocked(apiUpdateDirectLink).mockResolvedValue({
			...open,
			access: 'guests'
		});
		renderPage();
		await screen.findByText('Offene Einladung');

		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Offene Einladung'
			})
		);
		/* Not the old editor, whose temporary switch could contradict the access. */
		const dialog = await screen.findByTestId('invitation-dialog');
		expect(screen.queryByTestId('direct-link-edit-dialog')).toBeNull();
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.access.guests'
			})
		);
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			})
		);

		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenCalledWith('11', {
				accessMode: 'GUESTS_ONLY'
			})
		);
	});

	it('ignores a save that answers after its dialog was closed and another opened', async () => {
		const other: DirectLink = {
			...meeting,
			id: '10',
			name: 'Termin Herr K.',
			url: 'https://app.example/invite/t10',
			appointment: {
				id: 'a-10',
				start: inTwoDays(14),
				end: inTwoDays(15)
			}
		};
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([meeting, other]);
		let answer!: (link: DirectLink) => void;
		vi.mocked(apiUpdateDirectLink).mockReturnValue(
			new Promise<DirectLink>((resolve) => {
				answer = resolve;
			})
		);
		renderPage();
		await screen.findAllByTestId('upcoming-invitation');
		const editOf = (name: string) =>
			screen.getByRole('button', {
				name: `directInvitation.overview.edit:${name}`
			});

		fireEvent.click(editOf('Termin Frau M.'));
		const first = await screen.findByTestId('invitation-dialog');
		fireEvent.click(
			within(first).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			})
		);
		await waitFor(() => expect(apiUpdateDirectLink).toHaveBeenCalled());
		fireEvent.keyDown(first, { key: 'Escape' });
		await waitFor(() =>
			expect(screen.queryByTestId('invitation-dialog')).toBeNull()
		);
		fireEvent.click(editOf('Termin Herr K.'));
		await screen.findByTestId('invitation-dialog');

		await act(async () => answer(meeting));

		expect(screen.getByTestId('invitation-dialog')).toBeTruthy();
	});

	it('keeps a newer save busy when an earlier, closed one answers', async () => {
		const other: DirectLink = {
			...meeting,
			id: '10',
			name: 'Termin Herr K.',
			url: 'https://app.example/invite/t10',
			appointment: {
				id: 'a-10',
				start: inTwoDays(14),
				end: inTwoDays(15)
			}
		};
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([meeting, other]);
		const answers: ((link: DirectLink) => void)[] = [];
		vi.mocked(apiUpdateDirectLink).mockImplementation(
			() =>
				new Promise<DirectLink>((resolve) => {
					answers.push(resolve);
				})
		);
		renderPage();
		await screen.findAllByTestId('upcoming-invitation');
		const editOf = (name: string) =>
			screen.getByRole('button', {
				name: `directInvitation.overview.edit:${name}`
			});
		const saveIn = (dialog: HTMLElement) =>
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			}) as HTMLButtonElement;

		fireEvent.click(editOf('Termin Frau M.'));
		const first = await screen.findByTestId('invitation-dialog');
		fireEvent.click(saveIn(first));
		await waitFor(() => expect(answers).toHaveLength(1));
		fireEvent.keyDown(first, { key: 'Escape' });
		await waitFor(() =>
			expect(screen.queryByTestId('invitation-dialog')).toBeNull()
		);

		fireEvent.click(editOf('Termin Herr K.'));
		const second = await screen.findByTestId('invitation-dialog');
		/* The new editor has not saved anything yet. */
		expect(saveIn(second).disabled).toBe(false);
		fireEvent.click(saveIn(second));
		await waitFor(() => expect(answers).toHaveLength(2));
		expect(saveIn(second).disabled).toBe(true);

		await act(async () => answers[0](meeting));

		/* Save B is still running. */
		expect(saveIn(screen.getByTestId('invitation-dialog')).disabled).toBe(
			true
		);
	});

	it('keeps an invitation save busy when a closed legacy save answers', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([flyer, meeting]);
		const answers: ((link: DirectLink) => void)[] = [];
		vi.mocked(apiUpdateDirectLink).mockImplementation(
			() =>
				new Promise<DirectLink>((resolve) => {
					answers.push(resolve);
				})
		);
		renderPage();
		await screen.findByTestId('upcoming-invitation');

		/* A legacy link: its own dialog, closed while its save runs. */
		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Flyer Schule'
			})
		);
		const legacy = await screen.findByTestId('direct-link-edit-dialog');
		fireEvent.change(
			within(legacy).getByLabelText('directLink.edit.name'),
			{ target: { value: 'Flyer Rathaus' } }
		);
		fireEvent.click(within(legacy).getByTestId('direct-link-edit-save'));
		await waitFor(() => expect(answers).toHaveLength(1));
		fireEvent.click(
			within(legacy).getByRole('button', {
				name: 'directLink.edit.cancel'
			})
		);

		fireEvent.click(
			screen.getByRole('button', {
				name: 'directInvitation.overview.edit:Termin Frau M.'
			})
		);
		const dialog = await screen.findByTestId('invitation-dialog');
		const save = () =>
			within(screen.getByTestId('invitation-dialog')).getByRole(
				'button',
				{ name: 'directInvitation.dialog.saveAction' }
			) as HTMLButtonElement;
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			})
		);
		await waitFor(() => expect(answers).toHaveLength(2));
		expect(save().disabled).toBe(true);

		await act(async () => answers[0]({ ...flyer, name: 'Flyer Rathaus' }));

		/* The invitation save is still running: no second update. */
		expect(save().disabled).toBe(true);
	});

	/* A fixed clock: the page must not depend on rendering fast enough to
	   see the row before it expires (#2252 review). */
	const settle = (ms = 0) =>
		act(async () => {
			await vi.advanceTimersByTimeAsync(ms);
		});

	it('moves an invitation to the expired ones once its validity ends while the page is open', async () => {
		vi.useFakeTimers({ now: Date.now() });
		try {
			const endingSoon: DirectLink = {
				...meeting,
				expiresAt: new Date(Date.now() + 60_000).toISOString()
			};
			vi.mocked(apiGetOwnDirectLinks)
				.mockResolvedValueOnce([endingSoon])
				.mockResolvedValue([{ ...endingSoon, expired: true }]);
			renderPage();
			await settle();
			expect(screen.getByTestId('upcoming-invitation')).toBeTruthy();

			await settle(59_000);
			expect(screen.getByTestId('upcoming-invitation')).toBeTruthy();

			await settle(2_000);
			expect(screen.getByTestId('expired-invitation')).toBeTruthy();
			expect(screen.queryByTestId('upcoming-invitation')).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('reads again at expiry when the read right after it failed', async () => {
		vi.useFakeTimers({ now: Date.now() });
		try {
			const endingSoon: DirectLink = {
				...meeting,
				expiresAt: new Date(Date.now() + 60_000).toISOString()
			};
			vi.mocked(apiGetOwnDirectLinks)
				.mockResolvedValueOnce([endingSoon])
				.mockRejectedValueOnce(new Error('CATCH_ALL'))
				.mockResolvedValue([{ ...endingSoon, expired: true }]);
			renderPage();
			await settle();

			await settle(61_000);
			/* The failed read keeps the list as it was. */
			expect(apiGetOwnDirectLinks).toHaveBeenCalledTimes(2);
			expect(screen.getByTestId('upcoming-invitation')).toBeTruthy();

			await settle(60_000);
			expect(screen.getByTestId('expired-invitation')).toBeTruthy();
			expect(screen.queryByTestId('upcoming-invitation')).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('opens the QR code of an appointment invitation', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([meeting]);
		renderPage();
		const row = await screen.findByTestId('upcoming-invitation');

		fireEvent.click(
			within(row).getByRole('button', {
				name: 'directInvitation.overview.qr:Termin Frau M.'
			})
		);

		expect(
			await screen.findByTestId('direct-link-share-dialog')
		).toBeTruthy();
	});
});

describe('My direct links when direct invitation is off (#1894)', () => {
	it('leaves /direct-links for the counsellor start page', async () => {
		const { TenantContext } = await import('../../globalState');
		render(
			<TenantContext.Provider
				value={
					{
						tenant: {
							id: 1,
							settings: {
								featureDirectInviteChatEnabled: false,
								featureDirectInviteAudioEnabled: false,
								featureDirectInviteVideoEnabled: false
							}
						},
						setTenant: vi.fn(),
						updateTenantSettings: vi.fn()
					} as any
				}
			>
				<UserDataContext.Provider
					value={
						{
							userData: { agencies: [] },
							setUserData: vi.fn()
						} as any
					}
				>
					<MyDirectLinksPage />
				</UserDataContext.Provider>
			</TenantContext.Provider>
		);
		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(
				'/sessions/consultant/sessionPreview',
				{ replace: true }
			)
		);
		expect(screen.queryByTestId('my-direct-links-page')).toBeNull();
	});
});

describe('Deleting a link in Meine Termine (#2597 *3)', () => {
	const renderCalendarList = () =>
		render(
			<UserDataContext.Provider
				value={
					{ userData: { agencies: [] }, setUserData: vi.fn() } as any
				}
			>
				<MyDirectLinksPanel compact title="Links ohne Termin" />
			</UserDataContext.Provider>
		);

	it('asks first, then deletes the link and drops it from the list', async () => {
		vi.mocked(apiDeleteDirectLink).mockResolvedValue(undefined);
		renderCalendarList();
		fireEvent.click(await screen.findByTestId('direct-link-delete'));

		const dialog = await screen.findByTestId('direct-link-delete-dialog');
		expect(dialog.textContent).toContain('directLink.delete.title');
		expect(apiDeleteDirectLink).not.toHaveBeenCalled();

		fireEvent.click(screen.getByTestId('direct-link-delete-confirm'));
		await waitFor(() =>
			expect(apiDeleteDirectLink).toHaveBeenCalledWith('7')
		);
		await waitFor(() =>
			expect(screen.queryByText('Flyer Schule')).toBeNull()
		);
		expect(screen.queryByTestId('direct-link-delete-dialog')).toBeNull();
	});

	it('keeps the link and says so when deleting fails', async () => {
		vi.mocked(apiDeleteDirectLink).mockRejectedValue(new Error('500'));
		renderCalendarList();
		fireEvent.click(await screen.findByTestId('direct-link-delete'));
		fireEvent.click(
			await screen.findByTestId('direct-link-delete-confirm')
		);

		expect(
			await screen.findByText('directLink.delete.failed')
		).toBeTruthy();
		expect(screen.getByText('Flyer Schule')).toBeTruthy();
	});

	it('cancels without deleting', async () => {
		renderCalendarList();
		fireEvent.click(await screen.findByTestId('direct-link-delete'));
		fireEvent.click(await screen.findByText('directLink.delete.cancel'));
		expect(apiDeleteDirectLink).not.toHaveBeenCalled();
		expect(screen.getByText('Flyer Schule')).toBeTruthy();
	});
});

describe('Links ohne Termin in the calendar (FE#2926, P0 v2.0.21 Termine)', () => {
	const at = (hour: number) => {
		const day = new Date();
		day.setDate(day.getDate() + 2);
		day.setHours(hour, 0, 0, 0);
		return day.toISOString();
	};
	/* A Direkteinladung created without a time. */
	const open: DirectLink = {
		...flyer,
		id: '21',
		name: 'Einladung ohne Zeit',
		access: 'guests',
		knock: false
	};
	const booked: DirectLink = {
		...open,
		appointment: { id: 'a-21', start: at(10), end: at(11) },
		validityMinutes: 1440
	};

	const renderCalendarList = () =>
		render(
			<UserDataContext.Provider
				value={
					{ userData: { agencies: [] }, setUserData: vi.fn() } as any
				}
			>
				<MyDirectLinksPanel compact title="Links ohne Termin" />
			</UserDataContext.Provider>
		);

	it('does not list a link that has an appointment', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([flyer, booked]);
		renderCalendarList();

		expect(await screen.findByText('Flyer Schule')).toBeTruthy();
		expect(screen.queryByText('Einladung ohne Zeit')).toBeNull();
	});

	it('edits a Direkteinladung in the shared dialog, which can book a real appointment', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([open]);
		renderCalendarList();
		await screen.findByText('Einladung ohne Zeit');

		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Einladung ohne Zeit'
			})
		);

		expect(await screen.findByTestId('invitation-dialog')).toBeTruthy();
		expect(screen.queryByTestId('direct-link-edit-dialog')).toBeNull();
	});

	it('drops the link from the list and tells the calendar once saving gave it an appointment', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([open]);
		vi.mocked(apiUpdateDirectLink).mockResolvedValue(booked);
		const calendarReload = vi.fn();
		const stop = onAppointmentsChanged(calendarReload);
		renderCalendarList();
		await screen.findByText('Einladung ohne Zeit');
		/* After the save the server lists the link with its appointment. */
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([booked]);

		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Einladung ohne Zeit'
			})
		);
		const dialog = await screen.findByTestId('invitation-dialog');
		/* The counsellor adds the time; the save must carry it. Without this
		   step the test passed while the dialog had no time field at all. */
		fireEvent.click(
			within(dialog).getByRole('switch', {
				name: 'directInvitation.dialog.withAppointment'
			})
		);
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			})
		);

		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenCalledWith(
				'21',
				expect.objectContaining({
					appointment: {
						startTime: expect.any(String),
						endTime: expect.any(String)
					},
					validityAfterEndMinutes: 1440
				})
			)
		);
		await waitFor(() =>
			expect(screen.queryByText('Einladung ohne Zeit')).toBeNull()
		);
		/* The calendar's appointment list reloads and shows it there. */
		expect(calendarReload).toHaveBeenCalled();
		stop();
	});

	it('tells the calendar its invitation links changed, so the new appointment finds its link', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([open]);
		vi.mocked(apiUpdateDirectLink).mockResolvedValue(booked);
		const linksChanged = vi.fn();
		window.addEventListener(DIRECT_LINKS_CHANGED_EVENT, linksChanged);
		renderCalendarList();
		await screen.findByText('Einladung ohne Zeit');

		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Einladung ohne Zeit'
			})
		);
		const dialog = await screen.findByTestId('invitation-dialog');
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			})
		);

		await waitFor(() => expect(linksChanged).toHaveBeenCalled());
		window.removeEventListener(DIRECT_LINKS_CHANGED_EVENT, linksChanged);
	});

	it('still lets the counsellor rename a Direkteinladung in the shared dialog', async () => {
		vi.mocked(apiGetOwnDirectLinks).mockResolvedValue([open]);
		vi.mocked(apiUpdateDirectLink).mockResolvedValue({
			...open,
			name: 'Elternabend'
		});
		renderCalendarList();
		await screen.findByText('Einladung ohne Zeit');

		fireEvent.click(
			screen.getByRole('button', {
				name: 'directLink.list.edit:Einladung ohne Zeit'
			})
		);
		const dialog = await screen.findByTestId('invitation-dialog');
		const name = within(dialog).getByLabelText(
			'directLink.card.name'
		) as HTMLInputElement;
		expect(name.value).toBe('Einladung ohne Zeit');
		fireEvent.change(name, { target: { value: 'Elternabend' } });
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directInvitation.dialog.saveAction'
			})
		);

		await waitFor(() =>
			expect(apiUpdateDirectLink).toHaveBeenCalledWith(
				'21',
				expect.objectContaining({ name: 'Elternabend' })
			)
		);
	});
});
