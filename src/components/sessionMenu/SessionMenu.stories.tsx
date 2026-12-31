import * as React from 'react';
import { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { SessionMenu } from './SessionMenu';
import { MenuVerticalIcon } from '../../resources/img/icons';
import { APP_ORISO_FIGMA_URL } from '../storybookDesignLinks';
import { ChatStageProviders } from '../chatStage/__storybook__/ChatStageProviders';
import {
	stageRoute,
	stageSession
} from '../chatStage/__storybook__/chatStageFixtures';
import { phone390Globals } from '../message/messageStoryShell';
import {
	SupervisionPanelContext,
	type SupervisionPanelContextValue
} from '../supervisionPanel/SupervisionPanelContext';
import {
	CHAT_MENU_SHORTCUT_LETTERS,
	chatMenuModifiers
} from '../../features/keyboard-shortcuts/constants/chatMenuBindings';
import { isReservedBinding } from '../../features/keyboard-shortcuts/constants/reserved';
import { AUTHORITIES, ModalProvider, UserDataContext } from '../../globalState';
import { counsellorUserData } from '../chatStage/__storybook__/chatStageFixtures';
import type { UserDataInterface } from '../../globalState/interfaces';
import {
	LegalLinksContext,
	type TProvidedLegalLink
} from '../../globalState/provider/LegalLinksProvider';
import { ConsentFetchFixture } from '../aiImageConsent/__storybook__/consentFetchFixture';
import './sessionMenu.styles.scss';

const hasUserInitiatedStopOrLeaveRequest = {
	current: false
};

const meta = {
	title: 'Organisms/SessionMenu',
	component: SessionMenu,
	tags: ['autodocs', 'needs-data'],
	parameters: {
		design: {
			type: 'figma',
			url: APP_ORISO_FIGMA_URL
		},
		docs: {
			description: {
				component:
					'Session header flyout menu with archive/delete, group-chat actions, legal links and (consultant) video/audio call buttons. ' +
					'The trigger keeps the same size when opened, with a 2px `--m3-primary-container` highlight.'
			}
		}
	}
} satisfies Meta<typeof SessionMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

const stageFrame = (Story: React.ComponentType) => (
	<div style={{ position: 'relative', padding: 24, minHeight: 520 }}>
		<Story />
	</div>
);

/* Plain labels, like the app's configured links: Datenschutz and Impressum
   are the footer line of the card (Variant A, Frank, 2 Dec 2026). */
const storyLegalLinks: TProvidedLegalLink[] = [
	{
		label: 'Datenschutzerklärung',
		registration: true,
		getUrl: () => 'https://oriso.example/datenschutz'
	} as TProvidedLegalLink,
	{
		label: 'Impressum',
		registration: true,
		getUrl: () => 'https://oriso.example/impressum'
	} as TProvidedLegalLink
];

const withLegalLinks = (children: React.ReactNode) => (
	<LegalLinksContext.Provider value={storyLegalLinks}>
		{children}
	</LegalLinksContext.Provider>
);

const withStage = (Story: React.ComponentType) => (
	<ChatStageProviders>{withLegalLinks(stageFrame(Story))}</ChatStageProviders>
);

// The menu reads the session and router; the stage provides them (#1338).
export const Default: Story = {
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	decorators: [withStage],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	}
};

/** Stable trigger geometry in closed and open states. */
function MenuTriggerShapeDemo() {
	const [expanded, setExpanded] = useState(false);
	return (
		<div
			style={{
				display: 'flex',
				gap: 24,
				alignItems: 'center',
				padding: 24,
				background: '#eae7e8'
			}}
		>
			<button
				type="button"
				className="sessionMenu__icon sessionMenu__icon--desktop"
				aria-expanded={false}
				aria-label="Menu closed"
				style={{ display: 'inline-flex' }}
			>
				<MenuVerticalIcon />
			</button>
			<button
				type="button"
				className="sessionMenu__icon sessionMenu__icon--desktop"
				aria-expanded={expanded}
				aria-label="Menu open toggle"
				style={{ display: 'inline-flex' }}
				onClick={() => setExpanded((v) => !v)}
			>
				<MenuVerticalIcon />
			</button>
			<span style={{ fontSize: 12, color: '#4C555F' }}>
				Stable 44×44 · click the right trigger to toggle its open state
			</span>
		</div>
	);
}

