import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PersonalDisplayControls } from '../../features/personal-display/PersonalDisplayEntry';
import { DEFAULT_DISPLAY } from '../../features/personal-display/preferences';
import i18n from '../../i18n';
import { NavigationStoryShell } from './NavigationStoryShell';
import {
	expectContentUnderFloatingNav,
	expectNavInFlow
} from '../../../.storybook/floatingNavContract';
import './navigationSidebarStory.styles.scss';

const APP_ORISO_CHAT_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=316-17725&t=XHH5HQNmA8DUWl2U-0';
const ORISO_M3_FIGMA_URL =
	'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=60853-24182&p=f&t=ieIskw4Lz5hlc7iM-0';
const M3_NAV_BAR_CLIENT_FIGMA_URL =
	'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=61212-3707&m=dev';
const M3_NAV_BAR_CONSULTANT_FIGMA_URL =
	'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=61212-3732&m=dev';
const M3_NAV_BAR_LIVE_CHAT_FIGMA_URL =
	'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=61216-2651&m=dev';

function RuntimeNavigationRail({
	role,
	layout = 'desktop',
	railHeightPx,
	fullMobileShell = false,
	liveChatViaSidebar = true,
	hasAssignedConsultant = false,
	languageOptions,
	languageViaSidebar,
	tenantSettings,
	detail
}: {
	role: 'consultant' | 'asker';
	layout?: 'desktop' | 'mobile';
	/** Profile preference "Live Chat über Menü Leiste aktivieren". */
	liveChatViaSidebar?: boolean;
	hasAssignedConsultant?: boolean;
	languageOptions?: string[];
	/** "Sprache in der Menüleiste"; left out = pinned. */
	languageViaSidebar?: boolean | null;
	/** Desktop only: force a short rail to exercise vertical scroll + pinned logout */
	railHeightPx?: number;
	/** Exercise the production mobile shell and its version overlay. */
	fullMobileShell?: boolean;
	/** Träger settings for the story tenant. */
	tenantSettings?: Record<string, unknown>;
	/**
	 * FE#2927: the sessions zone's detail pane beside the list. `empty` is
	 * the inactive pane Anfragen and Gespräche always keep (off-screen on a
	 * phone, with the `.session--empty` placeholder); `chat` is a chat card
	 * on screen.
	 */
	detail?: 'empty' | 'chat';
}) {
	const [logoutClicked, setLogoutClicked] = useState(false);
	const [displayPreferences, setDisplayPreferences] =
		useState(DEFAULT_DISPLAY);
	const isDesktop = layout === 'desktop';
	const desktopHeight = railHeightPx ?? 860;

	return (
		<NavigationStoryShell
			role={role}
			liveChatViaSidebar={liveChatViaSidebar}
			hasAssignedConsultant={hasAssignedConsultant}
			languageOptions={languageOptions}
			languageViaSidebar={languageViaSidebar}
			tenantSettings={tenantSettings}
			onLogout={() => setLogoutClicked(true)}
			// FE#1134: both roles; NavigationBar shows it while the profile
			// pins it ("Anzeige in der Menüleiste", on by default).
			displayEntry={
				<PersonalDisplayControls
					preferences={displayPreferences}
					onChange={setDisplayPreferences}
				/>
			}
			className="navigationSidebarStory"
			data-logout-clicked={logoutClicked}
			style={
				{
					'--storybook-navigation-direction': isDesktop
						? 'row'
						: 'column',
					'--storybook-navigation-width': isDesktop
						? '5.3125rem'
						: '100%',
					'--storybook-navigation-max-width':
						isDesktop || fullMobileShell ? 'none' : '375px',
					'--storybook-navigation-height': isDesktop
						? `${desktopHeight}px`
						: fullMobileShell
							? '100vh'
							: '76px',
					'--storybook-navigation-min-height': isDesktop
						? railHeightPx
							? `${railHeightPx}px`
							: '720px'
						: '0',
					'--storybook-navigation-mobile-height': fullMobileShell
						? '100vh'
						: '76px',
					'--storybook-navigation-menu-height': fullMobileShell
						? 'auto'
						: '100%'
				} as React.CSSProperties
			}
		>
			{fullMobileShell && (
				<div
					className="navigationSidebarStory__content"
					// Keyboard users can scroll the list too.
					tabIndex={0}
					role="region"
					aria-label="Inhalt"
				>
					<h1>
						{i18n.t(
							role === 'consultant'
								? 'navigation.consultant.sessions.nav'
								: 'navigation.asker.sessions.large'
						)}
					</h1>
					{/* #2744: rows scroll under the frosted bar. */}
					{Array.from({ length: 14 }, (_, index) => (
						<div
							key={index}
							className="navigationSidebarStory__row"
							data-tone={index % 3}
						>
							<span aria-hidden />
							<p>
								Gespräch {index + 1}
								<br />
								<small>
									Letzte Nachricht vor {index + 2} Min.
								</small>
							</p>
						</div>
					))}
				</div>
			)}
			{detail === 'empty' && (
				// As in SessionsZone: the detail pane, pushed off-screen on a
				// small screen, holding the empty placeholder.
				<div
					className="contentWrapper__detail contentWrapper__detail--smallInactive"
					style={{ display: 'none' }}
				>
					<div className="session session--empty" />
				</div>
			)}
			{detail === 'chat' && <div className="session" />}
		</NavigationStoryShell>
	);
}

