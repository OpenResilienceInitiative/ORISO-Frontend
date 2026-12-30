import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { UserDataContext } from '../../globalState';
import { ConsultingTypesContext } from '../../globalState/provider/ConsultingTypesProvider';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import { SessionsDataContext } from '../../globalState/provider/SessionsDataProvider';
import { Profile } from './Profile';
import {
	activeCounsellorAvatarSet,
	setActiveAvatarSets
} from '../../utils/avatarSets';
import {
	avatarIdOfFile,
	counsellorMotifFilesOf
} from '../../utils/avatarChoice';
import {
	expectInsideOutline,
	expectSelectionRing
} from '../../../.storybook/outlineAssertions';

/**
 * #1540 / US#1240: the bounded avatar grid in General's existing data card, on the real
 * Profile page. The stage answers `PATCH /users/data` like the backend does
 * and hands the stored value back on reload, so a pick survives like in the app.
 */

const asker = {
	userId: 'storybook-asker',
	userName: 'elster_linden_1908',
	userRoles: ['user'],
	grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'],
	twoFactorAuth: { isEnabled: false, isActive: false },
	consultingTypes: {},
	agencies: []
};

const consultant = {
	userId: 'storybook-consultant',
	userName: 'counsellor.example',
	firstName: 'Kim',
	lastName: 'Beispiel',
	userRoles: ['consultant'],
	grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
	twoFactorAuth: { isEnabled: true, isActive: true, type: 'APP' },
	languages: ['de'],
	agencies: []
};

const StatefulStage = ({
	initial,
	children
}: {
	initial: Record<string, unknown>;
	children: React.ReactNode;
}) => {
	const [userData, setUserData] = useState(initial);
	const stored = useRef<Record<string, unknown>>({});

	useEffect(() => {
		const original = globalThis.fetch;
		globalThis.fetch = async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			// fetchData hands over a Request, so method and body live on it.
			const request = input instanceof Request ? input : null;
			const url = String(request ? request.url : input);
			const method = (
				init?.method ||
				request?.method ||
				'GET'
			).toUpperCase();
			if (/\/users\/data$/.test(url) && method === 'PATCH') {
				const body = init?.body ?? (await request?.clone().text());
				const patch = JSON.parse(String(body));
				// Standard omits kind and clears both fields; explicit INITIALS survives.
				stored.current = {
					...stored.current,
					...patch,
					avatarId: patch.avatarId || null,
					...(patch.avatarId === '' && !('avatarKind' in patch)
						? { avatarKind: null }
						: {})
				};
				return new Response('{}', {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				});
			}
			return original(input, init);
		};
		return () => {
			globalThis.fetch = original;
		};
	}, []);

	const reloadUserData = useCallback(() => {
		const next = { ...userData, ...stored.current };
		setUserData(next);
		return Promise.resolve(next);
	}, [userData]);
	const value = useMemo(
		() => ({ userData, reloadUserData, setUserData }),
		[userData, reloadUserData]
	);

	return (
		<UserDataContext.Provider value={value as never}>
			<ConsultingTypesContext.Provider
				value={{ consultingTypes: [], setConsultingTypes: () => {} }}
			>
				<SessionsDataContext.Provider
					value={{ sessions: [], ready: true, dispatch: () => {} }}
				>
					<ModalProvider>{children}</ModalProvider>
				</SessionsDataContext.Provider>
			</ConsultingTypesContext.Provider>
		</UserDataContext.Provider>
	);
};

const withStage =
	(userData: Record<string, unknown>) => (Story: React.ComponentType) => (
		<StatefulStage initial={userData}>
			<Story />
		</StatefulStage>
	);

const ProfilePage = () => (
	<div className="app" style={{ minHeight: '100dvh' }}>
		<Routes>
			<Route path="/profile/*" element={<Profile />} />
		</Routes>
	</div>
);

const meta = {
	title: 'Pages/Profile avatar choice',
	component: ProfilePage,
	parameters: {
		layout: 'fullscreen',
		router: { initialPath: '/profile/allgemeines' }
	}
} satisfies Meta<typeof ProfilePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const desktop1440 = { viewport: { value: 'desktop1440' } };
const phone390 = { viewport: { value: 'phone390' } };
const profileHeaderAvatar =
	'.profile__icon--avatar [data-testid="counsellor-avatar"]';

/**
 * Starts on the person's default tile — `Standard` (derived animal) for an
 * advice seeker, `Initialen` for a counsellor who never chose (Frank,
 * 2026-12-01) — then picks `name` and checks it stays picked.
 */
