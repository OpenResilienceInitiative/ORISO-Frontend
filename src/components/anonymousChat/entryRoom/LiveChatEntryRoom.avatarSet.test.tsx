// @vitest-environment oriso-jsdom
import {
	geometryOfAskerName,
	personsOfAskerName
} from '../../../utils/anonName/setNames';
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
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
import { apiGetConsultantAvailability } from '../../../api/apiGetConsultantAvailability';
import { apiPatchUserData } from '../../../api/apiPatchUserData';
import { apiPutSessionData } from '../../../api/apiPutSessionData';
import { TenantContext } from '../../../globalState/provider/TenantProvider';
import { ASKER_PICTURE_SAVE_WAIT_MS } from '../../../utils/askerSetPicture';
import { avatarIdOfFile } from '../../../utils/avatarChoice';
import {
	avatarSetOfFile,
	setActiveAvatarSets
} from '../../../utils/avatarSets';
import { LiveChatEntryRoom } from './LiveChatEntryRoom';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('./EntryRoomShell', () => ({
	EntryRoomShell: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	)
}));
vi.mock('../../pseudonym/AnimalAvatar', () => ({
	AnimalAvatar: ({ avatar }: { avatar: { file: string } }) => (
		<span data-testid="guest-picture">{avatar.file}</span>
	)
}));
vi.mock('../../legalLinks/LegalLinks', () => ({
	__esModule: true,
	default: () => <span />
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../orbitalTrails/OrbitalTrails', () => ({
	OrbitalTrails: () => null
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

const flush = (ms = 0) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
const pictures = () =>
	screen.getAllByTestId('guest-picture').map((el) => el.textContent ?? '');
const join = async () => {
	fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
	await flush();
};
const storedAvatarIds = () =>
	vi
		.mocked(apiPatchUserData)
		.mock.calls.map(([data]) => data.avatarId)
		.filter(Boolean);

let redeem: ReturnType<typeof vi.fn<(userId: string) => Promise<number>>>;
const room = () => (
	<LiveChatEntryRoom invite={{ topicId: 3, redeem }} topicSlug="U25" />
);
const renderRoom = async () => {
	const view = render(room());
	await flush();
	return view;
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	sessionStorage.clear();
	localStorage.clear();
	redeem = vi.fn((_userId: string) => Promise.resolve(42));
	vi.mocked(apiGetConsultantAvailability).mockResolvedValue({
		available: true,
		numAvailableConsultants: 1
	} as never);
});
afterEach(() => {
	cleanup();
	setActiveAvatarSets(undefined);
	vi.useRealTimers();
});

/* ORISO-Admin#1527: a live-chat guest gets a picture of the set the admin
   chose, and it is stored, because the User-ID cannot name it. */
describe('LiveChatEntryRoom — the admin-chosen avatar set', () => {
	it.each([
		['persons', /^person-/],
		['geometry', /^(?!person-).+/]
	] as const)(
		'offers %s pictures and stores the chosen one after the redeem',
		async (set, idPattern) => {
			setActiveAvatarSets({ avatarSetAskers: set });
			await renderRoom();

			const offered = pictures();
			expect(offered.map((file) => avatarSetOfFile(file))).toStrictEqual(
				offered.map(() => set)
			);

			fireEvent.click(screen.getAllByRole('radio')[1]);
			await join();

			expect(storedAvatarIds()).toStrictEqual([
				avatarIdOfFile(offered[1])
			]);
			expect(storedAvatarIds()[0]).toMatch(idPattern);
			expect(
				vi.mocked(apiPatchUserData).mock.invocationCallOrder[0]
			).toBeGreaterThan(redeem.mock.invocationCallOrder[0]);
		}
	);

	it('names a guest under persons after colour and given name', async () => {
		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		await renderRoom();
		await join();

		const userId = redeem.mock.calls[0][0] as string;
		expect(personsOfAskerName(userId), userId).toBeDefined();
	});

	it('stores nothing under the animals set', async () => {
		await renderRoom();
		expect(pictures().map((file) => avatarSetOfFile(file))).toStrictEqual(
			pictures().map(() => 'animals')
		);
		await join();

		expect(redeem).toHaveBeenCalledTimes(1);
		expect(storedAvatarIds()).toStrictEqual([]);
	});

	it('follows a set that is resolved after the names were rolled', async () => {
		const tenant = (set: 'animals' | 'persons') => ({
			tenant: { id: 1, theming: { avatarSetAskers: set } } as never,
			setTenant: vi.fn(),
			updateTenantSettings: vi.fn()
		});
		const view = render(
			<TenantContext.Provider value={tenant('animals')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();

		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		view.rerender(
			<TenantContext.Provider value={tenant('persons')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		const offered = pictures();
		await join();

		expect(avatarSetOfFile(offered[0])).toBe('persons');
		expect(storedAvatarIds()).toStrictEqual([avatarIdOfFile(offered[0])]);
	});

	it('names a guest under geometry after colour and shape (Frank, 23 Dec)', async () => {
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		await renderRoom();
		await join();

		const userId = redeem.mock.calls[0][0] as string;
		const named = geometryOfAskerName(userId);
		expect(named, userId).toBeDefined();
		expect(storedAvatarIds()[0]).toContain(
			`geometry-${named?.figure.stem}-`
		);
	});

	it('renames the offers when geometry is resolved after they were rolled', async () => {
		const tenant = (set: 'animals' | 'geometry') => ({
			tenant: { id: 1, theming: { avatarSetAskers: set } } as never,
			setTenant: vi.fn(),
			updateTenantSettings: vi.fn()
		});
		const view = render(
			<TenantContext.Provider value={tenant('animals')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();

		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		view.rerender(
			<TenantContext.Provider value={tenant('geometry')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		await join();

		expect(
			geometryOfAskerName(redeem.mock.calls[0][0] as string)
		).toBeDefined();
	});

	it('keeps the offered geometry names while the set briefly falls back to animals', async () => {
		const tenant = (set: 'animals' | 'geometry') => ({
			tenant: { id: 1, theming: { avatarSetAskers: set } } as never,
			setTenant: vi.fn(),
			updateTenantSettings: vi.fn()
		});
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		const view = render(
			<TenantContext.Provider value={tenant('geometry')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		const before = pictures();

		// Sign-in drops the tenant for a moment (useTenantTheming).
		setActiveAvatarSets(undefined);
		view.rerender(
			<TenantContext.Provider value={tenant('animals')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		expect(pictures()).toStrictEqual(before);

		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		view.rerender(
			<TenantContext.Provider value={tenant('geometry')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		expect(pictures()).toStrictEqual(before);
	});

	it('keeps names renamed to geometry after the tenant resolved, through a fallback', async () => {
		const tenant = (set: 'animals' | 'geometry') => ({
			tenant: { id: 1, theming: { avatarSetAskers: set } } as never,
			setTenant: vi.fn(),
			updateTenantSettings: vi.fn()
		});
		const show = async (set: 'animals' | 'geometry') => {
			setActiveAvatarSets(
				set === 'geometry' ? { avatarSetAskers: 'geometry' } : undefined
			);
			view.rerender(
				<TenantContext.Provider value={tenant(set)}>
					{room()}
				</TenantContext.Provider>
			);
			await flush();
		};
		const view = render(
			<TenantContext.Provider value={tenant('animals')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		await show('geometry');
		// The User-ID each card shows, e.g. "blau_kreis_4821": the card's
		// text without its (mocked) picture.
		const offers = () =>
			screen.getAllByRole('radio').map((radio) => {
				const picture =
					within(radio).getByTestId('guest-picture').textContent ??
					'';
				return (radio.textContent ?? '').replace(picture, '').trim();
			});
		const renamed = pictures();
		const renamedIds = offers();
		expect(renamedIds.every((id) => geometryOfAskerName(id))).toBe(true);
		await show('animals');
		expect(pictures()).toStrictEqual(renamed);
		expect(offers()).toStrictEqual(renamedIds);
		await show('geometry');
		expect(pictures()).toStrictEqual(renamed);
		expect(offers()).toStrictEqual(renamedIds);

		fireEvent.click(screen.getAllByRole('radio')[1]);
		await join();
		const login = redeem.mock.calls[0][0] as string;
		expect(geometryOfAskerName(login)).toBeDefined();
		expect(login).toBe(renamedIds[1]);
	});

	it('redeems and names the guest with the card chosen, also when the tenant resolves during the join', async () => {
		const tenant = (set: 'animals' | 'geometry') => ({
			tenant: { id: 1, theming: { avatarSetAskers: set } } as never,
			setTenant: vi.fn(),
			updateTenantSettings: vi.fn()
		});
		const view = render(
			<TenantContext.Provider value={tenant('animals')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		let answer: (value: unknown) => void = () => undefined;
		vi.mocked(apiGetConsultantAvailability).mockImplementationOnce(
			() => new Promise((resolve) => (answer = resolve)) as never
		);
		const cardId = () => {
			const radio = screen.getAllByRole('radio')[0];
			const picture =
				within(radio).getByTestId('guest-picture').textContent ?? '';
			return (radio.textContent ?? '').replace(picture, '').trim();
		};
		const chosen = cardId();
		fireEvent.click(screen.getByRole('button', { name: 'Zum Warteraum' }));
		await flush();
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		view.rerender(
			<TenantContext.Provider value={tenant('geometry')}>
				{room()}
			</TenantContext.Provider>
		);
		await flush();
		expect(cardId()).toBe(chosen);
		answer({ available: true, numAvailableConsultants: 1 });
		await flush(ASKER_PICTURE_SAVE_WAIT_MS);

		expect(redeem).toHaveBeenCalledWith(chosen);
		expect(apiPutSessionData).toHaveBeenCalledWith(42, {
			displayName: chosen
		});
	});

	it('lets the guest into the queue when the picture cannot be saved', async () => {
		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		vi.mocked(apiPatchUserData).mockImplementation((data) =>
			data.avatarId ? new Promise(() => undefined) : Promise.resolve()
		);
		await renderRoom();
		await join();
		await flush(ASKER_PICTURE_SAVE_WAIT_MS);

		expect(apiPutSessionData).toHaveBeenCalledWith(42, {
			displayName: expect.any(String)
		});
	});
});