export const MenuTriggerShape: Story = {
	tags: ['autodocs', '!needs-data'],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	render: () => <MenuTriggerShapeDemo />
};

export const AnonymousMobileActions: Story = {
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	decorators: [withStage],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: false,
		showMobileEndAnonymousChatAction: true,
		onMobileEndAnonymousChatAction: () => {}
	}
};

/*
 * ---------------------------------------------------------------------------
 * D8 (Frank, 05.09.2026): on the phone the audio/video call buttons leave the
 * header row and become rows of THIS menu, because the conversation title
 * needs the width. `SessionMenu.tsx` got the `callsInMenu` prop for it, but
 * this story file was never touched — until 07.09. the decision was only
 * checked two levels away, in `Templates/ConsultantSessionStage` "(e)".
 * `grep -rn "callsInMenu" src --include='*.stories.tsx'` had zero hits.
 * ---------------------------------------------------------------------------
 */

const openTheKebab = async (canvasElement: HTMLElement) => {
	// Click the trigger a person can see: the other one is display:none, and a
	// menu whose trigger is hidden closes on the next resize.
	const trigger = await waitFor(() => {
		const visible = Array.from(
			canvasElement.querySelectorAll<HTMLButtonElement>(
				'.sessionMenu__icon'
			)
		).find((button) => button.getClientRects().length > 0);
		expect(visible).toBeTruthy();
		return visible!;
	});
	await userEvent.click(trigger);
	// The flyout is portalled to <body>, outside the canvas.
	await waitFor(() =>
		expect(
			document.querySelector('.sessionMenu__content--open')
		).not.toBeNull()
	);
	return document.querySelector<HTMLElement>('.sessionMenu__content--open')!;
};

const withGroupStage = (Story: React.ComponentType) => (
	<ChatStageProviders activeSession={{ ...stageSession(), isGroup: true }}>
		{stageFrame(Story)}
	</ChatStageProviders>
);

const withSupervisionStage = (Story: React.ComponentType) => (
	<ChatStageProviders>
		<SupervisionPanelContext.Provider
			value={{
				visible: true,
				available: true,
				isExpanded: false,
				unreadCount: 0,
				expand: () => {}
			}}
		>
			{stageFrame(Story)}
		</SupervisionPanelContext.Provider>
	</ChatStageProviders>
);

/** D8 off (desktop): the calls are the header's own button group. */
export const CallsInTheHeader: Story = {
	name: 'Calls in the header row (desktop, D8 off)',
	tags: ['autodocs', '!needs-data'],
	parameters: {
		router: { initialPath: stageRoute }
	},
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	decorators: [withStage],
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.sessionMenu__icon--desktop')
			).not.toBeNull()
		);
		// The buttons sit in the header row …
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="session-header-video-call-buttons"]'
				)
			).not.toBeNull()
		);
		// … and NOT in the menu.
		const flyout = await openTheKebab(canvasElement);
		await expect(
			flyout.querySelector('[data-cy="session-menu-start-video-call"]')
		).toBeNull();
		await expect(
			flyout.querySelector('[data-cy="session-menu-start-call"]')
		).toBeNull();
	}
};

/**
 * D8 on (phone): the header button group is gone and the two calls are rows
 * of the menu — real `<button>`s with the visible title as their name
 * (review v10), same feature gates as the header buttons.
 */
