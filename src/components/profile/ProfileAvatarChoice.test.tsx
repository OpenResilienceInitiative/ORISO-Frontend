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
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import de from '../../resources/i18n/de/common.json';
import { NotificationsContext, UserDataContext } from '../../globalState';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { ProfileAvatarChoice } from './ProfileAvatarChoice';
import { setActiveAvatarSets } from '../../utils/avatarSets';

// The real German catalogue, so the test reads what the user reads.
const lookup = (key: string): string =>
	(key
		.split('.')
		.reduce<unknown>(
			(node, part) => (node as Record<string, unknown>)?.[part],
			de
		) as string) ?? key;

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: lookup })
}));

// The globalState barrel pulls lottie-web (crashes in jsdom).
vi.mock('../../globalState', () => {
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	const react = require('react');
	return {
		UserDataContext: react.createContext(null),
		NotificationsContext: react.createContext({
			addNotification: () => {}
		}),
		NOTIFICATION_TYPE_ERROR: 'error',
		AUTHORITIES: { CONSULTANT_DEFAULT: 'AUTHORIZATION_CONSULTANT_DEFAULT' },
		hasUserAuthority: (authority: string, userData: any) =>
			!!userData?.grantedAuthorities?.includes(authority),
		useTenant: () => react.useContext(TestTenantContext)
	};
});

// Stands in for TenantContext: a new value re-renders its subscribers.
const TestTenantContext = vi.hoisted(() =>
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	require('react').createContext(null)
);

vi.mock('../../api', () => ({ apiPutEmail: vi.fn() }));
vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../utils/pseudonymGenerator', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../utils/pseudonymGenerator')
	>()),
	renderAvatarSvg: vi.fn(() => Promise.resolve('<svg></svg>'))
}));

const COUNSELLOR = ['AUTHORIZATION_CONSULTANT_DEFAULT'];

const renderChoice = (
	userData: Record<string, unknown>,
	{
		reloadUserData = vi.fn(() => Promise.resolve()),
		addNotification = vi.fn()
	}: {
		reloadUserData?: () => Promise<unknown>;
		addNotification?: () => void;
	} = {}
) =>
	render(
		<NotificationsContext.Provider value={{ addNotification } as any}>
			<UserDataContext.Provider
				value={{
					userData: userData as any,
					setUserData: vi.fn(),
					reloadUserData: reloadUserData as any
				}}
			>
				<ProfileAvatarChoice avatarUserId="@me:oriso.example" />
			</UserDataContext.Provider>
		</NotificationsContext.Provider>
	);

const tile = (name: string) => screen.getByRole('radio', { name });

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	setActiveAvatarSets(undefined);
});

describe('ProfileAvatarChoice (#878 phase 4, US#1240)', () => {
	it('starts on the default for an advice seeker and saves the animal id', async () => {
		const reloadUserData = vi.fn(() => Promise.resolve());
		renderChoice({ grantedAuthorities: [] }, { reloadUserData });

		expect(
			screen.getByRole('radiogroup', { name: 'Ihr Bild' })
		).toBeTruthy();
		expect(
			screen
				.getByRole('radiogroup', { name: 'Ihr Bild' })
				.classList.contains('avatarPicker--grid')
		).toBe(true);
		expect(tile('Standard').getAttribute('aria-checked')).toBe('true');
		expect(screen.queryByRole('radio', { name: 'Initialen' })).toBeNull();

		fireEvent.click(tile('magpie'));

		await waitFor(() => expect(reloadUserData).toHaveBeenCalled());
		expect(apiPatchUserData).toHaveBeenCalledWith({ avatarId: 'magpie' });
	});

	it('shows the stored animal, also where the app file is capitalised', () => {
		renderChoice({ grantedAuthorities: [], avatarId: 'nightingale' });

		expect(tile('Nightingale').getAttribute('aria-checked')).toBe('true');
		expect(tile('Standard').getAttribute('aria-checked')).toBe('false');
	});

	it('clears an advice seeker choice with the default tile', async () => {
		renderChoice({ grantedAuthorities: [], avatarId: 'fox' });

		fireEvent.click(tile('Standard'));

		await waitFor(() =>
			expect(apiPatchUserData).toHaveBeenCalledWith({ avatarId: '' })
		);
	});

	it('lets a counsellor pick an Admin motif and go back to initials', async () => {
		renderChoice({
			grantedAuthorities: COUNSELLOR,
			avatarKind: 'ICON',
			avatarId: 'magpie'
		});

		expect(tile('magpie').getAttribute('aria-checked')).toBe('true');
		expect(screen.queryByRole('radio', { name: 'crane' })).toBeNull();

		fireEvent.click(tile('fox'));
		await waitFor(() =>
			expect(apiPatchUserData).toHaveBeenCalledWith({
				avatarKind: 'ICON',
				avatarId: 'fox'
			})
		);

		fireEvent.click(tile('Initialen'));
		await waitFor(() =>
			expect(apiPatchUserData).toHaveBeenLastCalledWith({
				avatarKind: 'INITIALS',
				avatarId: ''
			})
		);
	});

	it('reports a failed save', async () => {
		vi.mocked(apiPatchUserData).mockRejectedValueOnce(new Error('400'));
		const addNotification = vi.fn();
		renderChoice({ grantedAuthorities: [] }, { addNotification });

		fireEvent.click(tile('fox'));

		await waitFor(() =>
			expect(addNotification).toHaveBeenCalledWith(
				expect.objectContaining({ notificationType: 'error' })
			)
		);
	});
});