const pickAndKeep = async (
	canvasElement: HTMLElement,
	name: string,
	start = 'Standard'
) => {
	const canvas = within(canvasElement);
	const row = await canvas.findByRole('radiogroup', { name: 'Ihr Bild' });
	await expect(row.closest('[data-testid="profile-card"]')).not.toBeNull();
	await expect(canvasElement.querySelector('.avatarPicker--row')).toBeNull();
	await expect(within(row).getAllByRole('radio')[0]).toHaveAccessibleName(
		start
	);
	await expect(
		within(row).getByRole('radio', { name: start })
	).toHaveAttribute('aria-checked', 'true');
	within(row).getByRole('radio', { name: start }).focus();
	await userEvent.keyboard('{ArrowRight}');
	await expect(document.activeElement).toBe(
		within(row).getAllByRole('radio')[1]
	);
	await userEvent.click(within(row).getByRole('radio', { name }));
	await waitFor(() => {
		expect(row).not.toHaveAttribute('aria-busy', 'true');
		expect(within(row).getByRole('radio', { name })).toHaveAttribute(
			'aria-checked',
			'true'
		);
	});
};

export const AdviceSeeker1440: Story = {
	decorators: [withStage(asker)],
	globals: desktop1440,
	play: ({ canvasElement }) => pickAndKeep(canvasElement, 'fox')
};

/**
 * Never chose (Frank, 2026-12-01): initials in the header and as the
 * selected first tile; no derived-animal "Standard" tile for counsellors.
 */
export const Counsellor1440: Story = {
	decorators: [withStage({ ...consultant, firstName: 'Kim Maria' })],
	globals: desktop1440,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole('radiogroup', { name: 'Ihr Bild' });
		await expect(
			canvasElement.querySelector(profileHeaderAvatar)?.textContent
		).toBe('KB');
		await expect(
			canvas.queryByRole('radio', { name: 'Standard' })
		).toBeNull();
		await pickAndKeep(canvasElement, 'owl', 'Initialen');
		await waitFor(() =>
			expect(
				canvasElement
					.querySelector(profileHeaderAvatar)
					?.getAttribute('data-avatar-kind')
			).toBe('ICON')
		);
	}
};

/** A stored motif is preselected and unchanged; initials replace it again. */
export const CounsellorWithMotif1440: Story = {
	decorators: [
		withStage({ ...consultant, avatarKind: 'ICON', avatarId: 'owl' })
	],
	globals: desktop1440,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = await canvas.findByRole('radiogroup', { name: 'Ihr Bild' });
		await expect(
			within(row).getByRole('radio', { name: 'owl' })
		).toHaveAttribute('aria-checked', 'true');
		await expect(
			canvasElement
				.querySelector(profileHeaderAvatar)
				?.getAttribute('data-avatar-id')
		).toBe('owl');
		await userEvent.click(
			within(row).getByRole('radio', { name: 'Initialen' })
		);
		await waitFor(() => {
			expect(
				within(row).getByRole('radio', { name: 'Initialen' })
			).toHaveAttribute('aria-checked', 'true');
			expect(
				canvasElement.querySelector(profileHeaderAvatar)?.textContent
			).toBe('KB');
		});
	}
};

/**
 * Sets the admin-chosen counsellor set for one story and resets it on
 * unmount, so an aborted play cannot leak the set into the next story.
 */
const WithCounsellorSet = ({
	set,
	children
}: {
	set: 'geometry' | 'persons' | 'initials';
	children: React.ReactNode;
}) => {
	setActiveAvatarSets({ avatarSetCounsellors: set });
	useEffect(() => () => setActiveAvatarSets(undefined), []);
	return <>{children}</>;
};

/**
 * ORISO-Admin#1527: the admin chose Geometrie for counsellors. The picker
 * offers only geometry; the stored owl is outside the set, so the counsellor
 * shows initials until they pick again.
 */
export const CounsellorGeometrySet1440: Story = {
	decorators: [
		withStage({ ...consultant, avatarKind: 'ICON', avatarId: 'owl' }),
		(Story) => (
			<WithCounsellorSet set="geometry">
				<Story />
			</WithCounsellorSet>
		)
	],
	globals: desktop1440,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = await canvas.findByRole('radiogroup', { name: 'Ihr Bild' });
		await expect(
			within(row).queryByRole('radio', { name: 'owl' })
		).toBeNull();
		const initials = within(row).getByRole('radio', { name: 'Initialen' });
		await expect(initials).toHaveAttribute('aria-checked', 'true');
		await expect(
			within(row).getByRole('radio', { name: 'geometry-circle-1' })
		).toBeVisible();
		await waitFor(() => expectSelectionRing(initials, 'rest'));
		initials.focus();
		await waitFor(() => expectSelectionRing(initials, 'focused'));
	}
};