const meta = {
	title: 'Components/Layout/NavigationSidebar',
	component: RuntimeNavigationRail,
	tags: ['autodocs'],
	args: {
		role: 'consultant' as const,
		layout: 'desktop' as const
	},
	globals: { backgrounds: { value: 'gray' } },
	parameters: {
		layout: 'fullscreen',
		router: {
			initialPath: '/sessions/consultant/sessionView/session/3363'
		},
		design: [
			{
				type: 'figma',
				name: 'App.Oriso consultant rail',
				url: APP_ORISO_CHAT_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'Design System M3 ORISO',
				url: ORISO_M3_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'M3 nav bar (client)',
				url: M3_NAV_BAR_CLIENT_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'M3 nav bar (consultant)',
				url: M3_NAV_BAR_CONSULTANT_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'M3 nav bar (live chat)',
				url: M3_NAV_BAR_LIVE_CHAT_FIGMA_URL
			}
		],
		docs: {
			description: {
				component:
					'Runtime Storybook target for the shared `NavigationBar` (asker + consultant). Desktop: top routes scroll vertically; logout/actions stay pinned. Below 900px, including narrow Docs canvases, the menu becomes a full-width horizontal bar. Mobile: primary routes and the Display entry (pinned by default for both roles, FE#1134) stay in view. More opens profile, remaining routes and account actions.'
			}
		}
	}
} satisfies Meta<typeof RuntimeNavigationRail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RuntimeConsultantRail: Story = {
	args: {
		role: 'consultant',
		layout: 'desktop'
	},
	play: async ({ canvasElement }) => {
		const storyShell = canvasElement.querySelector(
			'.navigationSidebarStory'
		);
		const activeSessionsLink = canvasElement.querySelector(
			'a[href="/sessions/consultant/sessionView"]'
		);
		await expect(activeSessionsLink).not.toBeNull();
		await expect(activeSessionsLink).toHaveClass(
			'navigation__item--active'
		);
		// The original CI case renders the first-visit profile badge. Its
		// navigation owner, not a nameless span, must announce the count.
		await waitFor(() => {
			const badge = canvasElement.querySelector(
				'.navigation__item__count'
			);
			expect(badge).not.toBeNull();
			expect(badge).toHaveTextContent('1');
			expect(badge).toHaveAttribute('aria-hidden', 'true');
			expect(badge).not.toHaveAttribute('aria-label');
			const owner = badge?.closest('a');
			expect(owner).toHaveAttribute('href', '/profile');
			expect(owner).not.toHaveAttribute('role');
			expect(owner).toHaveAccessibleName(
				`${i18n.t('navigation.myProfile')}, ${i18n.t('sessionList.rail.unreadCount', { count: 1 })}`
			);
		});

		const logoutAction = canvasElement.querySelector(
			'.navigation__item--nav-logout'
		);
		await expect(logoutAction).not.toBeNull();

		const navigationRail = canvasElement.querySelector(
			'.navigation__wrapper--figma-consultant'
		);
		await expect(navigationRail).not.toBeNull();

		const bottomActions = canvasElement.querySelector(
			'.navigation__item__bottom'
		);
		await expect(bottomActions).not.toBeNull();

		await expect(
			getComputedStyle(bottomActions as Element).flexDirection
		).toBe('column');

		const railBounds = (navigationRail as Element).getBoundingClientRect();
		const logoutBounds = (
			logoutAction as HTMLElement
		).getBoundingClientRect();
		await expect(logoutBounds.left).toBeGreaterThanOrEqual(railBounds.left);
		await expect(logoutBounds.right).toBeLessThanOrEqual(railBounds.right);

		await userEvent.click(logoutAction as HTMLElement);
		await expect(storyShell).toHaveAttribute('data-logout-clicked', 'true');
	}
};

/** Extent of the painted glyph (not the svg box) in CSS px. */
const glyphExtent = (svg: SVGSVGElement) => {
	let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
	svg.querySelectorAll('path, circle, rect, ellipse, polygon').forEach(
		(shape) => {
			if (shape.closest('mask, defs, clipPath')) return;
			const r = shape.getBoundingClientRect();
			if (!r.width && !r.height) return;
			[x0, y0] = [Math.min(x0, r.left), Math.min(y0, r.top)];
			[x1, y1] = [Math.max(x1, r.right), Math.max(y1, r.bottom)];
		}
	);
	return { width: x1 - x0, height: y1 - y0 };
};

/**
 * One optical size for every rail icon (Frank, 2026-12-01: "Gespräch" too
 * big, "Mein Profil" too small). On the desktop rail square glyphs are
 * 24 px; the profile circle needs ~1.1x a square to read equally large.
 * Every glyph's longer side stays within 22–28 px (it was 21–32 px).
 */
export const RailIconOpticalSize: Story = {
	args: {
		role: 'consultant',
		layout: 'desktop'
	},
	play: async ({ canvasElement }) => {
		const extents = await waitFor(() => {
			const links = Array.from(
				canvasElement.querySelectorAll<HTMLAnchorElement>(
					'.navigation__item__top a[href]'
				)
			);
			const measured = links.flatMap((link) => {
				const svg = link.querySelector<SVGSVGElement>(
					'.navigation__icon__single'
				);
				if (!svg || link.closest('.navigation__item--nav-tile'))
					return [];
				return [
					{ href: link.getAttribute('href'), ...glyphExtent(svg) }
				];
			});
			expect(measured.length).toBeGreaterThanOrEqual(4);
			return measured;
		});
		const off = extents.filter(({ width, height }) => {
			const longer = Math.max(width, height);
			return longer < 22 || longer > 28;
		});
		await expect(off).toEqual([]);
		const profile = extents.find(({ href }) => href === '/profile');
		const chat = extents.find(
			({ href }) => href === '/sessions/consultant/sessionView'
		);
		const square = extents.find(
			({ href }) => href === '/sessions/consultant/sessionPreview'
		);
		// The profile circle reads at least as large as a square icon, the
		// chat bubble no larger than the profile circle.
		await expect(profile!.width).toBeGreaterThan(square!.width * 1.05);
		await expect(Math.max(chat!.width, chat!.height)).toBeLessThanOrEqual(
			profile!.width
		);
	}
};