export const CallsInTheKebabMenu: Story = {
	name: 'Calls in the kebab menu (phone, D8)',
	tags: ['autodocs', '!needs-data'],
	globals: phone390Globals,
	parameters: {
		router: { initialPath: stageRoute }
	},
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true,
		callsInMenu: true
	},
	decorators: [withStage],
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.sessionMenu__icon--desktop')
			).not.toBeNull()
		);
		// The header's button group is gone …
		await expect(
			canvasElement.querySelector('.sessionMenu__videoCallButtons')
		).toBeNull();
		// … and the two calls are rows of the menu.
		const flyout = await openTheKebab(canvasElement);
		const video = flyout.querySelector<HTMLElement>(
			'[data-cy="session-menu-start-video-call"]'
		)!;
		const audio = flyout.querySelector<HTMLElement>(
			'[data-cy="session-menu-start-call"]'
		)!;
		await expect(video).not.toBeNull();
		await expect(audio).not.toBeNull();
		for (const row of [video, audio]) {
			// Real controls, not `div onClick` (review v10).
			await expect(row.tagName).toBe('BUTTON');
			await expect((row as HTMLButtonElement).type).toBe('button');
			await expect(row.tabIndex).toBe(0);
			await expect(row.textContent?.trim().length).toBeGreaterThan(0);
			await waitFor(() => {
				row.focus();
				expect(document.activeElement).toBe(row);
			});
		}
		await expect(
			video.querySelector('[data-icon-id="ui-icon:modality-video:base"]')
		).not.toBeNull();
		await expect(
			audio.querySelector(
				'[data-icon-id="ui-icon:timeline-add-call:base"]'
			)
		).not.toBeNull();

		const rowNamed = (label: string) =>
			Array.from(
				flyout.querySelectorAll<HTMLElement>(
					'.sessionMenu__item.chatMenuDropdown__item'
				)
			).find((row) => row.textContent?.includes(label));
		await expect(
			rowNamed('Ratsuchendenprofil')?.querySelector(
				'[data-icon-id="sidebar-icon:profil:outline"]'
			)
		).not.toBeNull();
		await expect(
			rowNamed('Benachrichtigungen einstellen')?.querySelector(
				'[data-icon-id="ui-icon:notification-settings:base"]'
			)
		).not.toBeNull();
		// Variant A (Frank, 2 Dec 2026): hidden, not greyed out, while the
		// advice request is switched off.
		await expect(rowNamed('Rat einholen')).toBeUndefined();
		await expect(
			rowNamed('Archivieren')?.querySelector(
				'[data-icon-id="sidebar-icon:inbox:outline"]'
			)
		).not.toBeNull();
		await expect(
			rowNamed('Löschen')?.querySelector(
				'[data-icon-id="ui-icon:trash:base"]'
			)
		).not.toBeNull();
	}
};

/** Group menus must not expose the one-to-one advice action. */
export const GroupOmitsOneToOneAdvice: Story = {
	name: 'Group — no one-to-one advice row',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	decorators: [withGroupStage],
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		await expect(
			flyout.querySelector('[data-cy="session-menu-request-advice"]')
		).toBeNull();
		await expect(
			flyout.querySelector('[data-icon-id="ui-icon:persons-two:base"]')
		).toBeNull();
	}
};

/** The parallel supervision row uses the catalogued supervision glyph. */
export const SupervisionUsesCatalogIcon: Story = {
	name: 'Supervision — catalog icon',
	tags: ['autodocs', '!needs-data'],
	parameters: {
		router: { initialPath: stageRoute }
	},
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	decorators: [withSupervisionStage],
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		const supervision = flyout.querySelector<HTMLElement>(
			'[data-cy="session-menu-supervision-panel"]'
		)!;
		await expect(supervision).not.toBeNull();
		await expect(
			supervision.querySelector(
				'[data-icon-id="ui-icon:supervision-nocirc:400"]'
			)
		).not.toBeNull();
		// #2228: hovering the row says what it opens.
		const hint = supervision.getAttribute('title') ?? '';
		await expect(hint).toMatch(/feedback/i);
		await expect(hint).not.toContain('supervision.panel');
	}
};

/** A supervisor never starts a call from the side room — no rows either way. */
export const SupervisorHasNoCalls: Story = {
	name: 'Supervisor — no call rows (D8 gate)',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true,
		callsInMenu: true,
		isSupervisor: true
	},
	decorators: [withStage],
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		await expect(
			flyout.querySelector('[data-cy="session-menu-start-video-call"]')
		).toBeNull();
		await expect(
			flyout.querySelector('[data-cy="session-menu-start-call"]')
		).toBeNull();
		await expect(
			canvasElement.querySelector('.sessionMenu__videoCallButtons')
		).toBeNull();
	}
};

/**
 * FE#2250: the owning counsellor of a 1:1 chat finds "Beratung übergeben"
 * directly below "Weitere Beratung empfehlen". It opens the same handover
 * dialog as the profile button (pinned by SessionMenu.caseHandover.test.tsx).
 */
export const CaseHandoverBelowRecommend: Story = {
	name: 'Owner — Beratung übergeben below the recommendation',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	decorators: [withStage],
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		const rows = Array.from(
			flyout.querySelectorAll<HTMLElement>(
				'.sessionMenu__item.chatMenuDropdown__item'
			)
		);
		const recommendAt = rows.findIndex(
			(row) =>
				row.dataset.cy === 'session-menu-recommend-further-counselling'
		);
		await expect(recommendAt).toBeGreaterThanOrEqual(0);
		await expect(rows[recommendAt + 1]?.dataset.cy).toBe(
			'session-menu-case-handover'
		);
		await expect(rows[recommendAt + 1]?.textContent).toContain(
			'Beratung übergeben'
		);
	}
};