it('lets a supervisor replace a motif with their initials', async () => {
	const reloadUserData = vi.fn(() => Promise.resolve());
	renderChoice(
		{
			userId: 'supervisor',
			userName: 'supervisor',
			displayName: 'ORISO Developer Supervision',
			grantedAuthorities: COUNSELLOR,
			isSupervisor: true,
			avatarKind: 'ICON',
			avatarId: 'owl'
		},
		{ reloadUserData }
	);

	const initials = tile('Initialen');
	expect(initials.textContent).toBe('OD');
	expect(initials.getAttribute('aria-checked')).toBe('false');
	fireEvent.click(initials);

	await waitFor(() => expect(reloadUserData).toHaveBeenCalled());
	expect(apiPatchUserData).toHaveBeenCalledWith({
		avatarKind: 'INITIALS',
		avatarId: ''
	});
});

it.each([
	['never chose', { avatarKind: null, avatarId: null }],
	['stored initials', { avatarKind: 'INITIALS', avatarId: null }]
])(
	'a counsellor who %s starts on their initials, with no derived animal tile (Frank, 2026-12-01)',
	(_, stored) => {
		renderChoice({
			userId: 'bart',
			userName: 'bart.simpson',
			displayName: 'Bart Simpson',
			grantedAuthorities: COUNSELLOR,
			...stored
		});

		const initials = tile('Initialen');
		expect(initials.textContent).toBe('BS');
		expect(initials.getAttribute('aria-checked')).toBe('true');
		expect(screen.queryByRole('radio', { name: 'Standard' })).toBeNull();
		expect(screen.getAllByRole('radio')[0]).toBe(initials);
		expect(
			screen.getAllByRole('radio').filter((radio) => radio.tabIndex === 0)
		).toEqual([initials]);
	}
);

it('an advice seeker who never chose keeps the derived animal as Standard', () => {
	renderChoice({ userId: 'asker', grantedAuthorities: [] });

	expect(tile('Standard').getAttribute('aria-checked')).toBe('true');
	expect(screen.queryByRole('radio', { name: 'Initialen' })).toBeNull();
});