/**
 * *19 (Frank, 2026-11-17): "Meine Direktlinks" moved into the calendar
 * list, so the clock entry is gone even while a medium is allowed.
 */
export const DirectLinksOneMediumAllowed: Story = {
	name: 'Direct links: no clock entry, the links live in the calendar',
	args: {
		role: 'consultant',
		layout: 'desktop',
		tenantSettings: {
			featureDirectInviteChatEnabled: false,
			featureDirectInviteAudioEnabled: false,
			featureDirectInviteVideoEnabled: true
		}
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('a[href="/booking/events"]')
			).not.toBeNull()
		);
		await expect(
			canvasElement.querySelector('a[href="/direct-links"]')
		).toBeNull();
	}
};

/** #1894: with all three media off the clock entry is gone. */
export const DirectLinksAllMediaOff: Story = {
	name: 'Direct links: no clock entry when direct invitation is off',
	args: {
		role: 'consultant',
		layout: 'desktop',
		tenantSettings: {
			featureDirectInviteChatEnabled: false,
			featureDirectInviteAudioEnabled: false,
			featureDirectInviteVideoEnabled: false
		}
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'a[href="/sessions/consultant/sessionView"]'
				)
			).not.toBeNull()
		);
		await expect(
			canvasElement.querySelector('a[href="/direct-links"]')
		).toBeNull();
	}
};

export const RuntimeConsultantRailShort: Story = {
	args: {
		role: 'consultant',
		layout: 'desktop',
		railHeightPx: 420
	},
	play: async ({ canvasElement }) => {
		const topGroup = canvasElement.querySelector('.navigation__item__top');
		const logoutAction = canvasElement.querySelector(
			'.navigation__item--nav-logout'
		);
		await expect(topGroup).not.toBeNull();
		await expect(logoutAction).not.toBeNull();

		const topStyles = window.getComputedStyle(topGroup as Element);
		await expect(topStyles.overflowY).toBe('auto');

		const logoutRect = (
			logoutAction as HTMLElement
		).getBoundingClientRect();
		const shell = canvasElement.querySelector(
			'.navigationSidebarStory'
		) as HTMLElement;
		const shellRect = shell.getBoundingClientRect();
		// Logout stays inside the visible shell (pinned), not scrolled away.
		await expect(logoutRect.bottom).toBeLessThanOrEqual(
			shellRect.bottom + 1
		);
		await expect(logoutRect.top).toBeGreaterThanOrEqual(shellRect.top - 1);
	}
};

/** Top-to-bottom order of the items at the foot of the desktop rail. */
const railFootOrder = (canvasElement: HTMLElement) => {
	const named: [string, string][] = [
		['Live-Chat', '.navigation__item--liveChatToggle'],
		['Sprache', '.navigation__item__language'],
		['Mehr', '.navigation__railMore'],
		['Anzeige', '.personalDisplayEntry--navigation'],
		['Abmelden', '.navigation__item--nav-logout']
	];
	const bottom = canvasElement.querySelector('.navigation__item__bottom')!;
	return named
		.map(
			([name, selector]) =>
				[name, bottom.querySelector(selector)] as const
		)
		.filter(([, element]) => element)
		.sort(([, a], [, b]) =>
			a!.compareDocumentPosition(b!) & Node.DOCUMENT_POSITION_FOLLOWING
				? -1
				: 1
		)
		.map(([name]) => name);
};

/**
 * Frank, 2026-12-04: "Abmelden" is the lowest item, "Anzeige" right above
 * it, above them the optional items (Sprache, Live-Chat), each switched on
 * or off in My Profile.
 */
export const RuntimeConsultantRailFootOrder: Story = {
	name: 'Consultant rail — foot order: Live-Chat, Sprache, Anzeige, Abmelden',
	args: { role: 'consultant', layout: 'desktop' },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Live-Chat',
				'Sprache',
				'Anzeige',
				'Abmelden'
			])
		);
		await expect(
			canvasElement.querySelector('.navigation__railMore')
		).toBeNull();
	}
};

export const RuntimeAskerRailFootOrder: Story = {
	name: 'Asker rail — foot order: Sprache, Anzeige, Abmelden',
	args: { role: 'asker', layout: 'desktop' },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Sprache',
				'Anzeige',
				'Abmelden'
			])
		);
	}
};

/** "Sprache in der Menüleiste" switched off in My Profile. */
export const RuntimeConsultantRailWithoutLanguage: Story = {
	name: 'Consultant rail — Sprache unpinned in the profile',
	args: { role: 'consultant', layout: 'desktop', languageViaSidebar: false },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Live-Chat',
				'Anzeige',
				'Abmelden'
			])
		);
	}
};

