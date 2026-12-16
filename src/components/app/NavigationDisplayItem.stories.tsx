import * as React from 'react';
import { useLayoutEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PersonalDisplayControls } from '../../features/personal-display/PersonalDisplayEntry';
import { DisplayViaSidebarSetting } from '../../features/personal-display/DisplayViaSidebarSetting';
import { DEFAULT_DISPLAY } from '../../features/personal-display/preferences';
import { Locale } from '../profile/Locale';
import { NavigationStoryShell } from './NavigationStoryShell';
import './navigationSidebarStory.styles.scss';

/**
 * Every PATCH /users/data body the stage answered, oldest first. Reset when a
 * stage mounts, so each story reads only its own requests.
 */
const userDataPatches: Record<string, unknown>[] = [];

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'content-type': 'application/json' }
	});

/**
 * Answers `PATCH /users/data` like the UserService that knows
 * `displayViaSidebar`. Installed in a layout effect, before any click, and
 * restored on unmount.
 */
const useStubbedUserDataPatch = () => {
	useLayoutEffect(() => {
		userDataPatches.length = 0;
		const realFetch = window.fetch;
		window.fetch = (async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			const url = String(
				typeof input === 'string' || input instanceof URL
					? input
					: input.url
			);
			// fetchData passes a Request, so method and body live on it.
			const request = new Request(input, init);
			if (
				url.includes('/service/users/data') &&
				request.method === 'PATCH'
			) {
				userDataPatches.push(
					JSON.parse((await request.text()) || '{}')
				);
				return json({});
			}
			return realFetch(input as RequestInfo, init);
		}) as typeof window.fetch;
		return () => {
			window.fetch = realFetch;
		};
	}, []);
};

interface StageProps {
	role: 'consultant' | 'asker';
	layout: 'desktop' | 'mobile';
	/** Profile value from GET /users/data; left out = field absent. */
	displayViaSidebar?: boolean | null;
	/** Shows My Profile → Einstellungen → Anzeige next to the navigation. */
	withProfileSwitch?: boolean;
	/** Shows My Profile → Anzeige → Sprache with "Sprache in der Menüleiste". */
	withLanguageSwitch?: boolean;
}

/**
 * The production NavigationBar with the production "Anzeige" entry, as
 * `Routing.tsx` mounts it for both roles. Whether the entry is pinned is
 * decided inside NavigationBar from the profile (`displayViaSidebar`).
 */
function DisplayRailStage({
	role,
	layout,
	displayViaSidebar,
	withProfileSwitch = false,
	withLanguageSwitch = false
}: StageProps) {
	useStubbedUserDataPatch();
	const [preferences, setPreferences] = useState(DEFAULT_DISPLAY);
	const desktop = layout === 'desktop';

	return (
		<NavigationStoryShell
			role={role}
			displayViaSidebar={displayViaSidebar}
			onLogout={() => undefined}
			displayEntry={
				<PersonalDisplayControls
					preferences={preferences}
					onChange={setPreferences}
				/>
			}
			className="navigationSidebarStory"
			style={
				{
					'--storybook-navigation-direction': 'row',
					'--storybook-navigation-width': desktop
						? '5.3125rem'
						: '100%',
					'--storybook-navigation-max-width': 'none',
					'--storybook-navigation-height': desktop
						? '860px'
						: '100vh',
					'--storybook-navigation-min-height': desktop
						? '720px'
						: '0',
					'--storybook-navigation-mobile-height': '100vh',
					'--storybook-navigation-menu-height': desktop
						? '100%'
						: 'auto',
					...(desktop && (withProfileSwitch || withLanguageSwitch)
						? { width: 'auto', maxWidth: 'none' }
						: {})
				} as React.CSSProperties
			}
		>
			<div
				style={{
					order: desktop ? 2 : 0,
					flex: 1,
					minHeight: 0,
					minWidth: desktop ? 420 : 0,
					padding: 24,
					overflow: 'auto',
					background: 'var(--m3-surface, #fff)',
					color: 'var(--m3-on-surface, #1b1b1c)'
				}}
			>
				{withProfileSwitch && <DisplayViaSidebarSetting />}
				{withLanguageSwitch && <Locale />}
			</div>
		</NavigationStoryShell>
	);
}

const meta = {
	title: 'Components/Layout/NavigationSidebar/Anzeige in the rail',
	component: DisplayRailStage,
	args: { role: 'consultant', layout: 'desktop' },
	globals: { locale: 'de', backgrounds: { value: 'gray' } },
	parameters: {
		layout: 'fullscreen',
		router: {
			initialPath: '/sessions/consultant/sessionView/session/3363'
		},
		docs: {
			description: {
				component:
					'FE#1134: "Anzeige" (text size, scheme, contrast) pinned into the navigation for counsellors and askers, on by default. My Profile → Einstellungen → Anzeige → "Anzeige in der Menüleiste" unpins it (PATCH /users/data `{displayViaSidebar:false}`); null or a missing field from the backend counts as pinned. The rail item opens the same "Anzeige" dialog as before.'
			}
		}
	}
} satisfies Meta<typeof DisplayRailStage>;