const askerUserData = {
	...counsellorUserData,
	userId: 'asker-storybook',
	userName: 'sonnenblume',
	displayName: '',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
	userRoles: ['USER']
} as unknown as UserDataInterface;

const askerUserDataValue = {
	userData: askerUserData,
	setUserData: () => {},
	reloadUserData: async () => askerUserData
};

/** The stage, seen by the advice seeker of the conversation. */
const withAskerStage = (Story: React.ComponentType) => (
	<ChatStageProviders>
		<UserDataContext.Provider value={askerUserDataValue}>
			{stageFrame(Story)}
		</UserDataContext.Provider>
	</ChatStageProviders>
);

/** Tomorrow, 15:00–16:00: always upcoming, whatever day the story runs. */
const tomorrowAt = (hour: number) => {
	const date = new Date();
	date.setDate(date.getDate() + 1);
	date.setHours(hour, 0, 0, 0);
	return date.toISOString();
};

/**
 * Only counsellors start calls (product owner, 17 Nov 2026). The advice
 * seeker sees the same video and audio buttons, but a click opens the
 * conversation's next appointment instead of a call. The appointment read is
 * served by a fixture.
 */
export const AdviceSeekerCallButtonsShowAppointment: Story = {
	name: 'Advice seeker — call buttons show the appointment',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: false
	},
	decorators: [withAskerStage],
	beforeEach: () => {
		const originalFetch = globalThis.fetch;
		const fixture: typeof fetch = async (input, init) => {
			const url = new URL(new Request(input, init).url);
			if (/\/users\/sessions\/-?\d+\/appointments$/.test(url.pathname)) {
				return Response.json([
					{
						id: 'storybook-appointment',
						sessionId: 1,
						startTime: tomorrowAt(15),
						endTime: tomorrowAt(16),
						status: 'SCHEDULED',
						kind: 'VIDEO'
					}
				]);
			}
			return originalFetch(input, init);
		};
		globalThis.fetch = fixture;
		return () => {
			if (globalThis.fetch === fixture) globalThis.fetch = originalFetch;
		};
	},
	play: async ({ canvasElement }) => {
		const video = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLElement>(
				'[data-cy="session-header-start-video-call"]'
			);
			expect(button).not.toBeNull();
			return button!;
		});
		await userEvent.click(video);
		const card = await waitFor(() => {
			const found = document.querySelector<HTMLElement>(
				'[data-testid="asker-call-info-appointment"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		await expect(card.textContent).toMatch(/Videoanruf|Video call/);
	}
};

/**
 * FE#2974, ADR-049 D1/D3: a registered advice seeker deletes this chat from
 * the menu. No password: one confirmation that names the window the server
 * applies (GET /service/users/deletion-windows, served by a fixture here).
 */
export const AdviceSeekerDeletesChat: Story = {
	name: 'Advice seeker — "Chat löschen" names the read window (FE#2974)',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: false
	},
	decorators: [withAskerStage],
	beforeEach: () => {
		const originalFetch = globalThis.fetch;
		const fixture: typeof fetch = async (input, init) => {
			const url = new URL(new Request(input, init).url);
			if (url.pathname === '/service/users/deletion-windows') {
				return Response.json({
					sessionReadWindow: 'P14D',
					groupChatReadWindow: 'P14D'
				});
			}
			// A registered person has no temporary account.
			if (url.pathname === '/service/users/temporary-account') {
				return new Response(null, { status: 404 });
			}
			return originalFetch(input, init);
		};
		globalThis.fetch = fixture;
		return () => {
			if (globalThis.fetch === fixture) globalThis.fetch = originalFetch;
		};
	},
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		const row = flyout.querySelector<HTMLElement>(
			'[data-cy="session-menu-delete-chat"]'
		);
		await expect(row).not.toBeNull();
		await userEvent.click(row!);
		const dialog = await waitFor(() => {
			const found = document.querySelector<HTMLElement>(
				'[data-testid="delete-chat-dialog"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		await waitFor(() => expect(dialog.textContent).toMatch(/14/));
		await expect(dialog.querySelector('input[type="password"]')).toBeNull();
	}
};

/** A counsellor opens the team conversation from the existing More menu. */
export const TeamChatInMoreMenu: Story = {
	name: 'Team-Chat im Mehr-Menü',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	decorators: [withStage],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true,
		onOpenTeamChat: fn(),
		teamChatUnreadCount: 2
	},
	play: async ({ canvasElement, args }) => {
		const flyout = await openTheKebab(canvasElement);
		await expect(
			canvasElement.querySelector('.sessionMenu__teamUnread')
		).toHaveTextContent('2');
		const item = flyout.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat"]'
		);
		await expect(item).not.toBeNull();
		await userEvent.click(item!);
		await expect(args.onOpenTeamChat).toHaveBeenCalledTimes(1);
	}
};