/**
 * A rail too short for everything: Live-Chat and Sprache move into "Mehr";
 * "Anzeige" and "Abmelden" stay, and nothing above has to scroll for them.
 */
export const RuntimeConsultantRailShortMore: Story = {
	name: 'Consultant rail, short — Live-Chat and Sprache under "Mehr"',
	args: { role: 'consultant', layout: 'desktop', railHeightPx: 640 },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Mehr',
				'Anzeige',
				'Abmelden'
			])
		);
		const shell = canvasElement
			.querySelector('.navigationSidebarStory')!
			.getBoundingClientRect();
		const logout = canvasElement
			.querySelector('.navigation__item--nav-logout')!
			.getBoundingClientRect();
		await expect(logout.bottom).toBeLessThanOrEqual(shell.bottom + 1);

		await userEvent.click(
			within(canvasElement).getByRole('button', { name: 'Mehr' })
		);
		const menu = await within(canvasElement.ownerDocument.body).findByRole(
			'dialog',
			{ name: 'Mehr' }
		);
		await waitFor(() =>
			expect(
				menu.querySelector('.navigation__item--liveChatToggle')
			).not.toBeNull()
		);
		await expect(
			menu.querySelector('.navigation__item__language')
		).not.toBeNull();
	}
};

/** Tall again: the items come back from "Mehr" into the rail. */
export const RuntimeConsultantRailTallNoMore: Story = {
	name: 'Consultant rail, tall — no "Mehr"',
	args: { role: 'consultant', layout: 'desktop', railHeightPx: 1100 },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Live-Chat',
				'Sprache',
				'Anzeige',
				'Abmelden'
			])
		);
	}
};

/** Sets the story rail's height on the same, already mounted rail. */
const resizeStoryRail = (canvasElement: HTMLElement, heightPx: number) => {
	const shell = canvasElement.querySelector<HTMLElement>(
		'.navigationSidebarStory'
	)!;
	shell.style.setProperty('--storybook-navigation-height', `${heightPx}px`);
	shell.style.setProperty(
		'--storybook-navigation-min-height',
		`${heightPx}px`
	);
};

/**
 * One rail, short then tall then short (CodeRabbit on FE#2923): the items
 * come back once there is room, and an earlier open "Mehr" does not reopen
 * by itself when they collapse again.
 */
export const RuntimeConsultantRailShortToTall: Story = {
	name: 'Consultant rail, short → tall → short on the same rail',
	args: { role: 'consultant', layout: 'desktop', railHeightPx: 640 },
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Mehr',
				'Anzeige',
				'Abmelden'
			])
		);
		await userEvent.click(
			within(canvasElement).getByRole('button', { name: 'Mehr' })
		);
		await page.findByRole('dialog', { name: 'Mehr' });

		resizeStoryRail(canvasElement, 1100);
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Live-Chat',
				'Sprache',
				'Anzeige',
				'Abmelden'
			])
		);
		await expect(page.queryByRole('dialog', { name: 'Mehr' })).toBeNull();

		resizeStoryRail(canvasElement, 640);
		await waitFor(() =>
			expect(railFootOrder(canvasElement)).toEqual([
				'Mehr',
				'Anzeige',
				'Abmelden'
			])
		);
		await expect(page.queryByRole('dialog', { name: 'Mehr' })).toBeNull();
	}
};

export const RuntimeAskerRail: Story = {
	args: {
		role: 'asker',
		layout: 'desktop'
	},
	parameters: {
		router: {
			initialPath: '/sessions/user/view/session/123'
		}
	}
};

/** An assigned advice seeker sees the calendar directly before Profile. */
export const RuntimeAskerRailWithAppointments: Story = {
	args: {
		role: 'asker',
		layout: 'desktop',
		hasAssignedConsultant: true
	},
	parameters: {
		router: {
			initialPath: '/sessions/user/view/session/123'
		}
	},
	play: async ({ canvasElement }) => {
		const links = Array.from(
			canvasElement.querySelectorAll<HTMLAnchorElement>('a[href]')
		).map((link) => link.getAttribute('href'));
		const calendar = links.indexOf('/booking/events');
		await expect(calendar).toBeGreaterThanOrEqual(0);
		await expect(links[calendar + 1]).toBe('/profile');
	}
};

export const RuntimeConsultantMobile: Story = {
	args: { role: 'consultant', layout: 'mobile', fullMobileShell: true },
	globals: {
		locale: 'de',
		viewport: { value: 'phone375', isRotated: false }
	},
	play: async ({ canvasElement }) => {
		const root = within(canvasElement);
		const bar = root.getByRole('navigation', { name: 'Navigation' });
		// #2744: counsellors find "Anzeige" under "Mehr", not in the bar.
		await expect(
			within(bar).queryByRole('button', { name: 'Anzeige' })
		).not.toBeInTheDocument();
		await userEvent.click(
			within(bar).getByRole('button', { name: 'Mehr' })
		);
		const dialog = within(
			await within(canvasElement.ownerDocument.body).findByRole(
				'dialog',
				{ name: 'Mehr' }
			)
		);
		await expect(
			dialog.getByRole('link', { name: /anfragen/i })
		).toHaveAttribute('href', '/sessions/consultant/sessionPreview');
		await expect(
			dialog.getByRole('link', { name: /gespräche|gespräch/i })
		).toHaveAttribute('href', '/sessions/consultant/sessionView');
		await expect(
			dialog.getByRole('link', { name: /mein profil/i })
		).toHaveAttribute('href', '/profile');
		await waitFor(() =>
			expect(
				dialog.getByRole('switch', { name: /live[- ]chat/i })
			).toBeVisible()
		);
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				within(bar).getByRole('button', { name: 'Mehr' })
			).toHaveFocus()
		);
	}
};