export default meta;
type Story = StoryObj<typeof meta>;

const page = (canvasElement: HTMLElement) =>
	within(canvasElement.ownerDocument.body);

/** The pinned item is a real button that opens the existing dialog. */
const expectPinnedItemOpensDialog = async (canvasElement: HTMLElement) => {
	const item = await within(canvasElement).findByRole('button', {
		name: 'Anzeige'
	});
	await expect(item.tagName).toBe('BUTTON');
	await expect(item).toHaveAttribute('aria-haspopup', 'dialog');
	await expect(item).toHaveAttribute('aria-expanded', 'false');
	await userEvent.click(item);
	const dialog = within(
		await page(canvasElement).findByRole('dialog', { name: 'Anzeige' })
	);
	await expect(item).toHaveAttribute('aria-expanded', 'true');
	// The existing fields, not a fork: text size, scheme and contrast.
	await expect(
		dialog.getByRole('slider', { name: 'Textgröße' })
	).toBeInTheDocument();
	await expect(
		dialog.getByRole('radiogroup', { name: 'Farbschema' })
	).toBeInTheDocument();
	await expect(
		dialog.getByRole('radiogroup', { name: 'Kontrast' })
	).toBeInTheDocument();
	await userEvent.keyboard('{Escape}');
	await waitFor(() => expect(item).toHaveFocus());
	await expect(item).toHaveAttribute('aria-expanded', 'false');
};

const expectNoItem = async (canvasElement: HTMLElement) => {
	await expect(
		within(canvasElement).queryByRole('button', { name: 'Anzeige' })
	).not.toBeInTheDocument();
};

export const ConsultantDesktopPinned: Story = {
	name: 'Counsellor, desktop rail — pinned by default',
	play: async ({ canvasElement }) => {
		await expectPinnedItemOpensDialog(canvasElement);
	}
};

export const ConsultantDesktopPinnedDark: Story = {
	...ConsultantDesktopPinned,
	name: 'Counsellor, desktop rail — pinned, dark',
	globals: { scheme: 'dark', backgrounds: { value: 'dark' } }
};

export const AskerDesktopPinned: Story = {
	name: 'Advice seeker, desktop rail — pinned by default',
	args: { role: 'asker' },
	parameters: {
		router: { initialPath: '/sessions/user/view/session/123' }
	},
	play: async ({ canvasElement }) => {
		await expectPinnedItemOpensDialog(canvasElement);
	}
};

/** Mobile: the item sits in the bottom bar itself, before "Mehr". */
const expectInMobileBar = async (canvasElement: HTMLElement) => {
	const bar = within(canvasElement).getByRole('navigation', {
		name: 'Navigation'
	});
	await expect(
		within(bar).getByRole('button', { name: 'Anzeige' })
	).toBeVisible();
	const barElement = canvasElement.querySelector(
		'.navigation__mobileBar'
	) as HTMLElement;
	await expect(barElement.scrollWidth).toBeLessThanOrEqual(
		barElement.clientWidth + 1
	);
	await expectPinnedItemOpensDialog(canvasElement);
};

/** #2744: counsellors keep the bar to Anfragen, Gespräche, Termine; the
 * pinned item opens from "Mehr" instead. */
export const ConsultantMobilePinned: Story = {
	name: 'Counsellor, 390 px — pinned item under "Mehr"',
	args: { layout: 'mobile' },
	globals: { viewport: { value: 'phone390', isRotated: false } },
	play: async ({ canvasElement }) => {
		const bar = within(canvasElement).getByRole('navigation', {
			name: 'Navigation'
		});
		await expect(
			within(bar).queryByRole('button', { name: 'Anzeige' })
		).not.toBeInTheDocument();
		await userEvent.click(
			within(bar).getByRole('button', { name: 'Mehr' })
		);
		const more = within(
			await page(canvasElement).findByRole('dialog', { name: 'Mehr' })
		);
		await waitFor(() =>
			expect(more.getByRole('button', { name: 'Anzeige' })).toBeVisible()
		);
		await userEvent.click(more.getByRole('button', { name: 'Anzeige' }));
		await expect(
			await page(canvasElement).findByRole('dialog', { name: 'Anzeige' })
		).toBeInTheDocument();
		await userEvent.keyboard('{Escape}');
	}
};

export const AskerMobilePinned: Story = {
	name: 'Advice seeker, 390 px — pinned in the bottom bar',
	args: { role: 'asker', layout: 'mobile' },
	globals: { viewport: { value: 'phone390', isRotated: false } },
	parameters: {
		router: { initialPath: '/sessions/user/view/session/123' }
	},
	play: async ({ canvasElement }) => {
		await expectInMobileBar(canvasElement);
	}
};