/** Sets the admin-chosen set for advice seekers for one story. */
const WithAskerSet = ({
	set,
	children
}: {
	set: 'geometry' | 'persons';
	children: React.ReactNode;
}) => {
	setActiveAvatarSets({ avatarSetAskers: set });
	useEffect(() => () => setActiveAvatarSets(undefined), []);
	return <>{children}</>;
};

/**
 * ORISO-Admin#1527, slice 5: the admin chose Personen for advice seekers.
 * The picker offers persons, the stored person is selected, and the animal
 * "Standard" tile is gone, because this person already picked.
 */
const askerPersonsSet = (viewport: string): Story => ({
	decorators: [
		withStage({ ...asker, avatarId: 'person-1089458' }),
		(Story) => (
			<WithAskerSet set="persons">
				<Story />
			</WithAskerSet>
		)
	],
	globals: { viewport: { value: viewport } },
	parameters: { router: { initialPath: '/profile/allgemeines/privat' } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = await canvas.findByRole('radiogroup', { name: 'Ihr Bild' });
		await expect(
			within(row).getByRole('radio', { name: 'person-1089458' })
		).toHaveAttribute('aria-checked', 'true');
		await expect(
			within(row).queryByRole('radio', { name: 'fox' })
		).toBeNull();
		await expect(
			within(row).queryByRole('radio', { name: 'Standard' })
		).toBeNull();
	}
});

export const AdviceSeekerPersonsSet390 = askerPersonsSet('phone390');
export const AdviceSeekerPersonsSet834 = askerPersonsSet('tablet834');

export const AdviceSeeker390: Story = {
	decorators: [withStage(asker)],
	globals: phone390,
	parameters: { router: { initialPath: '/profile/allgemeines/privat' } },
	play: ({ canvasElement }) => pickAndKeep(canvasElement, 'fox')
};

export const AdviceSeeker834: Story = {
	decorators: [withStage(asker)],
	globals: { viewport: { value: 'tablet834' } },
	parameters: { router: { initialPath: '/profile/allgemeines/privat' } },
	play: ({ canvasElement }) => pickAndKeep(canvasElement, 'fox')
};

export const Counsellor390: Story = {
	decorators: [withStage(consultant)],
	globals: phone390,
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: ({ canvasElement }) => pickAndKeep(canvasElement, 'owl', 'Initialen')
};

export const Counsellor834: Story = {
	decorators: [withStage(consultant)],
	globals: { viewport: { value: 'tablet834' } },
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: ({ canvasElement }) => pickAndKeep(canvasElement, 'owl', 'Initialen')
};

export const CounsellorEnglishStress: Story = {
	decorators: [
		withStage({
			...consultant,
			displayName: 'Alexandra Charlotte Beispiel-Mustermann',
			avatarKind: 'ICON',
			avatarId: 'owl'
		})
	],
	globals: { ...desktop1440, locale: 'en' }
};

/*
 * Kontaktdaten redesign (Frank, 2 Dec 2026): a fluid avatar grid in a
 * bounded scroll box, the contact link explained and copyable, and the QR
 * code in an M3 dialog. The link's own name sits right under the link.
 */
const lastCounsellorMotif = avatarIdOfFile(
	counsellorMotifFilesOf(activeCounsellorAvatarSet()).at(-1) ?? 'owl.svg'
);

const avatarGrid = (canvasElement: HTMLElement) =>
	within(canvasElement).findByRole('radiogroup', { name: 'Ihr Bild' });

/**
 * The grid fills the card: no column-sized gap on the right, even spacing,
 * and the box is no taller than four rows (it scrolls for the rest).
 */
const expectFluidGrid = async (grid: HTMLElement) => {
	const tiles = within(grid).getAllByRole('radio');
	const box = grid.getBoundingClientRect();
	const firstRowTop = tiles[0].getBoundingClientRect().top;
	const firstRow = tiles.filter(
		(tile) => Math.abs(tile.getBoundingClientRect().top - firstRowTop) < 1
	);
	const lastInRow = firstRow.at(-1)!.getBoundingClientRect();
	const columnWidth = box.width / firstRow.length;
	await expect(box.right - lastInRow.right).toBeLessThan(columnWidth);
	const gaps = firstRow
		.slice(1)
		.map(
			(tile, i) =>
				tile.getBoundingClientRect().left -
				firstRow[i].getBoundingClientRect().right
		);
	await expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1.5);
	await expect(grid.scrollHeight).toBeGreaterThan(grid.clientHeight);
	await expect(getComputedStyle(grid).overflowY).toBe('auto');
	return firstRow.length;
};