export const MobileMoreSevenLanguages: Story = {
	...RuntimeConsultantMobile,
	args: {
		...RuntimeConsultantMobile.args,
		languageOptions: ['de', 'en', 'fr', 'ru', 'tr', 'ti', 'uk']
	},
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(page.getByRole('button', { name: 'Mehr' }));
		const dialog = within(
			await page.findByRole('dialog', { name: 'Mehr' })
		);
		await userEvent.click(
			dialog.getByRole('button', { name: /Deutsch/, expanded: false })
		);
		await expect(
			dialog.getAllByRole('button', { pressed: true }).length
		).toBe(1);
	}
};

export const RuntimeConsultantMobileWithoutLiveChatPreference: Story = {
	...RuntimeConsultantMobile,
	args: { ...RuntimeConsultantMobile.args, liveChatViaSidebar: false },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole('button', { name: 'Mehr' })
		);
		const dialog = within(
			await within(canvasElement.ownerDocument.body).findByRole(
				'dialog',
				{ name: 'Mehr' }
			)
		);
		await waitFor(() =>
			expect(
				dialog.getByRole('link', { name: /mein profil/i })
			).toBeVisible()
		);
		await expect(
			dialog.queryByRole('switch', { name: /live[- ]chat/i })
		).not.toBeInTheDocument();
	}
};

export const RuntimeAskerMobile: Story = {
	args: { role: 'asker', layout: 'mobile', fullMobileShell: true },
	globals: {
		locale: 'de',
		viewport: { value: 'phone375', isRotated: false }
	},
	parameters: { router: { initialPath: '/sessions/user/view/session/123' } },
	play: async ({ canvasElement }) => {
		const bar = within(canvasElement).getByRole('navigation', {
			name: 'Navigation'
		});
		const display = within(bar).getByRole('button', { name: 'Anzeige' });
		await userEvent.click(display);
		const dialog = within(
			await within(canvasElement.ownerDocument.body).findByRole(
				'dialog',
				{ name: 'Anzeige' }
			)
		);
		await userEvent.click(dialog.getByRole('button', { name: 'Größer' }));
		await expect(
			dialog.getByRole('status', { name: 'Gewählte Textgröße' })
		).toHaveTextContent('150 %');
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(display).toHaveFocus());
	}
};

export const RuntimeConsultantMobile375Shell: Story = {
	...RuntimeConsultantMobile,
	play: async ({ canvasElement }) => {
		const nav = canvasElement.querySelector(
			'.navigation__wrapper'
		) as HTMLElement;
		const bar = nav.querySelector('.navigation__mobileBar') as HTMLElement;
		const navBounds = nav.getBoundingClientRect();
		await expect(window.innerWidth).toBe(375);
		await expect(bar.getBoundingClientRect().right).toBeLessThanOrEqual(
			navBounds.right + 1
		);
		await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth + 1);
		await userEvent.click(
			within(bar).getByRole('button', { name: 'Mehr' })
		);
		const dialog = await within(
			canvasElement.ownerDocument.body
		).findByRole('dialog', { name: 'Mehr' });
		// MUI fades the dialog in. At the very first frame its container is
		// still at opacity 0, so anything inside counts as invisible; act
		// only once the sheet is fully shown, as a user would.
		await waitFor(() =>
			expect(
				getComputedStyle(
					dialog.closest('.MuiDialog-container') ?? dialog
				).opacity
			).toBe('1')
		);
		const language = within(dialog).getByRole('button', {
			name: /Deutsch/,
			expanded: false
		});
		language.focus();
		await expect(language).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect(language).toHaveAttribute('aria-expanded', 'true');
		// The pills slide in one after another (#2744 motion).
		await waitFor(() =>
			expect(
				within(dialog).getByRole('button', { name: 'Englisch' })
			).toBeVisible()
		);
		await userEvent.tab();
		await userEvent.keyboard('{Escape}');
		await expect(language).toHaveFocus();
		await expect(language).toHaveAttribute('aria-expanded', 'false');
		const logout = dialog.querySelector(
			'.navigation__item--nav-logout'
		) as HTMLElement;
		logout.focus();
		await expect(logout).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect(
			canvasElement.querySelector('.navigationSidebarStory')
		).toHaveAttribute('data-logout-clicked', 'true');
	}
};

/** How often the badge's registered-enquiry request was answered. */
const answeredEnquiryFeeds = { registered: 0 };

/**
 * FE#1435: answers the two enquiry feeds the "Anfragen" badge reads with a
 * fixed total, installed during render (before the badge's first request)
 * and restored on unmount.
 */
const WithOpenEnquiries = ({
	total,
	children
}: {
	total: number;
	children: React.ReactNode;
}) => {
	const restore = useRef<(() => void) | null>(null);
	if (!restore.current) {
		answeredEnquiryFeeds.registered = 0;
		const originalFetch = globalThis.fetch;
		globalThis.fetch = async (input, init) => {
			const url =
				typeof input === 'string'
					? input
					: input instanceof URL
						? input.toString()
						: input.url;
			if (url.includes('/consultants/enquiries/registered')) {
				answeredEnquiryFeeds.registered += 1;
				return new Response(
					JSON.stringify({
						sessions: total ? [{}] : [],
						count: total ? 1 : 0,
						offset: 0,
						total
					}),
					{
						status: 200,
						headers: { 'content-type': 'application/json' }
					}
				);
			}
			if (url.includes('/consultants/enquiries/anonymous')) {
				return new Response(null, { status: 204 });
			}
			return originalFetch(input, init);
		};
		restore.current = () => {
			globalThis.fetch = originalFetch;
		};
	}
	useEffect(() => () => restore.current?.(), []);
	return <>{children}</>;
};