/** FE#2491: the team chat of the enquiry is off — the row switches it on. */
export const TeamChatSwitchOn: Story = {
	name: 'Team-Chat — einschalten',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	decorators: [withStage],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true,
		onSwitchTeamChatOn: fn()
	},
	play: async ({ canvasElement, args }) => {
		const flyout = await openTheKebab(canvasElement);
		const item = flyout.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat-on"]'
		);
		await expect(item).not.toBeNull();
		await expect(
			flyout.querySelector('[data-cy="session-menu-team-chat-off"]')
		).toBeNull();
		await userEvent.click(item!);
		await expect(args.onSwitchTeamChatOn).toHaveBeenCalledTimes(1);
	}
};

/** FE#2491: the team chat is on — open it, or switch it off after a confirmation. */
export const TeamChatOnWithSwitchOff: Story = {
	name: 'Team-Chat — an, ausschalten mit Rückfrage',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true,
		onOpenTeamChat: fn(),
		onSwitchTeamChatOff: fn()
	},
	// The confirmation is the shared Overlay, which the app hosts in its
	// ModalProvider.
	decorators: [
		(Story) => (
			<ModalProvider>
				<Story />
				<div id="overlay" />
			</ModalProvider>
		),
		withStage
	],
	play: async ({ canvasElement, args }) => {
		const flyout = await openTheKebab(canvasElement);
		await expect(
			flyout.querySelector('[data-cy="session-menu-team-chat"]')
		).not.toBeNull();
		await userEvent.click(
			flyout.querySelector<HTMLButtonElement>(
				'[data-cy="session-menu-team-chat-off"]'
			)!
		);
		const doc = canvasElement.ownerDocument;
		await waitFor(() =>
			expect(doc.body.textContent).toMatch(
				/Team-Chat ausschalten\?|Switch off team chat\?/
			)
		);
		await expect(args.onSwitchTeamChatOff).not.toHaveBeenCalled();
	}
};

const withUnavailableSupervisionStage = (Story: React.ComponentType) => (
	<ChatStageProviders>
		<SupervisionPanelContext.Provider
			value={{
				visible: true,
				available: false,
				isExpanded: false,
				unreadCount: 0,
				expand: () => {}
			}}
		>
			{withLegalLinks(stageFrame(Story))}
		</SupervisionPanelContext.Provider>
	</ChatStageProviders>
);

const centreY = (element: Element) => {
	const box = element.getBoundingClientRect();
	return box.top + box.height / 2;
};

/**
 * Variant A (Frank, 2 Dec 2026): one flat list in three named sections —
 * "Mit der Person", "Kolleg:innen einbeziehen", "Dieser Chat" — with no
 * foldable group. "Rat einholen" and an unavailable Supervision row are
 * hidden, not greyed out. Archivieren is one line. Datenschutz and Impressum
 * are a quiet footer line of text links that open the legal text. Icons sit
 * centred on the title line.
 */