describe('counsellor picker follows the avatar set the admin chose (ORISO-Admin#1527)', () => {
	it('offers only the chosen set and shows initials for a motif outside it', () => {
		setActiveAvatarSets({ avatarSetCounsellors: 'geometry' });
		renderChoice({
			grantedAuthorities: COUNSELLOR,
			avatarKind: 'ICON',
			avatarId: 'magpie'
		});

		expect(screen.queryByRole('radio', { name: 'fox' })).toBeNull();
		expect(tile('geometry-circle-1')).toBeTruthy();
		// the stored animal is outside the set: initials until they pick again
		expect(tile('Initialen').getAttribute('aria-checked')).toBe('true');
	});

	it('offers no motif at all when the admin chose initials', () => {
		setActiveAvatarSets({ avatarSetCounsellors: 'initials' });
		renderChoice({ grantedAuthorities: COUNSELLOR });

		expect(screen.queryByRole('radio', { name: 'fox' })).toBeNull();
		expect(
			screen.queryByRole('radio', { name: 'geometry-circle-1' })
		).toBeNull();
		expect(tile('Initialen')).toBeTruthy();
	});

	it('leaves advice seekers on their animals', () => {
		setActiveAvatarSets({ avatarSetCounsellors: 'geometry' });
		renderChoice({ avatarId: 'fox' });

		expect(tile('fox').getAttribute('aria-checked')).toBe('true');
	});

	it('offers advice seekers the set the admin chose for them, without the animal default', () => {
		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		renderChoice({ avatarId: 'person-1089458' });

		expect(tile('person-1089458').getAttribute('aria-checked')).toBe(
			'true'
		);
		expect(screen.queryByRole('radio', { name: 'fox' })).toBeNull();
		expect(screen.queryByRole('radio', { name: 'Standard' })).toBeNull();
	});

	it('keeps the default for an advice seeker who never picked, so their current animal stays offered', () => {
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		renderChoice({ grantedAuthorities: [] });

		expect(tile('Standard').getAttribute('aria-checked')).toBe('true');
		expect(tile('geometry-circle-1')).toBeTruthy();
		expect(screen.queryByRole('radio', { name: 'fox' })).toBeNull();
	});

	it('offers a colour + shape name only the drawings of its shape', () => {
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		renderChoice({
			grantedAuthorities: [],
			userName: 'blau_kreis_4821',
			avatarId: 'geometry-circle-2'
		});

		expect(tile('geometry-circle-2').getAttribute('aria-checked')).toBe(
			'true'
		);
		expect(tile('geometry-circle-1')).toBeTruthy();
		expect(
			screen.queryByRole('radio', { name: 'geometry-square-1' })
		).toBeNull();
	});

	const triangles = () =>
		screen
			.getAllByRole('radio')
			.map((radio) => radio.getAttribute('aria-label'))
			.filter((label) => label?.includes('triangle'));

	it('offers no triangle to anyone who has none', () => {
		setActiveAvatarSets({
			avatarSetAskers: 'geometry',
			avatarSetCounsellors: 'geometry'
		});
		renderChoice({ grantedAuthorities: [] });
		expect(triangles()).toEqual([]);
		cleanup();
		renderChoice({ grantedAuthorities: COUNSELLOR });
		expect(triangles()).toEqual([]);
	});

	it.each([
		[
			'an advice seeker',
			{
				grantedAuthorities: [],
				userName: 'blau_dreieck_4821',
				avatarId: 'geometry-triangle-2'
			}
		],
		[
			'a counsellor',
			{
				grantedAuthorities: COUNSELLOR,
				avatarKind: 'ICON',
				avatarId: 'geometry-triangle-2'
			}
		]
	])(
		'shows %s only the triangle they already have, as their current picture',
		(_, userData) => {
			setActiveAvatarSets({
				avatarSetAskers: 'geometry',
				avatarSetCounsellors: 'geometry'
			});
			renderChoice(userData);

			expect(triangles()).toEqual(['geometry-triangle-2']);
			expect(
				tile('geometry-triangle-2').getAttribute('aria-checked')
			).toBe('true');
		}
	);

	it('a stored drawing of another shape leaves the named shape on Standard', () => {
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		renderChoice({
			grantedAuthorities: [],
			userName: 'blau_kreis_4821',
			avatarId: 'geometry-square-1'
		});

		expect(tile('Standard').getAttribute('aria-checked')).toBe('true');
	});

	it('a colour + given name is offered persons, also while the set reads as animals', () => {
		renderChoice({
			grantedAuthorities: [],
			userName: 'blau_mika_4821',
			avatarId: 'person-1089458'
		});

		expect(tile('person-1089458').getAttribute('aria-checked')).toBe(
			'true'
		);
		expect(screen.queryByRole('radio', { name: 'fox' })).toBeNull();
	});

	it('switches to the chosen set once the tenant resolves after the first render', () => {
		const userData = {
			grantedAuthorities: COUNSELLOR,
			avatarKind: 'ICON',
			avatarId: 'geometry-circle-1'
		};
		// Only the tenant context changes: the picker re-renders only if it
		// subscribes to the tenant.
		let resolveTenant: (tenant: unknown) => void = () => {};
		const TenantHost = ({ children }: { children: React.ReactNode }) => {
			const [tenant, setTenant] = React.useState<unknown>(null);
			resolveTenant = setTenant;
			return (
				<TestTenantContext.Provider value={tenant}>
					{children}
				</TestTenantContext.Provider>
			);
		};
		render(
			<TenantHost>
				<UserDataContext.Provider
					value={{
						userData: userData as any,
						setUserData: vi.fn(),
						reloadUserData: vi.fn() as any
					}}
				>
					<ProfileAvatarChoice avatarUserId="@me:oriso.example" />
				</UserDataContext.Provider>
			</TenantHost>
		);
		// Before the tenant answers: the animals, so the stored motif reads as initials.
		expect(tile('Initialen').getAttribute('aria-checked')).toBe('true');

		// TenantProvider writes the mirror, then sets the tenant.
		const theming = { avatarSetCounsellors: 'geometry' };
		setActiveAvatarSets(theming as any);
		act(() => resolveTenant({ theming }));

		expect(tile('geometry-circle-1').getAttribute('aria-checked')).toBe(
			'true'
		);
	});
});