/** Fluid: many columns on a wide card, fewer but tidy on a phone. */
export const CounsellorGridFluid1440Dark: Story = {
	decorators: [
		withStage({ ...consultant, avatarKind: 'ICON', avatarId: 'owl' })
	],
	globals: { ...desktop1440, scheme: 'dark' },
	play: async ({ canvasElement }) => {
		const grid = await avatarGrid(canvasElement);
		await waitFor(async () =>
			expect(await expectFluidGrid(grid)).toBeGreaterThanOrEqual(8)
		);
	}
};

export const CounsellorGridFluid390Dark: Story = {
	decorators: [
		withStage({ ...consultant, avatarKind: 'ICON', avatarId: 'owl' })
	],
	globals: { ...phone390, scheme: 'dark' },
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: async ({ canvasElement }) => {
		const grid = await avatarGrid(canvasElement);
		await waitFor(async () =>
			expect(await expectFluidGrid(grid)).toBeGreaterThanOrEqual(4)
		);
	}
};

/**
 * A pick at the end of a long set starts in view inside the grid's own box,
 * ring intact, without scrolling the page; Down moves one row.
 */
export const CounsellorLastMotifInView834: Story = {
	decorators: [
		withStage({
			...consultant,
			avatarKind: 'ICON',
			avatarId: lastCounsellorMotif
		})
	],
	globals: { viewport: { value: 'tablet834' } },
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: async ({ canvasElement }) => {
		const grid = await avatarGrid(canvasElement);
		const picked = within(grid).getByRole('radio', {
			name: lastCounsellorMotif
		});
		await expect(picked).toHaveAttribute('aria-checked', 'true');
		await waitFor(() => expect(grid.scrollTop).toBeGreaterThan(0));
		await expectInsideOutline(grid, picked);
		await waitFor(() => expectSelectionRing(picked, 'rest'));
		picked.focus();
		await waitFor(() => expectSelectionRing(picked, 'focused'));
		await expectInsideOutline(grid, picked);

		await expect(picked).toHaveAttribute('tabindex', '0');
	}
};

/** Down moves one visual row in the fluid grid, Up comes back. */
export const CounsellorGridArrowRows834: Story = {
	decorators: [
		withStage({ ...consultant, avatarKind: 'ICON', avatarId: 'owl' })
	],
	globals: { viewport: { value: 'tablet834' } },
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: async ({ canvasElement }) => {
		const grid = await avatarGrid(canvasElement);
		const tiles = within(grid).getAllByRole('radio');
		tiles[1].focus();
		const columns = getComputedStyle(grid)
			.gridTemplateColumns.trim()
			.split(/\s+/).length;
		await expect(columns).toBeGreaterThan(4);
		await userEvent.keyboard('{ArrowDown}');
		await expect(document.activeElement).toBe(tiles[1 + columns]);
		await userEvent.keyboard('{ArrowUp}');
		await expect(document.activeElement).toBe(tiles[1]);
	}
};

const contactLink = (canvasElement: HTMLElement) =>
	within(canvasElement).findByTestId('personal-registration-link');

/** The link explained in one line, copyable, with its name right below. */
export const CounsellorContactLink1440: Story = {
	decorators: [
		withStage({
			...consultant,
			publicSlug: 'kim-beispiel',
			publicSlugStatus: 'ACTIVE'
		})
	],
	globals: desktop1440,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const field = await contactLink(canvasElement);
		await expect(
			canvas.getByText(/registrieren sich direkt bei Ihnen/)
		).toBeVisible();
		await expect(
			within(field).getByTestId('copy-link-field-url').textContent
		).toMatch(/\/registration\?cid=kim-beispiel$/);
		await expect(canvas.getByTestId('publicSlug-row')).toHaveTextContent(
			'kim-beispiel'
		);
		// One link: no second raw URL and no info tooltip around it.
		await expect(canvas.queryAllByText(/registration\?cid=/)).toHaveLength(
			1
		);
		await userEvent.click(
			within(field).getByRole('button', {
				name: 'Kontakt-Link in Zwischenablage kopieren'
			})
		);
		await waitFor(() =>
			expect(
				within(field).getByRole('button', { name: 'Kopiert' })
			).toBeVisible()
		);
	}
};