export const VariantASections: Story = {
	name: 'Variant A — three sections, legal footer',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	decorators: [withUnavailableSupervisionStage],
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		const labels = Array.from(
			flyout.querySelectorAll<HTMLElement>(
				'.chatMenuDropdown__labelledSection:not([hidden]) > .chatMenuDropdown__groupLabel'
			)
		);
		await expect(labels.map((label) => label.textContent)).toEqual([
			'Mit der Person',
			'Kolleg:innen einbeziehen',
			'Dieser Chat'
		]);
		// (the flyout fades in — wait for it)
		for (const label of labels)
			await waitFor(() => expect(label).toBeVisible());
		// No foldable group any more.
		await expect(flyout.querySelector('[aria-expanded]')).toBeNull();
		await expect(
			flyout.querySelector('.chatMenuDropdown__groupToggle')
		).toBeNull();
		// Hidden instead of greyed out.
		await expect(
			flyout.querySelector('[data-cy="session-menu-request-advice"]')
		).toBeNull();
		await expect(
			flyout.querySelector('[data-cy="session-menu-supervision-panel"]')
		).toBeNull();

		const rows = Array.from(
			flyout.querySelectorAll<HTMLElement>('.chatMenuDropdown__item')
		);
		// Archivieren: title only, one line.
		// (by title: on a desktop the row also shows its shortcut)
		const archive = rows.find(
			(row) =>
				row
					.querySelector('.chatMenuDropdown__itemTitle')
					?.textContent?.trim() === 'Archivieren'
		);
		await expect(archive).toBeDefined();
		await expect(
			archive!.querySelector('.chatMenuDropdown__itemDescription')
		).toBeNull();
		await expect(
			archive!
				.querySelector('.chatMenuDropdown__itemTitle')!
				.getClientRects().length
		).toBe(1);

		// Icons: centred on the title (within 1 px) — a one-line row centres
		// both, a row with a description keeps the icon on the title line.
		const withIcon = rows.filter(
			(row) =>
				row.querySelector('.chatMenuDropdown__itemIcon') &&
				row.querySelector('.chatMenuDropdown__itemTitle')
		);
		await expect(withIcon.length).toBeGreaterThan(3);
		for (const row of withIcon) {
			const icon = row.querySelector('.chatMenuDropdown__itemIcon')!;
			const title = row.querySelector('.chatMenuDropdown__itemTitle')!;
			await expect(
				Math.abs(centreY(icon) - centreY(title))
			).toBeLessThanOrEqual(1);
			if (!row.querySelector('.chatMenuDropdown__itemDescription')) {
				await expect(
					Math.abs(centreY(icon) - centreY(row))
				).toBeLessThanOrEqual(1);
			}
		}

		// Legal: a footer line of two text links, no icons, last in the card.
		const footer = flyout.querySelector<HTMLElement>(
			'[data-cy="session-menu-legal-footer"]'
		)!;
		await expect(footer).not.toBeNull();
		await expect(flyout.lastElementChild).toBe(footer);
		await expect(footer.querySelector('svg')).toBeNull();
		const links = Array.from(footer.querySelectorAll('button'));
		await expect(links.map((link) => link.textContent)).toEqual([
			'Datenschutz',
			'Impressum'
		]);
		await expect(
			rows.some((row) =>
				/Datenschutz|Impressum/.test(row.textContent ?? '')
			)
		).toBe(false);
		// The links open the legal text: the menu makes way for the modal.
		await userEvent.click(links[1]);
		await waitFor(() => expect(flyout.style.display).toBe('none'));
		await waitFor(() =>
			expect(document.body.textContent).toContain('Impressum')
		);
	}
};

/* ── Frank, 2 Dec 2026: Supervision & Teamberatung first, desktop shortcuts ── */

const supervisionSpies = {
	expand: fn(),
	collapse: fn()
};

const withSupportStage =
	(value: Partial<SupervisionPanelContextValue>) =>
	(Story: React.ComponentType) => (
		<ChatStageProviders>
			<SupervisionPanelContext.Provider
				value={{
					visible: true,
					available: true,
					isExpanded: false,
					unreadCount: 0,
					...supervisionSpies,
					...value
				}}
			>
				{withLegalLinks(stageFrame(Story))}
			</SupervisionPanelContext.Provider>
		</ChatStageProviders>
	);

const sectionLabels = (flyout: HTMLElement) =>
	Array.from(
		flyout.querySelectorAll<HTMLElement>(
			'.chatMenuDropdown__labelledSection:not([hidden]) > .chatMenuDropdown__groupLabel'
		)
	).map((label) => label.textContent);

const supportRows = (flyout: HTMLElement) =>
	Array.from(
		flyout.querySelectorAll<HTMLElement>(
			'[data-cy="session-menu-section-support"] .chatMenuDropdown__itemTitle'
		)
	).map((title) => title.textContent);