const expectEnquiryBadge = async (canvasElement: HTMLElement, count: number) =>
	waitFor(() => {
		const owner = canvasElement.querySelector(
			'a[href="/sessions/consultant/sessionPreview"]'
		);
		const badge = owner?.querySelector('.navigation__item__count');
		expect(badge).toHaveTextContent(String(count));
		expect(badge).toHaveAttribute('aria-hidden', 'true');
		expect(owner).toHaveAccessibleName(
			`${i18n.t('navigation.consultant.enquiries')}, ${i18n.t('sessionList.rail.openEnquiries', { count })}`
		);
	});

export const RuntimeConsultantRailOpenEnquiries: Story = {
	name: 'Runtime Consultant Rail — open enquiries (FE#1435)',
	args: { role: 'consultant', layout: 'desktop' },
	decorators: [
		(StoryComponent) => (
			<WithOpenEnquiries total={3}>
				<StoryComponent />
			</WithOpenEnquiries>
		)
	],
	play: async ({ canvasElement }) => {
		await expectEnquiryBadge(canvasElement, 3);
	}
};

export const RuntimeConsultantMobileOpenEnquiries: Story = {
	name: 'Runtime Consultant Mobile — open enquiries (FE#1435)',
	args: { role: 'consultant', layout: 'mobile' },
	globals: { viewport: { value: 'phone375', isRotated: false } },
	decorators: [
		(StoryComponent) => (
			<WithOpenEnquiries total={12}>
				<StoryComponent />
			</WithOpenEnquiries>
		)
	],
	play: async ({ canvasElement }) => {
		await expectEnquiryBadge(canvasElement, 12);
	}
};

export const RuntimeConsultantRailNoOpenEnquiries: Story = {
	name: 'Runtime Consultant Rail — nothing open (FE#1435)',
	args: { role: 'consultant', layout: 'desktop' },
	decorators: [
		(StoryComponent) => (
			<WithOpenEnquiries total={0}>
				<StoryComponent />
			</WithOpenEnquiries>
		)
	],
	play: async ({ canvasElement }) => {
		// The badge's own request came back with 0, then one task for the render.
		await waitFor(() =>
			expect(answeredEnquiryFeeds.registered).toBeGreaterThan(0)
		);
		await new Promise((resolve) => setTimeout(resolve, 0));
		await expect(
			canvasElement.querySelector(
				'a[href="/sessions/consultant/sessionPreview"] .navigation__item__count'
			)
		).toBeNull();
	}
};

/**
 * P0 2026-11-25 ("Anzeige-Button ist futsch"): the asker's "Anzeige" entry
 * follows the rail item recipe — icon slot above the label, both inside the
 * panel — instead of an outlined pill with a spilling label. Since
 * 2026-12-04 it sits right above "Abmelden", which stays the lowest item.
 */
const expectDisplayEntryInRail = async (canvasElement: HTMLElement) => {
	const entry = await waitFor(() => {
		const button = canvasElement.querySelector<HTMLElement>(
			'.navigation__item__bottom > .personalDisplayEntry--navigation button'
		);
		expect(button).not.toBeNull();
		return button as HTMLElement;
	});
	const rail = canvasElement
		.querySelector('.navigation__wrapper')!
		.getBoundingClientRect();
	const icon = entry
		.querySelector('.personalDisplayEntry__icon')!
		.getBoundingClientRect();
	const label = entry
		.querySelector('.personalDisplayEntry__label')!
		.getBoundingClientRect();
	const logoutSlot = canvasElement
		.querySelector('.navigation__icon-slot--logout')!
		.getBoundingClientRect();

	await expect(getComputedStyle(entry).borderTopWidth).toBe('0px');
	await expect(Math.round(icon.width)).toBe(Math.round(logoutSlot.width));
	await expect(Math.round(icon.left)).toBe(Math.round(logoutSlot.left));
	await expect(label.top).toBeGreaterThanOrEqual(icon.bottom);
	await expect(icon.left).toBeGreaterThanOrEqual(rail.left);
	await expect(icon.right).toBeLessThanOrEqual(rail.right);
	await expect(label.bottom).toBeLessThanOrEqual(rail.bottom);
	await expect(label.bottom).toBeLessThanOrEqual(logoutSlot.top);
};

export const RuntimeAskerRailDisplayEntry: Story = {
	name: 'Runtime asker rail — Anzeige entry inside the panel',
	args: { role: 'asker', layout: 'desktop' },
	parameters: {
		router: { initialPath: '/sessions/user/view/session/123' }
	},
	play: async ({ canvasElement }) => {
		await expectDisplayEntryInRail(canvasElement);
	}
};

export const RuntimeAskerRailDisplayEntryDark: Story = {
	...RuntimeAskerRailDisplayEntry,
	name: 'Runtime asker rail — Anzeige entry inside the panel, dark',
	globals: { scheme: 'dark', backgrounds: { value: 'dark' } }
};