/** A requested name waits for approval; the link keeps its id until then. */
export const CounsellorContactLinkPending834Dark: Story = {
	decorators: [
		withStage({
			...consultant,
			pendingPublicSlug: 'kim-beispiel',
			publicSlugStatus: 'PENDING'
		})
	],
	globals: { viewport: { value: 'tablet834' }, scheme: 'dark' },
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: async ({ canvasElement }) => {
		const field = await contactLink(canvasElement);
		await expect(
			within(field).getByTestId('copy-link-field-url').textContent
		).toMatch(/cid=storybook-consultant$/);
		await expect(
			within(canvasElement).getByTestId('publicSlug-status')
		).toHaveTextContent('Bis dahin gilt der Link oben.');
	}
};

const openQrDialog = async (canvasElement: HTMLElement) => {
	const field = await contactLink(canvasElement);
	await userEvent.click(
		within(field).getByRole('button', { name: 'QR-Code' })
	);
	const dialog = await within(document.body).findByRole('dialog', {
		name: 'QR-Code zu Ihrem Kontakt-Link'
	});
	const image = await within(dialog).findByRole('img', {
		name: 'QR-Code zu Ihrem Kontakt-Link'
	});
	await waitFor(() => expect(image).toBeVisible());
	return dialog;
};

/** QR code with explanation, PNG download, print and copy. */
export const CounsellorQrDialog1440Dark: Story = {
	decorators: [withStage(consultant)],
	globals: { ...desktop1440, scheme: 'dark' },
	play: async ({ canvasElement }) => {
		const dialog = await openQrDialog(canvasElement);
		await expect(
			within(dialog).getByRole('link', { name: 'Als PNG herunterladen' })
		).toHaveAttribute('download', 'qr-code-kontaktlink.png');
		await expect(
			within(dialog).getByRole('button', { name: 'Drucken' })
		).toBeEnabled();
		await expect(
			within(dialog).getByTestId('copy-link-field-url').textContent
		).toMatch(/cid=storybook-consultant$/);
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Fertig' })
		);
		await waitFor(() =>
			expect(within(document.body).queryByRole('dialog')).toBeNull()
		);
	}
};

/** On a phone the dialog is the M3 full-screen sheet. */
export const CounsellorQrDialog390: Story = {
	decorators: [withStage(consultant)],
	globals: phone390,
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: async ({ canvasElement }) => {
		const dialog = await openQrDialog(canvasElement);
		await expect(
			dialog
				.closest('.m3Dialog')
				?.classList.contains('m3Dialog--fullScreen')
		).toBe(true);
	}
};

/**
 * #2734: one "Öffentliches Profil" card — display name, picture and contact
 * link — instead of three. A long display name wraps on a phone; editing it
 * happens in place.
 */
export const CounsellorPublicProfile390Dark: Story = {
	decorators: [
		withStage({
			...consultant,
			displayName: 'Alexandra Charlotte Beispiel-Mustermann',
			publicSlug: 'kim-beispiel',
			publicSlugStatus: 'APPROVED'
		})
	],
	globals: { ...phone390, scheme: 'dark' },
	parameters: { router: { initialPath: '/profile/allgemeines/oeffentlich' } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const appearance = await canvas.findByRole('region', {
			name: 'So sehen Ratsuchende Sie'
		});
		const card = appearance.closest<HTMLElement>(
			'[data-testid="profile-card"]'
		)!;
		await expect(
			within(card).getByRole('heading', { name: 'Öffentliches Profil' })
		).toBeVisible();
		await expect(
			within(card).getByRole('region', {
				name: 'So finden Ratsuchende Sie'
			})
		).toBeVisible();
		await expect(
			within(appearance).getByRole('radiogroup', { name: 'Ihr Bild' })
		).toBeVisible();
		await expect(
			within(appearance).getByTestId('displayName-row')
		).toHaveTextContent('Alexandra Charlotte Beispiel-Mustermann');
		await expect(card.scrollWidth).toBeLessThanOrEqual(
			card.clientWidth + 1
		);
		await userEvent.click(
			within(appearance).getByRole('button', {
				name: 'Anzeigename ändern'
			})
		);
		await expect(within(appearance).getByRole('textbox')).toBeEnabled();
		await userEvent.click(
			within(appearance).getByRole('button', { name: 'Abbrechen' })
		);
	}
};

export const CounsellorPublicProfile1440Light: Story = {
	...CounsellorPublicProfile390Dark,
	globals: desktop1440,
	parameters: {}
};