const fullCounsellorArgs = {
	hasUserInitiatedStopOrLeaveRequest,
	isAskerInfoAvailable: true,
	callsInMenu: true,
	onCreateAppointment: fn(),
	onOpenTeamChat: fn(),
	teamChatUnreadCount: 2
};

/**
 * Desktop: Supervision and the Teamberatung are the first section, and every
 * daily row shows its shortcut — ⌃⌥ + letter on a Mac, Alt + Shift + letter
 * elsewhere. The shortcuts work without opening the menu.
 */
export const DesktopShortcuts: Story = {
	name: 'Desktop — Supervision first, shortcut hints',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: { ...fullCounsellorArgs, keyboardShortcuts: true },
	decorators: [withSupportStage({ unreadCount: 3 })],
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		await expect(sectionLabels(flyout)[0]).toMatch(
			/Supervision & Teamberatung|Supervision & team counselling/
		);
		await expect(supportRows(flyout)).toHaveLength(2);

		// Guard: one hint per bound row, every hint unique, no letter the
		// browser or the operating system owns.
		const rows = Array.from(
			flyout.querySelectorAll<HTMLElement>('[aria-keyshortcuts]')
		);
		await expect(rows.length).toBeGreaterThanOrEqual(6);
		const combos = rows.map((row) => row.getAttribute('aria-keyshortcuts'));
		await expect(new Set(combos).size).toBe(combos.length);
		const letters = Object.values(CHAT_MENU_SHORTCUT_LETTERS);
		for (const row of rows) {
			const combo = row.getAttribute('aria-keyshortcuts')!;
			const letter = combo.slice(-1);
			const platform = combo.startsWith('Control+') ? 'mac' : 'windows';
			await expect(letters).toContain(letter);
			await expect(
				isReservedBinding(
					{ key: letter, ...chatMenuModifiers(platform) },
					platform
				)
			).toBe(false);
			const hint = row.querySelector('.chatMenuDropdown__itemKeys');
			await expect(hint).not.toBeNull();
			await expect(hint!.textContent!.endsWith(letter)).toBe(true);
			// The hint leaves the title room for one line (no "Supervisi|on").
			const title = row.querySelector('.chatMenuDropdown__itemTitle')!;
			await expect(title.getBoundingClientRect().height).toBeLessThan(30);
		}
	}
};

/**
 * The shortcut opens the supervision without the menu — and from the
 * composer too, because it carries a modifier.
 */
export const DesktopShortcutOpensSupervision: Story = {
	name: 'Desktop — shortcut opens Supervision without the menu',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: { ...fullCounsellorArgs, keyboardShortcuts: true },
	decorators: [withSupportStage({})],
	play: async ({ canvasElement }) => {
		supervisionSpies.expand.mockClear();
		const mac = /mac/i.test(navigator.userAgent);
		canvasElement.ownerDocument.body.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 's',
				code: 'KeyS',
				altKey: true,
				shiftKey: !mac,
				ctrlKey: mac,
				bubbles: true
			})
		);
		await waitFor(() =>
			expect(supervisionSpies.expand).toHaveBeenCalledTimes(1)
		);
		await expect(
			document.querySelector('.sessionMenu__content--open')
		).toBeNull();
	}
};

/** Phone: the same first section, no shortcut hints. */
export const PhoneNoShortcutHints: Story = {
	name: 'Phone — Supervision first, no shortcut hints',
	tags: ['autodocs', '!needs-data'],
	globals: phone390Globals,
	parameters: { router: { initialPath: stageRoute } },
	args: fullCounsellorArgs,
	decorators: [withSupportStage({ unreadCount: 3 })],
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		await expect(sectionLabels(flyout)[0]).toMatch(
			/Supervision & Teamberatung|Supervision & team counselling/
		);
		// Frank, 2 Dec 2026: no "Supervisor verwalten" row on the phone —
		// the header's "+" opens the supervisor dialog.
		await expect(
			flyout.querySelector('[data-cy="session-menu-manage-supervision"]')
		).toBeNull();
		await expect(flyout).not.toHaveTextContent(
			/Supervisor verwalten|Manage Supervisors/
		);
		await expect(
			flyout.querySelector('.chatMenuDropdown__itemKeys')
		).toBeNull();
		await expect(flyout.querySelector('[aria-keyshortcuts]')).toBeNull();
	}
};