export const Unpinned: Story = {
	name: 'Unpinned in the profile — no item in the rail',
	args: { displayViaSidebar: false },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole('link', {
			name: /mein profil/i
		});
		await expectNoItem(canvasElement);
	}
};

export const UnpinnedMobile: Story = {
	name: 'Unpinned in the profile, 390 px — no item in the bar',
	args: { role: 'asker', layout: 'mobile', displayViaSidebar: false },
	globals: { viewport: { value: 'phone390', isRotated: false } },
	parameters: {
		router: { initialPath: '/sessions/user/view/session/123' }
	},
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole('button', { name: 'Mehr' });
		await expectNoItem(canvasElement);
	}
};

export const NullFromBackend: Story = {
	name: 'Backend sends null — counts as pinned',
	args: { displayViaSidebar: null },
	play: async ({ canvasElement }) => {
		await expectPinnedItemOpensDialog(canvasElement);
	}
};

const switchOffAndOn = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const pin = await canvas.findByRole('switch', {
		name: 'Anzeige in der Menüleiste'
	});
	await expect(pin).toBeChecked();
	await expect(
		canvas.getByRole('button', { name: 'Anzeige' })
	).toBeInTheDocument();

	await userEvent.click(pin);
	await waitFor(() => expect(pin).not.toBeChecked());
	await expectNoItem(canvasElement);
	await waitFor(() =>
		expect(userDataPatches).toEqual([{ displayViaSidebar: false }])
	);

	await userEvent.click(pin);
	await waitFor(() => expect(pin).toBeChecked());
	await expect(
		canvas.getByRole('button', { name: 'Anzeige' })
	).toBeInTheDocument();
	await waitFor(() =>
		expect(userDataPatches).toEqual([
			{ displayViaSidebar: false },
			{ displayViaSidebar: true }
		])
	);
};

export const ProfileSwitchConsultant: Story = {
	name: 'Profile switch "Anzeige in der Menüleiste" — counsellor',
	args: { withProfileSwitch: true },
	play: async ({ canvasElement }) => {
		await switchOffAndOn(canvasElement);
	}
};

export const ProfileSwitchAsker: Story = {
	name: 'Profile switch "Anzeige in der Menüleiste" — advice seeker',
	args: { role: 'asker', withProfileSwitch: true },
	parameters: {
		router: { initialPath: '/sessions/user/view/session/123' }
	},
	play: async ({ canvasElement }) => {
		await switchOffAndOn(canvasElement);
	}
};

/** Shown off, for the evidence: the state after unpinning. */
export const ProfileSwitchOff: Story = {
	name: 'Profile switch off — rail without the item',
	args: { withProfileSwitch: true, displayViaSidebar: false },
	play: async ({ canvasElement }) => {
		const pin = await within(canvasElement).findByRole('switch', {
			name: 'Anzeige in der Menüleiste'
		});
		await expect(pin).not.toBeChecked();
		await expectNoItem(canvasElement);
	}
};

/**
 * "Sprache in der Menüleiste" (Frank, 2026-12-04): the language item is
 * optional like "Anzeige", on by default, saved as `languageViaSidebar`.
 */
const languageItem = (canvasElement: HTMLElement) =>
	canvasElement.querySelector(
		'.navigation__item__bottom .navigation__item__language'
	);

export const LanguageSwitchConsultant: Story = {
	name: 'Profile switch "Sprache in der Menüleiste" — counsellor',
	args: { withLanguageSwitch: true },
	play: async ({ canvasElement }) => {
		const pin = await within(canvasElement).findByRole('switch', {
			name: 'Sprache in der Menüleiste'
		});
		await expect(pin).toBeChecked();
		await expect(languageItem(canvasElement)).not.toBeNull();

		await userEvent.click(pin);
		await waitFor(() => expect(pin).not.toBeChecked());
		await waitFor(() => expect(languageItem(canvasElement)).toBeNull());
		await waitFor(() =>
			expect(userDataPatches).toEqual([{ languageViaSidebar: false }])
		);

		await userEvent.click(pin);
		await waitFor(() => expect(pin).toBeChecked());
		await waitFor(() => expect(languageItem(canvasElement)).not.toBeNull());
		await waitFor(() =>
			expect(userDataPatches).toEqual([
				{ languageViaSidebar: false },
				{ languageViaSidebar: true }
			])
		);
	}
};

export const LanguageSwitchAsker: Story = {
	...LanguageSwitchConsultant,
	name: 'Profile switch "Sprache in der Menüleiste" — advice seeker',
	args: { role: 'asker', withLanguageSwitch: true },
	parameters: {
		router: { initialPath: '/sessions/user/view/session/123' }
	}
};