/**
 * Profil → Anzeige → Textgröße 200 % (Frank, 1 Dec 2026: "Die Navigation ist
 * nicht groß genug"). Labels, icons and the rail itself grow with the text;
 * no label is cut and every item stays inside the rail.
 */
export const RuntimeConsultantRailAt200: Story = {
	name: 'Consultant rail at 200 % text size',
	args: { role: 'consultant', layout: 'desktop' },
	globals: { textSize: '200' },
	play: async ({ canvasElement }) => {
		const rail = canvasElement.querySelector<HTMLElement>(
			'.navigation__wrapper--figma-consultant'
		)!;
		await waitFor(() =>
			expect(rail.getBoundingClientRect().width).toBeCloseTo(170, 0)
		);
		const railBounds = rail.getBoundingClientRect();
		const labels = [
			...canvasElement.querySelectorAll<HTMLElement>(
				'.navigation__title--figma'
			)
		];
		await expect(labels.length).toBeGreaterThan(3);
		for (const label of labels) {
			await expect(getComputedStyle(label).fontSize).toBe('22px');
			const bounds = label.getBoundingClientRect();
			await expect(bounds.left).toBeGreaterThanOrEqual(railBounds.left);
			await expect(bounds.right).toBeLessThanOrEqual(railBounds.right);
		}
		const slot = canvasElement.querySelector<HTMLElement>(
			'.navigation__icon-slot'
		)!;
		await expect(slot.getBoundingClientRect().width).toBe(96);
	}
};

/**
 * #2744 checkpoint 7: the floating phone bar. A compact, centred, frosted
 * capsule without the grey outline; content scrolls beneath it. The chosen
 * item is outlined as a whole. Counsellors: Anfragen, Gespräche, Termine,
 * Mehr ("Anzeige" sits under "Mehr"). Advice seekers: conversations,
 * Anzeige, Mehr (the timeline sits under "Mehr").
 */
const expectFloatingBar = async (
	canvasElement: HTMLElement,
	highContrast = false
) => {
	const bar = canvasElement.querySelector(
		'.navigation__mobileBar'
	) as HTMLElement;
	const style = getComputedStyle(bar);
	const bounds = bar.getBoundingClientRect();
	// No grey band: the capsule has no border of its own. High contrast
	// trades the veil for an opaque surface with a real edge.
	await expect(style.borderTopWidth).toBe(highContrast ? '1px' : '0px');
	// Detached and compact: free space on both sides, centred.
	await expect(bounds.left).toBeGreaterThanOrEqual(24);
	await expect(
		Math.abs(bounds.left - (window.innerWidth - bounds.right))
	).toBeLessThanOrEqual(1);
	if (!highContrast) await expect(style.backdropFilter).toContain('blur');
	await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth + 1);
	// Content scrolls beneath the bar and can still reach its end.
	const content = canvasElement.querySelector(
		'.navigationSidebarStory__content'
	) as HTMLElement;
	await expect(content.getBoundingClientRect().bottom).toBeGreaterThan(
		bounds.bottom
	);
	content.scrollTop = content.scrollHeight;
	const rows = content.querySelectorAll('.navigationSidebarStory__row');
	const last = rows[rows.length - 1].getBoundingClientRect();
	await expect(last.bottom).toBeLessThanOrEqual(bounds.top);
	content.scrollTop = 0;
};

export const MobileBarFloatingConsultant: Story = {
	...RuntimeConsultantMobile,
	name: '#2744 phone bar — counsellor, frosted over content',
	globals: {
		locale: 'de',
		viewport: { value: 'phone390', isRotated: false }
	},
	play: async ({ canvasElement, globals }) => {
		await expectFloatingBar(canvasElement, globals.contrast === 'high');
		const bar = within(canvasElement).getByRole('navigation', {
			name: 'Navigation'
		});
		await expect(
			within(bar).queryByRole('button', { name: 'Anzeige' })
		).not.toBeInTheDocument();
		await expect(
			within(bar).queryByRole('link', { name: /zeitstrahl/i })
		).not.toBeInTheDocument();
		// The outlined item is the whole touch target, at least 44 px.
		const active = bar.querySelector(
			'.navigation__item--active'
		) as HTMLElement;
		const box = active.getBoundingClientRect();
		await expect(box.height).toBeGreaterThanOrEqual(44);
		await expect(box.width).toBeGreaterThanOrEqual(60);
		// Selected: a soft glass lens; high contrast trades it for a ring.
		if (globals.contrast === 'high') {
			await expect(getComputedStyle(active).boxShadow).toContain('inset');
		} else {
			await expect(getComputedStyle(active).backgroundColor).not.toBe(
				'rgba(0, 0, 0, 0)'
			);
		}
		await userEvent.click(
			within(bar).getByRole('button', { name: 'Mehr' })
		);
		const dialog = within(
			await within(canvasElement.ownerDocument.body).findByRole(
				'dialog',
				{ name: 'Mehr' }
			)
		);
		await waitFor(() =>
			expect(
				dialog.getByRole('button', { name: 'Anzeige' })
			).toBeVisible()
		);
		await expect(
			dialog.getByRole('link', { name: /zeitstrahl/i })
		).toBeVisible();
		await userEvent.keyboard('{Escape}');
	}
};

export const MobileBarFloatingConsultantDark: Story = {
	...MobileBarFloatingConsultant,
	name: '#2744 phone bar — counsellor, dark',
	globals: { ...MobileBarFloatingConsultant.globals, scheme: 'dark' }
};