/** Supervision is open beside the chat: the same row closes it. */
export const SupervisionActive: Story = {
	name: 'Supervision active — the row closes it',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: { ...fullCounsellorArgs, keyboardShortcuts: true },
	decorators: [withSupportStage({ isExpanded: true, unreadCount: 0 })],
	play: async ({ canvasElement }) => {
		supervisionSpies.collapse.mockClear();
		const flyout = await openTheKebab(canvasElement);
		const row = flyout.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-supervision-panel"]'
		)!;
		await expect(row).toHaveTextContent(
			/Supervision schließen|Close supervision/
		);
		await userEvent.click(row);
		await expect(supervisionSpies.collapse).toHaveBeenCalledTimes(1);
	}
};

/** The Teamberatung is open beside the chat: the same row closes it. */
export const TeamCounsellingActive: Story = {
	name: 'Teamberatung active — the row closes it',
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	args: { ...fullCounsellorArgs, keyboardShortcuts: true },
	decorators: [withSupportStage({ teamExpanded: true })],
	play: async ({ canvasElement, args }) => {
		supervisionSpies.collapse.mockClear();
		const flyout = await openTheKebab(canvasElement);
		const row = flyout.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat"]'
		)!;
		await expect(row).toHaveTextContent(
			/Team-Chat schließen|Close team chat/
		);
		await userEvent.click(row);
		await expect(supervisionSpies.collapse).toHaveBeenCalledTimes(1);
		await expect(args.onOpenTeamChat).not.toHaveBeenCalled();
	}
};

/* #2976: where the Träger switched the AI image check on for this chat
   type, the menu offers "Einwilligungen": the consent of this room, with a
   switch to revoke or give it. Absent everywhere else. */
const AI_CHECK_ON = {
	featureMediaAiScanEnabled: false,
	featureMediaAiScanOneOnOneChatsEnabled: true
};
const givenConsent = {
	roomId: stageSession().item.matrixRoomId,
	consented: true,
	consentedAt: '2026-12-20T10:00:00Z',
	revokedAt: null
};
const withConsentStage = (Story: React.ComponentType) => (
	<ConsentFetchFixture initial={givenConsent}>
		<ChatStageProviders>
			{withLegalLinks(stageFrame(Story))}
		</ChatStageProviders>
	</ConsentFetchFixture>
);

export const ConsentsInMoreMenu: Story = {
	name: 'Einwilligungen — KI-Bildprüfung widerrufen',
	tags: ['autodocs', '!needs-data'],
	parameters: {
		router: { initialPath: stageRoute },
		tenantSettings: AI_CHECK_ON
	},
	decorators: [withConsentStage],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		const item = await waitFor(() => {
			const row = flyout.querySelector<HTMLButtonElement>(
				'[data-cy="session-menu-consents"]'
			);
			expect(row).not.toBeNull();
			return row!;
		});
		await expect(item).toHaveTextContent('Einwilligungen');
		await userEvent.click(item);
		const toggle = await waitFor(() => {
			const control = document.querySelector<HTMLInputElement>(
				'[role="dialog"] input[role="switch"]'
			);
			expect(control).not.toBeNull();
			expect(control!.checked).toBe(true);
			return control!;
		});
		await userEvent.click(toggle);
		await waitFor(() => expect(toggle.checked).toBe(false));
		await expect(
			document.querySelector('[role="dialog"] output')
		).toHaveTextContent('Widerrufen am');
	}
};

/* The row itself, in the open menu. */
export const ConsentsRowInMoreMenu: Story = {
	tags: ['autodocs', '!needs-data'],
	parameters: {
		router: { initialPath: stageRoute },
		tenantSettings: AI_CHECK_ON
	},
	decorators: [withConsentStage],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		await waitFor(() =>
			expect(
				flyout.querySelector('[data-cy="session-menu-consents"]')
			).toHaveTextContent('Einwilligungen')
		);
	}
};

/* The same row stays hidden while the switch is off (the default). */
export const ConsentsHiddenWhileCheckOff: Story = {
	tags: ['autodocs', '!needs-data'],
	parameters: { router: { initialPath: stageRoute } },
	decorators: [withStage],
	args: {
		hasUserInitiatedStopOrLeaveRequest,
		isAskerInfoAvailable: true
	},
	play: async ({ canvasElement }) => {
		const flyout = await openTheKebab(canvasElement);
		await expect(
			flyout.querySelector('[data-cy="session-menu-consents"]')
		).toBeNull();
	}
};