export const MobileBarFloatingConsultantHighContrast: Story = {
	...MobileBarFloatingConsultant,
	name: '#2744 phone bar — counsellor, high contrast',
	globals: { ...MobileBarFloatingConsultant.globals, contrast: 'high' }
};

export const MobileBarFloatingAsker: Story = {
	...RuntimeAskerMobile,
	name: '#2744 phone bar — advice seeker, frosted over content',
	globals: {
		locale: 'de',
		viewport: { value: 'phone390', isRotated: false }
	},
	play: async ({ canvasElement }) => {
		await expectFloatingBar(canvasElement);
		const bar = within(canvasElement).getByRole('navigation', {
			name: 'Navigation'
		});
		await expect(
			within(bar).getByRole('button', { name: 'Anzeige' })
		).toBeVisible();
		await expect(
			within(bar).queryByRole('link', { name: /zeitstrahl/i })
		).not.toBeInTheDocument();
	}
};

/** #2744: "Mehr" offers what waits for the counsellor as one call to action. */
export const MobileMoreSmartAction: Story = {
	...MobileBarFloatingConsultant,
	name: '#2744 phone bar — "Mehr" with a call to action',
	decorators: [
		(StoryComponent) => (
			<WithOpenEnquiries total={3}>
				<StoryComponent />
			</WithOpenEnquiries>
		)
	],
	play: async ({ canvasElement }) => {
		const bar = within(canvasElement).getByRole('navigation', {
			name: 'Navigation'
		});
		await userEvent.click(
			within(bar).getByRole('button', { name: 'Mehr' })
		);
		const dialog = within(
			await within(canvasElement.ownerDocument.body).findByRole(
				'dialog',
				{ name: 'Mehr' }
			)
		);
		const action = await dialog.findByRole('link', {
			name: /Anfragen beantworten/
		});
		await expect(action).toHaveAttribute(
			'href',
			'/sessions/consultant/sessionPreview'
		);
		await expect(action).toHaveTextContent('3');
		await waitFor(() =>
			expect(
				dialog.getByText('Daten, Abwesenheit, Einstellungen')
			).toBeVisible()
		);
	}
};

/**
 * #2744: on a very short screen the "Mehr" card scrolls inside itself, and
 * the call to action stays pinned at its foot.
 */
export const MobileMoreShortScreen: Story = {
	...MobileMoreSmartAction,
	name: '#2744 phone bar — "Mehr" on a short screen scrolls inside',
	globals: {
		locale: 'de',
		viewport: { value: 'phone390Landscape', isRotated: false }
	},
	play: async ({ canvasElement }) => {
		const bar = within(canvasElement).getByRole('navigation', {
			name: 'Navigation'
		});
		await userEvent.click(
			within(bar).getByRole('button', { name: 'Mehr' })
		);
		const dialogElement = await within(
			canvasElement.ownerDocument.body
		).findByRole('dialog', { name: 'Mehr' });
		const dialog = within(dialogElement);
		const action = await dialog.findByRole('link', {
			name: /Anfragen beantworten/
		});
		const surface = action.closest('.m3Dialog__surface') as HTMLElement;
		const body = action.closest('.m3Dialog__body') as HTMLElement;
		await waitFor(() =>
			expect(body.scrollHeight).toBeGreaterThan(body.clientHeight)
		);
		const view = canvasElement.ownerDocument.defaultView as Window;
		await expect(
			surface.getBoundingClientRect().bottom
		).toBeLessThanOrEqual(view.innerHeight);
		await waitFor(() =>
			expect(action.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				surface.getBoundingClientRect().bottom
			)
		);
		body.scrollTop = body.scrollHeight;
		const logout = dialog.getByRole('button', { name: /Abmelden/ });
		await waitFor(() =>
			expect(logout.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				body.getBoundingClientRect().bottom
			)
		);
		body.scrollTop = 0;
	}
};

/**
 * FE#2927: Anfragen and Gespräche always render an empty detail pane beside
 * the list. That placeholder is no chat card, so the list still scrolls
 * under the floating bar on a phone and a tablet.
 */
export const MobileBarFloatsBesideEmptyDetail: Story = {
	...RuntimeConsultantMobile,
	name: 'FE#2927 phone bar — list scrolls under it beside the empty detail',
	args: { ...RuntimeConsultantMobile.args, detail: 'empty' },
	globals: {
		locale: 'de',
		viewport: { value: 'phone390', isRotated: false }
	},
	play: async ({ canvasElement }) => {
		await expectContentUnderFloatingNav(canvasElement);
	}
};

export const TabletBarFloatsBesideEmptyDetail: Story = {
	...MobileBarFloatsBesideEmptyDetail,
	name: 'FE#2927 tablet bar, dark — list scrolls under it beside the empty detail',
	globals: {
		locale: 'de',
		scheme: 'dark',
		viewport: { value: 'tablet820', isRotated: false }
	}
};

/** An open chat keeps the bar below its own composer (#2744). */
export const MobileBarStaysBelowOpenChat: Story = {
	...RuntimeConsultantMobile,
	name: 'FE#2927 phone bar — stays below an open chat card',
	args: { ...RuntimeConsultantMobile.args, detail: 'chat' },
	globals: {
		locale: 'de',
		viewport: { value: 'phone390', isRotated: false }
	},
	play: async ({ canvasElement }) => {
		await expectNavInFlow(canvasElement);
	}
};
