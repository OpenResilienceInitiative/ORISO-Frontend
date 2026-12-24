import * as React from 'react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import de from '../../resources/i18n/de/common.json';
import tr from '../../resources/i18n/tr/common.json';
import i18n from '../../i18n';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { expectSelectionRing } from '../../../.storybook/outlineAssertions';
import { useActiveListItem } from '../../hooks/useActiveListItem';
import {
	ActiveSessionContext,
	AUTHORITIES,
	buildExtendedSession,
	ConsultingTypesContext,
	E2EEContext,
	ModalProvider,
	SessionTypeContext,
	SessionsDataContext,
	TopicsContext,
	UserDataContext
} from '../../globalState';
import { STATUS_EMPTY, STATUS_ENQUIRY } from '../../globalState/interfaces';
import type {
	ConsultingTypeInterface,
	GroupChatItemInterface,
	ListItemInterface,
	TopicsDataInterface
} from '../../globalState/interfaces';
import {
	REGISTRATION_TYPE_REGISTERED,
	STATUS_ACTIVE
} from '../../globalState/interfaces';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { computeOrisoPalette } from '../../utils/theme/orisoScheme';
import {
	SessionListItemComponent,
	type SessionCardDatePlacement
} from './SessionListItemComponent';
import { SessionListRailProvider } from '../sessionsList/SessionListRailContext';
import { setMatrixClientServiceRef } from '../../services/matrixClientRegistry';
import { seedMatrixRoom } from './__storybook__/runtimeSessionCard';
import './sessionsListItem.styles.scss';
import { expectMarkRule } from '../../../.storybook/markRuleAssertions';
import { expectOrdinarySessionCards } from '../../../.storybook/sessionCardContract';

const APP_ORISO_CHAT_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=316-17725&t=XHH5HQNmA8DUWl2U-0';
const ORISO_M3_FIGMA_URL =
	'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=60853-24182&p=f&t=ieIskw4Lz5hlc7iM-0';

const listShell: React.CSSProperties = {
	backgroundColor: 'var(--m3-surface-container-high, #eae7e8)',
	maxWidth: 440,
	margin: '0 auto',
	padding: '4px 8px'
};

const storyTopic = (
	id: number,
	slug: string,
	name: string
): TopicsDataInterface => ({
	id,
	name,
	slug,
	description: 'Storybook runtime topic.',
	internalIdentifier: slug,
	status: 'active',
	createDate: '2026-03-01T00:00:00.000Z',
	updateDate: '2026-03-01T00:00:00.000Z',
	fallbackUrl: '',
	titles: {
		short: name,
		long: name,
		registrationDropdown: name,
		welcome: name
	}
});

const runtimeTopic = storyTopic(1, 'familienberatung', 'Familienberatung');
const longTopic = storyTopic(
	2,
	'familienberatung-lang',
	'Familienberatung mit sehr langem Themenlabel'
);
const addictionTopic = storyTopic(3, 'sucht', 'Sucht');
const runtimeTopics = [runtimeTopic, longTopic, addictionTopic];

const runtimeConsultingType: ConsultingTypeInterface = {
	id: 1,
	showAskerProfile: true,
	titles: {
		default: '1-1 Beratung',
		short: '1-1',
		long: '1-1 Beratung',
		welcome: 'Willkommen',
		registrationDropdown: '1-1 Beratung'
	},
	isVideoCallAllowed: true,
	isSubsequentRegistrationAllowed: true,
	urls: {
		registrationPostcodeFallbackUrl: '',
		requiredAidMissingRedirectUrl: ''
	},
	registration: {
		autoSelectAgency: false,
		autoSelectPostcode: false,
		notes: {}
	},
	groupChat: {
		isGroupChat: false,
		groupChatRules: ['']
	},
	description: 'Storybook runtime fixture for the real session row.',
	slug: 'one-on-one',
	languageFormal: true,
	welcomeScreen: {
		anonymous: {
			title: 'Willkommen',
			text: ''
		}
	}
};

const runtimeSession: ListItemInterface = {
	user: {
		username: 'ruhiges-yak-kim@example.invalid',
		displayName: 'ruhiges Yak Kim',
		sessionData: {}
	},
	consultant: {
		consultantId: 'consultant-storybook',
		id: 'consultant-storybook',
		username: 'beraterin@example.invalid',
		displayName: 'Beraterin ORISO',
		absent: false,
		absenceMessage: ''
	},
	language: 'de',
	session: {
		id: 4401,
		agencyId: 101,
		askerMatrixUserId: 'asker-4401',
		attachment: null,
		consultingType: 1,
		matrixRoomId: 'storybook-runtime-room-4401',
		e2eLastMessage: null,
		lastMessage: 'Anfrage gesendet',
		messageDate: 1773822900,
		createDate: '2026-03-18T06:15:00.000Z',
		messagesRead: false,
		postcode: 12345,
		registrationType: REGISTRATION_TYPE_REGISTERED,
		status: STATUS_ACTIVE,
		videoCallMessageDTO: null,
		topic: runtimeTopic
	}
};

const runtimeUserData = {
	userId: 'consultant-storybook',
	userName: 'beraterin@example.invalid',
	displayName: 'Beraterin ORISO',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT],
	twoFactorAuth: {
		isEnabled: false,
		isActive: false,
		isShown: false,
		isToBeActivated: false,
		secret: '',
		qrCode: ''
	}
} as any;

/** A group chat owned by the viewer, so its row offers the settings menu. */
const runtimeGroupChat = ({
	id,
	name,
	lastMessage = '',
	repetitive = false,
	conversationType,
	active = false,
	agencyNames = [],
	moderators = []
}: {
	id: number;
	name: string;
	lastMessage?: string;
	repetitive?: boolean;
	conversationType?: GroupChatItemInterface['conversationType'];
	active?: boolean;
	agencyNames?: string[];
	moderators?: string[];
}): ListItemInterface => ({
	consultant: runtimeSession.consultant,
	chat: {
		id,
		topic: name,
		conversationType,
		repetitive,
		active,
		consultingType: 1,
		matrixRoomId: `!storybook-group-${id}:matrix.example.org`,
		lastMessage,
		messageDate: 1773736500,
		messagesRead: true,
		moderators,
		assignedAgencies: agencyNames.map((agencyName, index) => ({
			id: index + 1,
			name: agencyName
		})) as GroupChatItemInterface['assignedAgencies'],
		attachment: null,
		duration: 60,
		hintMessage: '',
		e2eLastMessage: null,
		startDate: '2026-03-17',
		startTime: '10:00',
		subscribed: true,
		createdAt: '2026-03-17T10:00:00.000Z'
	} as GroupChatItemInterface
});

/** The real row inside the providers it reads; no list shell of its own. */
function RuntimeCard({
	item,
	userData = runtimeUserData,
	index = 0,
	isBeforeActive = false,
	isAfterActive = false,
	grouped = false,
	isGroupStart = true,
	isGroupEnd = true,
	datePlacement = 'corner',
	listType = SESSION_LIST_TYPES.MY_SESSION
}: {
	item: ListItemInterface;
	userData?: any;
	/** Which list the card sits in; enquiries carry no ⋮ menu. */
	listType?: SESSION_LIST_TYPES;
	datePlacement?: SessionCardDatePlacement;
	index?: number;
	isBeforeActive?: boolean;
	isAfterActive?: boolean;
	grouped?: boolean;
	isGroupStart?: boolean;
	isGroupEnd?: boolean;
}) {
	const activeSession = buildExtendedSession(item, '');

	return (
		<UserDataContext.Provider
			value={{
				userData,
				setUserData: () => {},
				reloadUserData: async () => userData
			}}
		>
			<SessionTypeContext.Provider
				value={{
					type: listType,
					path:
						listType === SESSION_LIST_TYPES.ENQUIRY
							? '/sessions/consultant/sessionPreview'
							: '/sessions/consultant/sessionView'
				}}
			>
				<ConsultingTypesContext.Provider
					value={{
						consultingTypes: [runtimeConsultingType],
						setConsultingTypes: () => {}
					}}
				>
					<TopicsContext.Provider
						value={{
							topics: runtimeTopics,
							refreshTopics: () => {}
						}}
					>
						<SessionsDataContext.Provider
							value={{
								ready: true,
								sessions: [item],
								dispatch: () => {}
							}}
						>
							<E2EEContext.Provider
								value={{
									key: '',
									reloadPrivateKey: () => {},
									isE2eeEnabled: false,
									e2EEReady: true
								}}
							>
								<LegalLinksContext.Provider value={[]}>
									<ActiveSessionContext.Provider
										value={{
											activeSession,
											reloadActiveSession: () => {},
											readActiveSession: () => {}
										}}
									>
										<SessionListItemComponent
											defaultLanguage="de"
											handleKeyDownLisItemContent={() => {}}
											index={index}
											datePlacement={datePlacement}
											isBeforeActive={isBeforeActive}
											isAfterActive={isAfterActive}
											grouped={grouped}
											isGroupStart={isGroupStart}
											isGroupEnd={isGroupEnd}
										/>
									</ActiveSessionContext.Provider>
								</LegalLinksContext.Provider>
							</E2EEContext.Provider>
						</SessionsDataContext.Provider>
					</TopicsContext.Provider>
				</ConsultingTypesContext.Provider>
			</SessionTypeContext.Provider>
		</UserDataContext.Provider>
	);
}

type RuntimeSessionOptions = {
	lastMessage?: string;
	/** Extra `session` DTO fields, e.g. the ADR-008 `supervision` marker. */
	sessionOverrides?: Partial<ListItemInterface['session']>;
	/** Extra `user` fields, e.g. a live-chat guest's animal name. */
	userOverrides?: Partial<ListItemInterface['user']>;
	/** Owning consultant of the row (defaults to the viewer = own session). */
	consultantId?: string;
	/** Extra `consultant` fields, e.g. the counsellor's name on a supervision row. */
	consultantOverrides?: Partial<NonNullable<ListItemInterface['consultant']>>;
	/** Logged-in consultant. */
	viewerId?: string;
	/** FE#1115: the advice seeker's unaccepted row; no consultant, so the avatar slot holds the magnet. */
	asSearchingAsker?: boolean;
	/** FE#2182: the list the card sits in (enquiries carry no ⋮ menu). */
	listType?: SESSION_LIST_TYPES;
};

const runtimeSessionItem = ({
	lastMessage = runtimeSession.session.lastMessage,
	sessionOverrides = {},
	userOverrides = {},
	consultantId = runtimeSession.consultant.id,
	consultantOverrides = {},
	asSearchingAsker = false
}: RuntimeSessionOptions = {}): ListItemInterface => ({
	...runtimeSession,
	user: { ...runtimeSession.user, ...userOverrides },
	consultant: asSearchingAsker
		? undefined
		: {
				...runtimeSession.consultant,
				...consultantOverrides,
				consultantId,
				id: consultantId
			},
	session: {
		...runtimeSession.session,
		lastMessage,
		...sessionOverrides
	}
});

const runtimeViewer = ({
	viewerId = runtimeUserData.userId,
	asSearchingAsker = false
}: RuntimeSessionOptions = {}) =>
	asSearchingAsker
		? {
				...runtimeUserData,
				userId: 'asker-4401',
				grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
				userRoles: ['USER']
			}
		: { ...runtimeUserData, userId: viewerId };

function RuntimeSessionListItem(options: RuntimeSessionOptions = {}) {
	return (
		<div style={listShell} role="list" aria-label="Conversations">
			<RuntimeCard
				item={runtimeSessionItem(options)}
				userData={runtimeViewer(options)}
				listType={options.listType}
			/>
		</div>
	);
}

const meta = {
	title: 'Components/Session/List/SessionListItem',
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		router: {
			initialPath: '/sessions/consultant/sessionView/session/4401'
		},
		design: [
			{
				type: 'figma',
				name: 'App.Oriso consultant chat',
				url: APP_ORISO_CHAT_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'Design System M3 ORISO',
				url: ORISO_M3_FIGMA_URL
			}
		],
		docs: {
			description: {
				component:
					'Every story mounts the real `SessionListItemComponent` with fixture providers. ' +
					'The route in `parameters.router` decides which card is selected; ' +
					'`ConsultantSelected` shows the #597 ring `2px solid var(--m3-primary)`.'
			}
		}
	}
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const RuntimeComponent: Story = {
	render: () => {
		seedMatrixRoom(2);
		return <RuntimeSessionListItem />;
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const username = canvasElement.querySelector(
				'.sessionsListItem__username'
			);
			expect(username).not.toBeNull();
			expect(
				username!.classList.contains(
					'sessionsListItem__username--readLabel'
				)
			).toBe(false);
		});
		// #1418: "Mail" is read out once; the envelope beside the word is decoration.
		const canvas = within(canvasElement);
		await expect(canvas.getAllByText('Mail')).toHaveLength(1);
		await expect(canvas.queryByRole('img', { name: 'Mail' })).toBeNull();
		await expectOrdinarySessionCards(canvasElement);
	}
};

export const ContrastWithTenantAccent: Story = {
	...RuntimeComponent,
	name: 'Kontrast mit hellem Trägerakzent',
	parameters: {
		orisoSeeds: { primary: '#a5000a', accent: '#ffd700', signal: '#db005b' }
	}
};

/**
 * Regression for #1225 / follow-up to #834: the session-list surface must use
 * the same transport-to-plain-text conversion as the Threads list.
 */
export const RuntimeRichTextPreview: Story = {
	name: 'Rich text preview → readable text (#1225)',
	render: () => {
		seedMatrixRoom(2);
		return (
			<RuntimeSessionListItem lastMessage="[[align:left]]<p>Wir haben die Zwei-Minuten-Runde ausprobiert.</p>[[/align]]" />
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const preview = canvasElement.querySelector(
				'.sessionsListItem__subject'
			);
			expect(preview?.textContent).toBe(
				'Wir haben die Zwei-Minuten-Runde ausprobiert.'
			);
			expect(preview?.textContent).not.toMatch(/\[\[align:|<p>/i);
		});
	}
};

/**
 * Same runtime fixture with a fully read Matrix room and an inactive route:
 * the row must carry the read styling. Under the removed DTO-based logic
 * (`messagesRead` hard-coded true/false) this state was unreachable.
 */
export const RuntimeComponentRead: Story = {
	parameters: {
		router: {
			initialPath: '/sessions/consultant/sessionView'
		}
	},
	render: () => {
		seedMatrixRoom(0);
		return <RuntimeSessionListItem />;
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const row = canvasElement.querySelector('.sessionsListItem');
			expect(row).not.toBeNull();
			expect(row!.classList.contains('sessionsListItem--read')).toBe(
				true
			);
			expect(
				canvasElement
					.querySelector('.sessionsListItem__username')
					?.classList.contains(
						'sessionsListItem__username--readLabel'
					)
			).toBe(true);
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/* ------------------------------------------------------------------
 * ADR-008 supervision list marker (`session.supervision`, UserService WP-A)
 * ------------------------------------------------------------------ */

const SUPERVISOR_ID = 'consultant-supervisor';

/**
 * The logged-in consultant is the assigned supervisor of a colleague's
 * session. Frank, 7 Dec 2026 (variant F): the row shows the two people the
 * case is about — the counsellor who is helped first, the advice seeker
 * second, each with a role — instead of the small supervision circle; the
 * kind keeps its word ("Mail") and the supervision icon opens the side room.
 * No silent-member eye and no "request access" (case handover) button.
 */
export const SupervisedByMe: Story = {
	name: 'Supervision — supervised by me (ADR-008)',
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				consultantId="consultant-owner"
				viewerId={SUPERVISOR_ID}
				sessionOverrides={{
					supervision: {
						supervisedByMe: true,
						supervisorConsultantIds: [SUPERVISOR_ID],
						supervisorDisplayNames: ['Sabine Supervisor']
					}
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				canvasElement.querySelector('[data-testid="supervision-badge"]')
			).toBeNull();
			const faces = Array.from(
				canvasElement.querySelectorAll(
					'[data-cy="supervision-people"] [data-cy="participant-avatar"]'
				)
			).map((face) => face.getAttribute('aria-label'));
			expect(faces).toEqual([
				'Beraterin ORISO, Berater:in',
				'ruhiges Yak Kim, Ratsuchende:r'
			]);
			expect(
				canvasElement.querySelector(
					'[data-testid="supervision-indicator"]'
				)?.tagName
			).toBe('BUTTON');
			expect(
				canvasElement.querySelector('[data-cy="case-handover-action"]')
			).toBeNull();
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * A counsellor opens a colleague's case without supervising it (silent
 * member, ADR-002): the row shows the eye "you do not see this". It is a
 * quiet theme grey from the M3 tokens, not the old fixed red
 * (Frank, 2 Dec 2026), so it follows light, dark and contrast.
 */
export const SilentMemberEye: Story = {
	name: 'Silent member — eye in theme grey (colleague’s case)',
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				consultantId="consultant-owner"
				viewerId="consultant-colleague"
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const mark = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.sessionsListItem__silentMemberEye'
			);
			expect(element).not.toBeNull();
			return element!;
		});
		await expect(mark.getAttribute('role')).toBe('img');
		await expect(mark.getAttribute('aria-label')).toBeTruthy();
		await expect(
			canvasElement.querySelector('[data-testid="supervision-badge"]')
		).toBeNull();
		const style = getComputedStyle(mark);
		// The old fixed red: #fde8e8 behind a #c62828 eye.
		await expect(style.backgroundColor).not.toBe('rgb(253, 232, 232)');
		await expect(
			getComputedStyle(mark.querySelector('svg')!).color
		).not.toBe('rgb(198, 40, 40)');
		// Grey: the background has no hue of its own (r, g and b within a few steps).
		const [r, g, b] = (style.backgroundColor.match(/\d+(\.\d+)?/g) ?? [])
			.slice(0, 3)
			.map(Number);
		await expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(16);
	}
};

/**
 * The owning consultant's view of the same session: their own row carries a
 * small "Supervision: <name>" indicator so they know who reads along.
 */
export const SupervisedByOthers: Story = {
	name: 'Supervision — supervised by a colleague (owner view)',
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				sessionOverrides={{
					supervision: {
						supervisedByMe: false,
						supervisorConsultantIds: [SUPERVISOR_ID],
						supervisorDisplayNames: ['Sabine Supervisor']
					}
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const indicator = canvasElement.querySelector(
				'[data-testid="supervision-indicator"]'
			);
			expect(indicator).not.toBeNull();
			// #2494 *5: a 32px round icon; the name shows on hover.
			expect(indicator!.getAttribute('title')).toContain(
				'Sabine Supervisor'
			);
			expect(
				indicator!.querySelector('svg path[fill="currentColor"]')
			).not.toBeNull();
			expect(
				canvasElement.querySelector('[data-testid="supervision-badge"]')
			).toBeNull();
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/* ------------------------------------------------------------------ *
 * The chat-room menu — Figma 7086-57413
 * ------------------------------------------------------------------ */

/** Rows scale in (0.98 → 1); finish the entrance so geometry is read on the settled card. */
const settleCardEntrance = (canvasElement: HTMLElement) => {
	canvasElement
		.querySelectorAll<HTMLElement>('.sessionsListItem')
		.forEach((row) =>
			row.getAnimations().forEach((animation) => animation.finish())
		);
};

const openTheMenu = async (canvasElement: HTMLElement) => {
	const trigger = await waitFor(() => {
		const element = canvasElement.querySelector<HTMLButtonElement>(
			'.sessionsListItem__menuIcon'
		);
		expect(element).toBeTruthy();
		return element!;
	});
	await userEvent.click(trigger);
	const menu = await waitFor(() => {
		const element = document.querySelector<HTMLElement>(
			'.sessionsListItem__dropdown'
		);
		expect(element).toBeTruthy();
		expect(element!.getBoundingClientRect().width).toBeGreaterThan(0);
		return element!;
	});
	const card = canvasElement.querySelector<HTMLElement>(
		'.sessionsListItem__content'
	)!;
	return { trigger, menu, card };
};

/** The card's shadow with nothing focused — its resting design, not a ring. */
const restingCardShadow = (canvasElement: HTMLElement) =>
	getComputedStyle(
		canvasElement.querySelector<HTMLElement>('.sessionsListItem__content')!
	).boxShadow;

/** Only the menu carries the red ring; asserted on a selected card so the check is not vacuous. */
const expectOnlyTheMenuRinged = async (canvasElement: HTMLElement) => {
	const row = canvasElement.querySelector<HTMLElement>('.sessionsListItem')!;
	await expect(row.classList.contains('sessionsListItem--active')).toBe(true);
	const card = row.querySelector<HTMLElement>('.sessionsListItem__content')!;
	await waitFor(() =>
		expect(getComputedStyle(card).borderTopColor).toBe('rgb(255, 255, 255)')
	);
	// The border keeps its width, so nothing in the list moves.
	await expect(getComputedStyle(card).borderTopWidth).toBe('2px');
};

/** The menu may cover the card's empty strip right of the trigger, but nothing the card shows. */
const expectMenuClearOfCardContent = async (
	menu: HTMLElement,
	card: HTMLElement
) => {
	const m = menu.getBoundingClientRect();
	for (const selector of [
		'.sessionsListItem__menuIcon',
		'.sessionsListItem__date',
		'.sessionsListItem__topic',
		'.sessionsListItem__username',
		'.sessionsListItem__subject',
		'.sessionCard__trailing'
	]) {
		const element = card.querySelector(selector);
		await expect(element, selector).not.toBeNull();
		// Text is measured as ink (its line boxes), not as its block.
		const range = document.createRange();
		range.selectNodeContents(element!);
		const rects = element!.matches(
			'.sessionsListItem__username, .sessionsListItem__subject'
		)
			? Array.from(range.getClientRects())
			: [element!.getBoundingClientRect()];
		for (const r of rects) {
			const apart =
				m.right <= r.left + 0.5 ||
				m.left >= r.right - 0.5 ||
				m.bottom <= r.top + 0.5 ||
				m.top >= r.bottom - 0.5;
			await expect(apart, selector).toBe(true);
		}
	}
};

/** Proves the menu opens beside the card, which stays readable and draws no second focus ring. */
export const MenuBesideTheCard: Story = {
	name: 'Menü — daneben statt darüber (Figma 7086-57413)',
	globals: { viewport: { value: 'desktop1440' } },
	render: () => {
		seedMatrixRoom(0);
		return <RuntimeSessionListItem />;
	},
	play: async ({ canvasElement }) => {
		const atRest = restingCardShadow(canvasElement);
		const { trigger, menu, card } = await openTheMenu(canvasElement);

		// 1. Beside, not on top: nothing the card shows is covered.
		await expectMenuClearOfCardContent(menu, card);
		await expect(menu.dataset.placement).toBe('right');
		// Real numbers: spreading a live DOMRect yields `{}` (fields are on the prototype),
		// which unit tests with plain objects cannot catch.
		await expect(menu.style.left).toMatch(/^\d/);
		await expect(menu.style.top).toMatch(/^\d/);

		// 2. The open trigger is primary with on-primary-container dots.
		await expect(
			trigger.classList.contains('sessionsListItem__menuIcon--open')
		).toBe(true);
		// Wait out the 160 ms cross-fade: `getComputedStyle` returns the in-transition value.
		await waitFor(() => {
			const style = getComputedStyle(trigger);
			expect(style.backgroundColor).toBe('rgb(165, 0, 10)');
			expect(style.color).toBe('rgb(255, 226, 222)');
		});

		// 3. Exactly one focus ring: `--menuOpen` suppresses the card's own.
		const row =
			canvasElement.querySelector<HTMLElement>('.sessionsListItem')!;
		await expect(row.classList.contains('sessionsListItem--menuOpen')).toBe(
			true
		);
		// Focusing the card adds nothing to its resting shadow.
		card.focus();
		await expect(getComputedStyle(card).boxShadow).toBe(atRest);
		await expect(getComputedStyle(card).outlineStyle).toBe('none');

		// 4. The menu is above its own backdrop.
		const backdrop = await waitFor(() => {
			const element =
				document.querySelector<HTMLElement>('.orisoMenuBackdrop');
			expect(element).toBeTruthy();
			return element!;
		});
		await expect(Number(getComputedStyle(menu).zIndex)).toBeGreaterThan(
			Number(getComputedStyle(backdrop).zIndex)
		);

		// 4b. The veil leaves the card uncovered; hit-testing follows what is painted on top.
		const hit = (x: number, y: number) => document.elementFromPoint(x, y);
		const pill = trigger.getBoundingClientRect();
		await waitFor(() =>
			expect(
				trigger.contains(
					hit(
						(pill.left + pill.right) / 2,
						(pill.top + pill.bottom) / 2
					)
				)
			).toBe(true)
		);
		const cardBox = card.getBoundingClientRect();
		await expect(
			card.contains(hit(cardBox.left + 40, cardBox.bottom - 20))
		).toBe(true);
		// Chromium honours the hole for clicks but paints the veil over it if the path
		// exceeds the viewport, so the path must stay in viewport coordinates.
		const pathNumbers = (
			getComputedStyle(backdrop).clipPath.match(/-?\d+(\.\d+)?/g) ?? []
		).map(Number);
		await expect(pathNumbers.length).toBeGreaterThan(8);
		for (const value of pathNumbers) {
			await expect(value).toBeGreaterThanOrEqual(0);
			await expect(value).toBeLessThanOrEqual(
				Math.max(window.innerWidth, window.innerHeight)
			);
		}
		// The rest of the page is still under the veil.
		await expect(hit(cardBox.left - 20, cardBox.top + 20)).toBe(backdrop);
		await expect(hit(cardBox.left + 40, cardBox.bottom + 20)).toBe(
			backdrop
		);

		await expectOnlyTheMenuRinged(canvasElement);

		// 4c. 6 px beside the trigger, also after the row's entrance scale has ended.
		settleCardEntrance(canvasElement);
		await waitFor(() =>
			expect(
				Math.round(
					menu.getBoundingClientRect().left -
						trigger.getBoundingClientRect().right
				)
			).toBe(6)
		);

		// 4d. Hovering the open trigger keeps it primary with light dots.
		await userEvent.hover(trigger);
		await waitFor(() => {
			const style = getComputedStyle(trigger);
			expect(style.backgroundColor).toBe('rgb(165, 0, 10)');
			expect(style.color).toBe('rgb(255, 226, 222)');
		});

		// 5. The trigger stays a horizontal pill.
		const shape = trigger.getBoundingClientRect();
		await expect(shape.width).toBeGreaterThan(shape.height);
	}
};

/** Proves that at 390 px the menu hangs below or above the trigger instead of squeezing beside. */
export const MenuOnThePhone: Story = {
	name: 'Menü — 390 px, Ausweichweg statt Quetschung',
	globals: { viewport: { value: 'phone390' } },
	render: () => {
		seedMatrixRoom(0);
		return <RuntimeSessionListItem />;
	},
	play: async ({ canvasElement }) => {
		// The 50 ms entrance delay has no transform; its first frame scales
		// the row to 0.98. Read the settled anchor, like the desktop story.
		settleCardEntrance(canvasElement);
		const { menu, trigger } = await openTheMenu(canvasElement);
		await expect(['below', 'above']).toContain(menu.dataset.placement);
		// It hangs from the trigger's corner: 2 px below, right edge 4 px in.
		await waitFor(() => {
			const pill = trigger.getBoundingClientRect();
			const hung = menu.getBoundingClientRect();
			expect(Math.round(pill.right - hung.right)).toBe(4);
			expect(Math.round(hung.top - pill.bottom)).toBe(2);
		});
		await expectOnlyTheMenuRinged(canvasElement);
		// And it stays inside the viewport either way.
		const box = menu.getBoundingClientRect();
		await expect(box.left).toBeGreaterThanOrEqual(11.5);
		await expect(box.right).toBeLessThanOrEqual(window.innerWidth - 11.5);
	}
};

/* ------------------------------------------------------------------ *
 * The session card
 * ------------------------------------------------------------------ */

// The signed-off v4 card geometry, asserted on the real `SessionListItemComponent`.
const CARD_HEIGHT = 142;
const CARD_BORDER = 1;
const CARD_INSET = 16;
const CARD_AVATAR = 48;
const CARD_GAP = 12;
const CARD_CHIP_ROW = 48;
const CARD_NAME = 24;
const CARD_LINE = 16;
/** The clip box reaches this far above the name line for the avatar ring. */
const CARD_RING_REACH = 2;
const CARD_LINES = 3;
/** Where each preview line starts, measured from the avatar's left edge. */
const CARD_LINE_LEFT = [60, 51, 42];
/** The text keeps this far clear of the Mail column from line 2 on. */
const CARD_MAIL_CLEARANCE = 24;

const TEXT_TWO_AND_HALF =
	'Guten Morgen, ich habe gestern mit meiner Schwester gesprochen und wir würden gerne gemeinsam zu einem Gespräch kommen.';
const TEXT_THREE =
	'Hallo, ich wollte fragen ob wir noch einmal über die Situation zu Hause sprechen können. Seit letzter Woche ist es wieder schwieriger geworden und ich weiß gerade nicht weiter.';

type CardPreview = {
	key: string;
	label: string;
	content: Record<string, unknown>;
	text: string;
	glyphs?: Array<'thread' | 'voice'>;
	/** true / false are asserted at desktop width; undefined is not. */
	truncated?: boolean;
	/** A moderator blurred a passage of this message (#2229). */
	blurred?: boolean;
};

const textMessage = (body: string, thread = false) => ({
	msgtype: 'm.text',
	body,
	...(thread
		? { 'm.relates_to': { rel_type: 'm.thread', event_id: '$root' } }
		: {})
});

const cardPreviews: CardPreview[] = [
	{
		key: 'word',
		label: '1 — ein Wort',
		content: textMessage('Danke!'),
		text: 'Danke!',
		truncated: false
	},
	{
		key: 'short',
		label: '2 — eine kurze Zeile',
		content: textMessage('Anfrage gesendet'),
		text: 'Anfrage gesendet',
		truncated: false
	},
	{
		key: 'oneAndHalf',
		label: '3 — anderthalb Zeilen',
		content: textMessage(
			'Hallo, hätten Sie nächste Woche einen Termin für mich? 🙂'
		),
		text: 'Hallo, hätten Sie nächste Woche einen Termin für mich? 🙂',
		truncated: false
	},
	{
		key: 'twoAndHalf',
		label: '4 — zweieinhalb Zeilen',
		content: textMessage(TEXT_TWO_AND_HALF),
		text: TEXT_TWO_AND_HALF
	},
	{
		key: 'three',
		label: '5 — drei Zeilen und mehr',
		content: textMessage(TEXT_THREE),
		text: TEXT_THREE,
		truncated: true
	},
	{
		key: 'long',
		label: '6 — viel länger als drei Zeilen',
		content: textMessage(
			`${TEXT_THREE} Mein Vater trinkt wieder mehr und meine Mutter sagt dazu nichts. Ich weiß nicht, wem ich das sonst erzählen soll.`
		),
		text: `${TEXT_THREE} Mein Vater trinkt wieder mehr und meine Mutter sagt dazu nichts. Ich weiß nicht, wem ich das sonst erzählen soll.`,
		truncated: true
	},
	{
		key: 'unbroken',
		label: '7 — ein langes Wort ohne Leerzeichen (Link)',
		content: textMessage(
			'https://www.beispiel-beratung.de/termine/familienberatung/2026/september/buchung?ref=abcdefghijklmnopqrstuvwxyz'
		),
		text: 'https://www.beispiel-beratung.de/termine/familienberatung/2026/september/buchung?ref=abcdefghijklmnopqrstuvwxyz'
	},
	{
		key: 'thread',
		label: 'Thread — nur das Symbol',
		content: textMessage(
			'Ja, das passt mir gut. Ich schicke Ihnen vorher noch die Unterlagen vom Jugendamt, dann können wir die gemeinsam durchgehen, wenn Sie Zeit haben. Am Donnerstag kann ich leider erst ab 16 Uhr.',
			true
		),
		text: 'Ja, das passt mir gut. Ich schicke Ihnen vorher noch die Unterlagen vom Jugendamt, dann können wir die gemeinsam durchgehen, wenn Sie Zeit haben. Am Donnerstag kann ich leider erst ab 16 Uhr.',
		glyphs: ['thread'],
		truncated: true
	},
	{
		key: 'voice',
		label: 'Sprachnachricht — nur das Symbol, mit Dauer',
		content: {
			'msgtype': 'm.audio',
			'body': 'voice-message.ogg',
			'info': { duration: 42_300, mimetype: 'audio/ogg' },
			'org.matrix.msc3245.voice': {}
		},
		text: '0:42',
		glyphs: ['voice'],
		truncated: false
	},
	{
		key: 'blurred',
		label: 'Geschwärzt — die Vorschau zeigt keinen Text (#2229)',
		content: textMessage(
			'Ich wohne in der Hauptstraße 5, meine Nummer ist 0151 2345678.'
		),
		text: 'Nachricht mit geschwärzter Stelle',
		blurred: true,
		truncated: false
	}
];

const cardRoomId = (key: string) => `!storybook-card-${key}:oriso.example`;

/** Each card reads its own room; the newest event is its preview. */
const seedCardPreviews = () => {
	setMatrixClientServiceRef({
		getClient: () => null,
		getRoom: () => ({ getUnreadNotificationCount: () => 0 }),
		getRoomMessages: (roomId: string) => {
			const preview = cardPreviews.find(
				(candidate) => cardRoomId(candidate.key) === roomId
			);
			const messageId = `$card-${preview?.key}`;
			return preview
				? [
						{
							getType: () => 'm.room.message',
							getId: () => messageId,
							getClearContent: () => preview.content,
							getContent: () => preview.content,
							getSender: () => '@asker-4401:oriso.example',
							getTs: () => 1_773_822_900_000
						},
						// A moderator's blur: position only, never the text.
						...(preview.blurred
							? [
									{
										getType: () => 'org.oriso.passage_blur',
										getId: () => `$blur-${preview.key}`,
										getContent: () => ({
											'm.relates_to': {
												rel_type:
													'org.oriso.passage_blur',
												event_id: messageId
											},
											'start': 13,
											'length': 49
										}),
										getSender: () =>
											'@consultant-1:oriso.example',
										getTs: () => 1_773_822_960_000
									}
								]
							: [])
					]
				: [];
		}
	} as any);
};

const CardGallery = () => (
	<div style={{ maxWidth: 440, margin: '0 auto' }}>
		{cardPreviews.map((preview) => (
			<section
				key={preview.key}
				data-preview={preview.key}
				style={{ marginBottom: 12 }}
			>
				<p
					style={{
						margin: '0 12px 4px',
						fontSize: 12,
						fontWeight: 600
					}}
				>
					{preview.label}
				</p>
				<RuntimeSessionListItem
					sessionOverrides={{
						matrixRoomId: cardRoomId(preview.key)
					}}
				/>
			</section>
		))}
	</div>
);

/** Glyph box and text on one line count as one line. */
const mergeLineRects = (rects: DOMRect[]) =>
	rects.reduce<DOMRect[]>((merged, rect) => {
		const last = merged[merged.length - 1];
		if (last && Math.abs(last.top - rect.top) < 4) {
			const left = Math.min(last.left, rect.left);
			merged[merged.length - 1] = new DOMRect(
				left,
				last.top,
				Math.max(last.right, rect.right) - left,
				last.height
			);
		} else {
			merged.push(rect);
		}
		return merged;
	}, []);

const expectCardLayout = async (
	canvasElement: HTMLElement,
	{
		checkTruncation,
		selected
	}: {
		checkTruncation: boolean;
		/** Selected cards carry a 2 px border instead of 1 px. */
		selected: boolean;
	}
) => {
	const sections = await waitFor(() => {
		const found = Array.from(
			canvasElement.querySelectorAll<HTMLElement>('section[data-preview]')
		);
		expect(found).toHaveLength(cardPreviews.length);
		// Every preview has arrived from its room before anything is measured.
		for (const [index, section] of found.entries()) {
			expect(
				section.querySelector('.sessionsListItem__subject')?.textContent
			).toBe(cardPreviews[index].text);
		}
		return found;
	});
	settleCardEntrance(canvasElement);

	for (const [index, section] of sections.entries()) {
		const preview = cardPreviews[index];
		const card = section.querySelector<HTMLElement>(
			'.sessionsListItem__content'
		)!;
		const box = card.getBoundingClientRect();
		const at = (selector: string) => {
			const element = card.querySelector<HTMLElement>(selector);
			expect(element, `${preview.key}: ${selector}`).not.toBeNull();
			return element!.getBoundingClientRect();
		};

		// Compact and uniform — selected or not.
		await expect(Math.round(box.height)).toBe(CARD_HEIGHT);
		await expect(
			section
				.querySelector('.sessionsListItem')!
				.classList.contains('sessionsListItem--active')
		).toBe(selected);

		// The tag is centred on the menu pill (Frank 2026-11-30, *7).
		const tag = at('.sessionsListItem__topic');
		const menu = at('.sessionsListItem__menuIcon');
		const middle = (rect: DOMRect) => rect.top + rect.height / 2;
		await expect(Math.abs(middle(tag) - middle(menu))).toBeLessThanOrEqual(
			1
		);

		// 48 px avatar straight under the chip row, with the shared chat outline.
		const avatar = at('.sessionsListItem__icon');
		await expect(Math.round(avatar.width)).toBe(CARD_AVATAR);
		await expect(Math.round(avatar.top - box.top)).toBe(
			CARD_BORDER + CARD_CHIP_ROW
		);
		await expect(Math.round(avatar.left - box.left)).toBe(
			CARD_BORDER + CARD_INSET
		);
		const avatarFrame = card.querySelector<HTMLElement>(
			'[data-testid="user-avatar"]'
		)!;
		await expect(getComputedStyle(avatarFrame, '::after').content).toBe(
			'none'
		);
		await expect(getComputedStyle(avatarFrame).boxShadow).toContain('2px');
		const circle = card.querySelector<HTMLElement>(
			'[data-testid="user-avatar"] > div'
		)!;
		await expect(getComputedStyle(circle).borderTopWidth).toBe('0px');
		await expect(getComputedStyle(circle).boxShadow).toBe('none');

		// The name, 12 px beside the avatar, on the first line.
		const name = at('.sessionsListItem__username');
		await expect(Math.round(name.left - avatar.right)).toBe(CARD_GAP);
		await expect(Math.round(name.top)).toBe(Math.round(avatar.top));
		await expect(Math.round(name.height)).toBe(CARD_NAME);

		// Mail: its word ends under the pill's right edge, centred on the third
		// line; the 32 px icon stands 4 px past the 24 px band above the edge.
		const clip = at('.sessionCard__flow');
		const mail = at(
			'.sessionCard__trailing .sessionsListItem__consultingTypeIcon--nearby'
		);
		const labelRange = document.createRange();
		labelRange.selectNodeContents(
			card.querySelector(
				'.sessionCard__trailing .sessionsListItem__consultingTypeIcon--nearbyLabel'
			)!
		);
		await expect(
			Math.abs(labelRange.getBoundingClientRect().right - menu.right)
		).toBeLessThan(0.5);
		const thirdLineCentre =
			clip.top +
			CARD_RING_REACH +
			CARD_NAME +
			CARD_LINE * 2 +
			CARD_LINE / 2;
		await expect(
			Math.abs((mail.top + mail.bottom) / 2 - thirdLineCentre)
		).toBeLessThanOrEqual(1);
		await expect(Math.round(box.bottom - CARD_BORDER - mail.bottom)).toBe(
			CARD_INSET - 4
		);

		// The left edge: a steady diagonal, never back to the card's edge.
		const subject = card.querySelector<HTMLElement>(
			'.sessionsListItem__subject'
		)!;
		const range = document.createRange();
		range.selectNodeContents(subject);
		const allLines = mergeLineRects(
			Array.from(range.getClientRects()).filter((rect) => rect.width > 0)
		);
		const lines = allLines.filter((rect) => rect.top < clip.bottom - 0.5);
		await expect(lines.length).toBeGreaterThan(0);
		await expect(lines.length).toBeLessThanOrEqual(CARD_LINES);
		for (const [lineIndex, line] of lines.entries()) {
			await expect(Math.round(line.left - avatar.left)).toBe(
				CARD_LINE_LEFT[lineIndex]
			);
			await expect(line.bottom).toBeLessThanOrEqual(clip.bottom + 0.5);
		}
		// Every line — and the name — ends at the pill's right edge at the
		// latest, so a menu 6 px beside the pill covers no text.
		for (const line of lines) {
			await expect(line.right).toBeLessThanOrEqual(menu.right + 0.5);
		}
		await expect(name.right).toBeLessThanOrEqual(menu.right + 0.5);
		// From the second line on: clear of the Mail column.
		for (const line of lines.slice(1)) {
			await expect(line.right).toBeLessThanOrEqual(
				mail.left - CARD_MAIL_CLEARANCE + 0.5
			);
		}

		// Thread and voice: the glyph, and no word for it.
		const glyphs = Array.from(
			subject.querySelectorAll<SVGElement>(
				'.sessionsListItem__previewGlyph'
			)
		);
		await expect(
			glyphs.map((glyph) =>
				glyph.classList.contains(
					'sessionsListItem__previewGlyph--thread'
				)
					? 'thread'
					: 'voice'
			)
		).toEqual(preview.glyphs ?? []);
		for (const glyph of glyphs) {
			await expect(glyph.getAttribute('aria-label')).toBeTruthy();
			// A fixed-id <mask> in the SVG hides every copy after the first on a page.
			await expect(glyph.querySelector('mask, [mask]')).toBeNull();
			await expect(glyph.getBoundingClientRect().width).toBeGreaterThan(
				0
			);
		}

		// Truncation: the clamp hides lines rather than removing them, so
		// counting all line boxes shows whether the text runs past three.
		const flow = card.querySelector<HTMLElement>('.sessionCard__flow')!;
		await expect(
			getComputedStyle(flow).getPropertyValue('-webkit-line-clamp')
		).toBe(String(CARD_LINES));
		// Only preview lines may sit inside the clamp: WebKit counts the name as one of the
		// three lines (Chromium does not) and misplaces the ellipsis.
		await expect(
			flow.querySelector('.sessionsListItem__username')
		).toBeNull();
		if (checkTruncation && preview.truncated === true) {
			await expect(lines.length).toBe(CARD_LINES);
			await expect(allLines.length).toBeGreaterThan(CARD_LINES);
		}
		if (checkTruncation && preview.truncated === false) {
			await expect(allLines.length).toBeLessThanOrEqual(CARD_LINES);
		}
	}
};

export const CardLayout: Story = {
	name: 'Karte — Umfluss um den Avatar, drei Zeilen, Mail unter dem Knopf',
	render: () => {
		seedCardPreviews();
		return <CardGallery />;
	},
	play: async ({ canvasElement }) => {
		await expectCardLayout(canvasElement, {
			checkTruncation: true,
			selected: true
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * The same cards at 390 px, resting instead of selected. Below 900 px the
 * menu pill moves 6 px further out (`__rowRight` pads 4 px instead of 10),
 * and Mail follows it.
 */
export const CardLayoutOnThePhone: Story = {
	name: 'Karte — 390 px, Mail folgt dem Knopf',
	globals: { viewport: { value: 'phone390' } },
	// Another route, so these cards rest (1 px border) where the desktop
	// story's are selected (2 px) — the height must not care.
	parameters: {
		router: {
			initialPath: '/sessions/consultant/sessionView'
		}
	},
	render: () => {
		seedCardPreviews();
		return <CardGallery />;
	},
	play: async ({ canvasElement }) =>
		expectCardLayout(canvasElement, {
			checkTruncation: false,
			selected: false
		})
};

/**
 * Frank (1 Dec 2026): with conversation, supervision and list open the list
 * is about 200 px wide. Up to 340 px of card width the card stacks: name and preview no
 * longer wrap around avatar and marks, the preview ends with an ellipsis on
 * its last line, the marks get a row of their own (Mail rightmost), and the
 * topic beside a postcode becomes a dot.
 */
const NARROW_WIDTHS = [200, 260, 340, 420] as const;
const NARROW_ROWS = [
	{ key: 'long', medium: 'VIDEO', supervised: true },
	{ key: 'short', medium: 'CHAT', supervised: false },
	{ key: 'unbroken', medium: undefined, supervised: false }
] as const;

const overlaps = (a: DOMRect, b: DOMRect) =>
	a.left < b.right - 0.5 &&
	b.left < a.right - 0.5 &&
	a.top < b.bottom - 0.5 &&
	b.top < a.bottom - 0.5;

export const NarrowListCards: Story = {
	name: 'Karte — schmale Liste 200 / 260 / 340 px, 420 px wie bisher: gestapelt, nichts liegt auf dem Text',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedCardPreviews();
		return (
			<div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
				{NARROW_WIDTHS.map((width) => (
					<div
						key={width}
						data-width={width}
						style={{ ...listShell, width, margin: 0 }}
					>
						{NARROW_ROWS.map((row, index) => (
							<RuntimeSessionListItem
								key={row.key}
								sessionOverrides={{
									id: 4600 + index,
									matrixRoomId: cardRoomId(row.key),
									...(row.medium
										? ({
												directLinkMedium: row.medium
											} as object)
										: {}),
									...(row.supervised
										? {
												supervision: {
													supervisedByMe: false,
													supervisorConsultantIds: [
														SUPERVISOR_ID
													],
													supervisorDisplayNames: [
														'Sabine Supervisor'
													]
												}
											}
										: {})
								}}
							/>
						))}
					</div>
				))}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.sessionCard__preview').length
			).toBe(NARROW_WIDTHS.length * NARROW_ROWS.length)
		);
		// 420 px keeps the wide layout (text flows around the marks).
		const narrowCards = [
			...canvasElement.querySelectorAll<HTMLElement>('[data-width]')
		]
			.filter((column) => Number(column.dataset.width) <= 340)
			.flatMap((column) => [
				...column.querySelectorAll<HTMLElement>('.sessionsListItem')
			]);
		for (const card of narrowCards) {
			const name = card.querySelector<HTMLElement>('.sessionCard__name')!;
			const preview = card.querySelector<HTMLElement>(
				'.sessionCard__preview'
			)!;
			const marks = [
				...card.querySelectorAll<HTMLElement>(
					'.sessionCard__trailing > *'
				)
			];
			const head = [
				...card.querySelectorAll<HTMLElement>(
					'.sessionsListItem__topicPostcodeGroup, .sessionsListItem__date, .sessionsListItem__menuIcon'
				)
			];
			const cardRect = card.getBoundingClientRect();
			// Name: one line, ends with an ellipsis instead of wrapping.
			await expect(
				getComputedStyle(name.firstElementChild as Element).whiteSpace
			).toBe('nowrap');
			// No mark lies on the name or the preview, and each is a 40 px target.
			for (const mark of marks) {
				const rect = mark.getBoundingClientRect();
				await expect(overlaps(rect, name.getBoundingClientRect())).toBe(
					false
				);
				await expect(
					overlaps(rect, preview.getBoundingClientRect())
				).toBe(false);
				await expect(rect.width).toBeGreaterThanOrEqual(40);
				await expect(rect.height).toBeGreaterThanOrEqual(40);
				await expect(rect.right).toBeLessThanOrEqual(cardRect.right);
			}
			// Mail stays rightmost.
			if (marks.length > 1) {
				await expect(
					marks[marks.length - 1].classList.contains(
						'sessionsListItem__consultingTypeIcon'
					)
				).toBe(true);
			}
			// Tag, date and menu never overlap each other.
			for (const [i, a] of head.entries()) {
				for (const b of head.slice(i + 1)) {
					await expect(
						overlaps(
							a.getBoundingClientRect(),
							b.getBoundingClientRect()
						)
					).toBe(false);
				}
				await expect(
					a.getBoundingClientRect().right
				).toBeLessThanOrEqual(cardRect.right);
			}
			// A long message ends with an ellipsis on its last line.
			await expect(
				getComputedStyle(preview).getPropertyValue('-webkit-line-clamp')
			).toBe('3');
		}
	}
};

/** FE#1115: the advice seeker's unaccepted row holds the bare magnet, and nothing clips its beam. */
export const AskerSearchingRow: Story = {
	name: 'Ratsuchende wartet — Magnet im Avatar-Platz (FE#1115)',
	render: () => {
		seedMatrixRoom(0);
		return <RuntimeSessionListItem asSearchingAsker />;
	},
	play: async ({ canvasElement }) => {
		const magnet = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.consultantSearchLoader'
			);
			expect(element).toBeTruthy();
			return element!;
		});
		// It stands in the 48 px avatar slot at the naked size, 40 px.
		settleCardEntrance(canvasElement);
		const box = magnet.getBoundingClientRect();
		await expect(Math.round(box.width)).toBe(40);
		const slot = canvasElement
			.querySelector<HTMLElement>('.sessionsListItem__icon')!
			.getBoundingClientRect();
		await expect(Math.round(slot.width)).toBe(48);
		// Nothing is painted behind the magnet.
		await expect(getComputedStyle(magnet).backgroundColor).toBe(
			'rgba(0, 0, 0, 0)'
		);

		// The beam points right into the card, so its corner clip never reaches it.
		// Measured at the end of the flight.
		const card = canvasElement.querySelector<HTMLElement>(
			'.sessionsListItem__content'
		)!;
		await expect(
			card.classList.contains('consultantSearchLoaderHost')
		).toBe(true);
		const sweep = magnet.querySelector<HTMLElement>(
			'.consultantSearchLoader__sweep'
		)!;
		const beam = magnet.querySelector<HTMLElement>(
			'.consultantSearchLoader__beam'
		)!;
		await expect(beam).toBeTruthy();
		magnet.classList.add('consultantSearchLoader--pulsing');
		sweep.getAnimations().forEach((animation) => animation.pause());
		// Reduced motion removes the beam animation: nothing to fly, so the
		// flight-end geometry below only applies when it runs.
		const beamAnimations = beam.getAnimations();
		if (beamAnimations.length > 0) {
			const flight = Number(
				beamAnimations[0].effect!.getTiming().duration
			);
			beamAnimations.forEach((animation) => {
				animation.pause();
				animation.currentTime = flight;
			});
			const beamBox = beam.getBoundingClientRect();
			const cardBox = card.getBoundingClientRect();
			await expect(beamBox.right).toBeGreaterThan(box.right);
			await expect(beamBox.right).toBeLessThan(cardBox.right);
			await expect(beamBox.top).toBeGreaterThan(cardBox.top);
			await expect(beamBox.bottom).toBeLessThan(cardBox.bottom);
		}
		magnet.classList.remove('consultantSearchLoader--pulsing');
	}
};

/* ------------------------------------------------------------------ *
 * Card states — each one the real component, selected by route and data
 * ------------------------------------------------------------------ */

const PRIMARY = 'rgb(165, 0, 10)';
const KIND_GREY = 'rgb(77, 86, 96)'; // --m3-secondary: Mail, Kreis, Interna
const PRIMARY_CONTAINER = 'rgb(204, 30, 28)';
const ON_PRIMARY_CONTAINER = 'rgb(255, 226, 222)';

/** Waits for the row to render and ends its entrance, so colours are read settled. */
const settledRows = async (canvasElement: HTMLElement, count = 1) => {
	const rows = await waitFor(() => {
		const found = Array.from(
			canvasElement.querySelectorAll<HTMLElement>('.sessionsListItem')
		);
		expect(found).toHaveLength(count);
		return found;
	});
	settleCardEntrance(canvasElement);
	return rows;
};

const part = (row: HTMLElement, selector: string) => {
	const element = row.querySelector<HTMLElement>(selector);
	expect(element, selector).not.toBeNull();
	return element!;
};

/** Real group members: the first two people and the hidden-member count. */
/** `chip`: the topic chip's text, or null for an Interna card, which has none. */
const expectGroupRow = async (
	row: HTMLElement,
	name: string,
	count = 3,
	chip: string | null = null
) => {
	await expect(row.classList.contains('sessionsListItem--groupChat')).toBe(
		true
	);
	if (chip === null) {
		await expect(row.querySelector('.sessionsListItem__topic')).toBeNull();
	} else {
		await expect(part(row, '.sessionsListItem__topic').textContent).toBe(
			chip
		);
	}
	// Frank, 1 Dec 2026: up to three faces, then a "+N" badge on the last one.
	await waitFor(() =>
		expect(
			row.querySelectorAll('[data-cy="participant-avatar"]')
		).toHaveLength(Math.min(count, 3))
	);
	const badge = row.querySelector('[data-cy="participant-overflow"]');
	if (count > 3) await expect(badge?.textContent).toBe(`+${count - 3}`);
	else await expect(badge).toBeNull();
	await expect(
		row.querySelector('[data-user-id^="placeholder-"]')
	).toBeNull();
	await expect(part(row, '.sessionsListItem__username').textContent).toBe(
		name
	);
};

/**
 * FE#2546 (Frank, 2026-11-25): four Mail-Beratung cases of one counsellor.
 * The first came in by mail; the others through the counsellor's video, audio
 * and chat Direkteinladung. Every card says "Mail"; a direct invitation adds a
 * quiet channel tag (Video / Audio / Chat). Until FE#2546 the card replaced
 * "Mail" with "Videoanruf", "Audioanruf" or "Direkteinladung" (FE#1952).
 */
const DIRECT_LINK_ROWS = [
	{ id: 4501, medium: undefined, user: 'ruhiges_yak' },
	{ id: 4502, medium: 'VIDEO', user: 'sonnenblume_47' },
	{ id: 4503, medium: 'AUDIO', user: 'blauer_reiher' },
	{ id: 4504, medium: 'CHAT', user: 'stiller_fuchs' }
] as const;

export const DirectLinkConversations: Story = {
	name: 'Direct-invitation cases are Mail (FE#2546)',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				{DIRECT_LINK_ROWS.map((row, index) => (
					<RuntimeCard
						key={row.id}
						index={index}
						grouped
						isGroupStart={index === 0}
						isGroupEnd={index === DIRECT_LINK_ROWS.length - 1}
						item={runtimeSessionItem({
							sessionOverrides: {
								id: row.id,
								matrixRoomId: `!direct-${row.id}:matrix.example.org`,
								lastMessage: 'Hallo, ich warte im Anruf.',
								...({ directLinkMedium: row.medium } as object)
							},
							userOverrides: { username: row.user }
						})}
					/>
				))}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const rows = await settledRows(canvasElement, DIRECT_LINK_ROWS.length);
		for (const [index, row] of rows.entries()) {
			await expect(
				part(row, '.sessionsListItem__consultingTypeIcon--nearbyLabel')
					.textContent
			).toBe('Mail');
			// Frank (1 Dec 2026): the channel is an icon left of "Mail",
			// nothing follows the kind.
			const channel = row.querySelector<HTMLElement>(
				'[data-testid="direct-link-channel"]'
			);
			const medium = DIRECT_LINK_ROWS[index].medium;
			if (medium) {
				await expect(channel?.dataset.medium).toBe(medium);
			} else {
				await expect(channel).toBeNull();
			}
			await expect(
				part(row, '.sessionCard__trailing').lastElementChild
			).toBe(part(row, '.sessionsListItem__consultingTypeIcon--nearby'));
		}
	}
};

/**
 * FE#2546: the selected video direct-invitation card. The channel icon keeps
 * its colour; the active card's black-to-red filter must not repaint it.
 */
export const DirectLinkConversationSelected: Story = {
	name: 'Direct-invitation case — selected (FE#2546)',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView/session/4502' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				sessionOverrides={{
					id: 4502,
					...({ directLinkMedium: 'VIDEO' } as object)
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expect(row.classList.contains('sessionsListItem--active')).toBe(
			true
		);
		const channel = part(row, '[data-testid="direct-link-channel"]');
		const glyph = part(channel, 'svg');
		await expect(getComputedStyle(glyph).filter).toBe('none');
		await expect(getComputedStyle(glyph).color).toBe(
			getComputedStyle(channel).color
		);
	}
};

/**
 * Frank (1 Dec 2026), extreme case: supervision, Direkteinladung channel and
 * "Mail" side by side under a three-line preview and a long name. The preview
 * flows diagonally around the avatar, so each line must end before the marks
 * on its own height, and the name before the ⋮ column. 390 px phone.
 */
const CROWDED_MESSAGE =
	'Guten Morgen, ich wollte mich nochmal melden, weil der Termin beim Amt verschoben wurde und ich jetzt nicht weiß, ob die Unterlagen bis Freitag reichen oder ob ich noch etwas nachreichen muss.';

const CROWDED_ROWS = [
	{
		id: 4701,
		medium: 'VIDEO',
		supervised: true,
		user: 'QA1772 Springfield 1185902 Langname'
	},
	{
		id: 4702,
		medium: 'CHAT',
		supervised: false,
		user: 'antelope_devon_3954_mit_langem_namen'
	},
	{
		id: 4703,
		medium: undefined,
		supervised: true,
		user: 'schneeeule_wilhelmine_4821'
	}
] as const;

/**
 * The preview's visible line boxes, read from the text itself (the flow is
 * diagonal). Line-clamped lines stay in layout below the clip box, so only
 * boxes inside the flow's visible area count.
 */
const previewLineRects = (row: HTMLElement) => {
	const clip = part(row, '.sessionCard__flow').getBoundingClientRect();
	const range = document.createRange();
	range.selectNodeContents(part(row, '.sessionCard__preview'));
	return Array.from(range.getClientRects()).filter(
		// Text lines only: the preview's own block box spans all of them.
		(rect) =>
			rect.width > 1 && rect.height < 24 && rect.top < clip.bottom - 1
	);
};

export const CrowdedTrailingMarks: Story = {
	name: 'Mail — Supervision + Kanal + 3 Zeilen (Extremfall)',
	globals: { viewport: { value: 'phone390' } },
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		const matrix = seedMatrixRoom(0);
		for (const row of CROWDED_ROWS) {
			matrix.setMessage(
				`!crowded-${row.id}:matrix.example.org`,
				CROWDED_MESSAGE
			);
		}
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				{CROWDED_ROWS.map((row, index) => (
					<RuntimeCard
						key={row.id}
						index={index}
						grouped
						isGroupStart={index === 0}
						isGroupEnd={index === CROWDED_ROWS.length - 1}
						item={runtimeSessionItem({
							sessionOverrides: {
								id: row.id,
								matrixRoomId: `!crowded-${row.id}:matrix.example.org`,
								lastMessage: CROWDED_MESSAGE,
								...(row.medium
									? ({
											directLinkMedium: row.medium
										} as object)
									: {}),
								...(row.supervised
									? {
											supervision: {
												supervisedByMe: false,
												supervisorConsultantIds: [
													SUPERVISOR_ID
												],
												supervisorDisplayNames: [
													'Sabine Supervisor'
												]
											}
										}
									: {})
							},
							userOverrides: {
								username: row.user,
								displayName: row.user
							}
						})}
					/>
				))}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const rows = await settledRows(canvasElement, CROWDED_ROWS.length);
		for (const [index, row] of rows.entries()) {
			const spec = CROWDED_ROWS[index];
			await waitFor(() =>
				expect(
					part(row, '.sessionCard__preview').textContent
				).toContain('Guten Morgen')
			);
			const trailing = part(row, '.sessionCard__trailing');
			// Supervision and channel sit left of "Mail"; nothing follows it.
			await expect(trailing.lastElementChild).toBe(
				part(row, '.sessionsListItem__consultingTypeIcon--nearby')
			);
			await expect(
				!!row.querySelector('[data-testid="supervision-indicator"]')
			).toBe(spec.supervised);
			await expect(
				!!row.querySelector('[data-testid="direct-link-channel"]')
			).toBe(!!spec.medium);

			// ADR-023: Supervision is a button, the channel an info mark,
			// the kind icon decoration next to its word.
			await expectMarkRule(trailing);
			await expect(
				part(row, '.sessionCard__trailing').querySelectorAll('button')
					.length
			).toBe(spec.supervised ? 1 : 0);

			// At most three preview lines, and none runs under the marks.
			const lines = previewLineRects(row);
			const tops = new Set(lines.map((rect) => Math.round(rect.top / 4)));
			await expect(tops.size).toBeLessThanOrEqual(3);
			const marks = trailing.getBoundingClientRect();
			for (const rect of lines) {
				const sharesHeight =
					rect.bottom > marks.top + 1 && rect.top < marks.bottom - 1;
				if (sharesHeight) {
					await expect(rect.right).toBeLessThanOrEqual(
						marks.left + 1
					);
				}
			}

			// The long name ends before the ⋮ menu column.
			await expect(
				part(row, '.sessionsListItem__username').textContent
			).toBe(spec.user);
			const name = part(
				row,
				'.sessionCard__name'
			).getBoundingClientRect();
			const menu = part(
				row,
				'.sessionsListItem__menuIcon'
			).getBoundingClientRect();
			await expect(name.right).toBeLessThanOrEqual(menu.left + 1);
		}
	}
};

/**
 * FE#1870: two Erstanfragen. The first came in through the agency link
 * (Beratungsstellen-Link) and carries the label; the second came through the
 * postal-code search and does not.
 */
const AGENCY_LINK_ROWS = [
	{ id: 4601, viaAgencyLink: true, user: 'heller_kranich' },
	{ id: 4602, viaAgencyLink: false, user: 'gruene_eule' }
] as const;

export const AgencyLinkEnquiries: Story = {
	name: 'Erstanfragen über Beratungsstellen-Link (FE#1870)',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionPreview' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<div style={listShell} role="list" aria-label="Erstanfragen">
				{AGENCY_LINK_ROWS.map((row, index) => (
					<RuntimeCard
						key={row.id}
						index={index}
						grouped
						isGroupStart={index === 0}
						isGroupEnd={index === AGENCY_LINK_ROWS.length - 1}
						item={runtimeSessionItem({
							sessionOverrides: {
								id: row.id,
								status: STATUS_ENQUIRY,
								matrixRoomId: `!enquiry-${row.id}:matrix.example.org`,
								...({
									viaAgencyLink: row.viaAgencyLink
								} as object)
							},
							userOverrides: { username: row.user }
						})}
					/>
				))}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll(
					'[data-testid="agency-link-label"]'
				)
			).toHaveLength(1)
		);
	}
};

/** Resting consultant card: topic and postcode as one pill, Mail, alias preview in italics. */
export const ConsultantUnselected: Story = {
	name: 'Beratung — nicht ausgewählt',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedMatrixRoom(2);
		return (
			<RuntimeSessionListItem
				sessionOverrides={{ lastMessageType: 'FURTHER_STEPS' }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expect(row.classList.contains('sessionsListItem--active')).toBe(
			false
		);
		const card = part(row, '.sessionsListItem__content');
		await expect(getComputedStyle(card).borderTopWidth).toBe('1px');
		const group = part(row, '.sessionsListItem__topicPostcodeGroup');
		await expect(part(group, '.sessionsListItem__topic').textContent).toBe(
			'Familienberatung'
		);
		await expect(
			part(group, '.sessionsListItem__postcode').textContent
		).toBe('12345');
		await expect(
			part(row, '.sessionsListItem__consultingTypeIcon--nearbyLabel')
				.textContent
		).toBe('Mail');
		const subject = part(row, '.sessionsListItem__subject');
		await expect(
			subject.classList.contains(
				'sessionsListItem__subject--aliasMessage'
			)
		).toBe(true);
		await expect(subject.textContent).toBe('So geht es weiter');
		await expect(getComputedStyle(subject).fontStyle).toBe('italic');
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** #597: the selected card carries a 2 px primary ring; its chips turn primary-container. */
export const ConsultantSelected: Story = {
	name: 'Beratung — ausgewählt (#597)',
	render: () => {
		seedMatrixRoom(2);
		return <RuntimeSessionListItem />;
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expect(row.classList.contains('sessionsListItem--active')).toBe(
			true
		);
		const card = getComputedStyle(part(row, '.sessionsListItem__content'));
		await waitFor(() => expect(card.borderTopColor).toBe(PRIMARY));
		await expect(card.borderTopWidth).toBe('2px');
		const topic = getComputedStyle(part(row, '.sessionsListItem__topic'));
		await expect(topic.backgroundColor).toBe(PRIMARY_CONTAINER);
		// The global topic tag token (--oriso-topic-tag-active-fg).
		await expect(topic.color).toBe(ON_PRIMARY_CONTAINER);
		const postcode = getComputedStyle(
			part(row, '.sessionsListItem__postcode')
		);
		await expect(postcode.borderTopColor).toBe(PRIMARY_CONTAINER);
		await expect(postcode.color).toBe(PRIMARY_CONTAINER);
		await expect(
			getComputedStyle(
				part(row, '.sessionsListItem__consultingTypeIcon--nearbyLabel')
			).color
		).toBe(KIND_GREY);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * FE#1134 selection ring contract: selected at rest shows the quiet 1 px
 * ring; selected AND focused shows 2 px in the active colour, same box size.
 */
export const SelectionRingRestAndFocused: Story = {
	name: 'Selection ring — rest 1 px, focused 2 px (FE#1134)',
	render: () => {
		seedMatrixRoom(2);
		// The grouped card, as the conversation list renders it.
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeSessionItem()}
					userData={runtimeViewer()}
					grouped
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		const card = part(row, '.sessionsListItem__content');
		(document.activeElement as HTMLElement | null)?.blur();
		await waitFor(() => expectSelectionRing(card, 'rest'));
		const rest = card.getBoundingClientRect();
		card.focus();
		await waitFor(() => expectSelectionRing(card, 'focused'));
		const focused = card.getBoundingClientRect();
		await expect(focused.width).toBeCloseTo(rest.width, 0);
		await expect(focused.height).toBeCloseTo(rest.height, 0);
	}
};

/** #597: the open menu takes the ring; the selected card keeps its 2 px as a white border. */
export const ConsultantMenuOpen: Story = {
	name: 'Beratung — Menü offen (#597)',
	render: () => {
		seedMatrixRoom(2);
		return <RuntimeSessionListItem />;
	},
	play: async ({ canvasElement }) => {
		const { trigger, menu } = await openTheMenu(canvasElement);
		const row =
			canvasElement.querySelector<HTMLElement>('.sessionsListItem')!;
		await expect(row.classList.contains('sessionsListItem--menuOpen')).toBe(
			true
		);
		await expect(trigger.getAttribute('aria-expanded')).toBe('true');
		await expect(menu.getAttribute('role')).toBe('dialog');
		await expectOnlyTheMenuRinged(canvasElement);
		await expect(
			getComputedStyle(part(row, '.sessionsListItem__topic'))
				.backgroundColor
		).toBe(PRIMARY_CONTAINER);
		// The 32 × 48 pill, wider than tall.
		const pill = trigger.getBoundingClientRect();
		await expect(Math.round(pill.width)).toBe(48);
		await expect(Math.round(pill.height)).toBe(32);
	}
};

/** The selected card between two group rows, which learn they sit before and after it. */
export const StackedListWithSelection: Story = {
	name: 'Liste — Auswahl zwischen zwei Gruppen',
	render: () => {
		seedMatrixRoom(2);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					index={0}
					isBeforeActive
					item={runtimeGroupChat({ id: 5501, name: 'New Redeploy' })}
				/>
				<RuntimeCard index={1} item={runtimeSessionItem()} />
				<RuntimeCard
					index={2}
					isAfterActive
					item={runtimeGroupChat({ id: 5502, name: 'Teamrunde' })}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [before, selected, after] = await settledRows(canvasElement, 3);
		await expect(
			[before, selected, after].map((row) =>
				row.classList.contains('sessionsListItem--active')
			)
		).toEqual([false, true, false]);
		// An untyped group row is internal and carries the internal icon.
		await expect(
			before.querySelector(
				'.sessionsListItem__consultingTypeIcon--internal'
			)
		).not.toBeNull();
		await expect(
			before.classList.contains('sessionsListItem--beforeActive')
		).toBe(true);
		await expect(
			after.classList.contains('sessionsListItem--afterActive')
		).toBe(true);
		// No extra gap: the 24 px card spacing holds on both sides of the selection.
		const box = (row: HTMLElement) =>
			part(row, '.sessionsListItem__content').getBoundingClientRect();
		await expect(Math.round(box(selected).top - box(before).bottom)).toBe(
			24
		);
		await expect(Math.round(box(after).top - box(selected).bottom)).toBe(
			24
		);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** Selection follows the route like the real list: the group flags come
 * from the same route-derived active item the card uses, so opening a
 * card's menu (no navigation) never moves the group boundaries. */
function GroupedRows({ cards }: { cards: ListItemInterface[] }) {
	const { isActive } = useActiveListItem();
	const active = cards.findIndex((item) => {
		const room = item.chat ?? item.session;
		return isActive({ groupId: room?.matrixRoomId, sessionId: room?.id });
	});
	return (
		<>
			{cards.map((item, index) => (
				<div key={index}>
					<RuntimeCard
						index={index}
						item={item}
						grouped
						isBeforeActive={index === active - 1}
						isAfterActive={active !== -1 && index === active + 1}
						isGroupStart={index === 0 || index === active + 1}
						isGroupEnd={
							index === cards.length - 1 || index === active - 1
						}
					/>
				</div>
			))}
		</>
	);
}

// The route (story parameter `router.initialPath`) decides the open card.
const groupedRows = (cards: ListItemInterface[]) => (
	<GroupedRows cards={cards} />
);

const cardStyle = (row: HTMLElement) =>
	getComputedStyle(part(row, '.sessionsListItem__content'));
const cardBox = (row: HTMLElement) =>
	part(row, '.sessionsListItem__content').getBoundingClientRect();
const REST_OUTLINE = 'rgb(255, 180, 170)'; // --m3-primary-fixed-dim
const FOCUS_RING = 'rgb(165, 0, 10)'; // --m3-primary

/**
 * Grouped list (Figma 316-17441 / 8609-31260): unselected cards sit flush in
 * one group with a single white hairline, 24px corners only at the group
 * ends. The selected card leaves the group with 6px on both sides. Its ring
 * follows the focus: 1px calm outline while the focus is elsewhere, 2px red
 * while the card holds it; a keyboard-focused neighbour takes the ring.
 */
export const GroupedListWithSelection: Story = {
	name: 'Liste — gruppiert, Auswahl dazwischen (Ring folgt Fokus)',
	render: () => {
		seedMatrixRoom(2);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				{groupedRows([
					runtimeGroupChat({ id: 5601, name: 'Elternrunde' }),
					runtimeGroupChat({ id: 5602, name: 'New Redeploy' }),
					runtimeSessionItem(),
					runtimeGroupChat({ id: 5603, name: 'Teamrunde' }),
					runtimeGroupChat({
						id: 5604,
						name: 'Selbsthilfe Mitte'
					})
				])}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const rows = await settledRows(canvasElement, 5);
		const [first, before, selected, after, last] = rows;
		await expect(
			rows.map((row) =>
				row.classList.contains('sessionsListItem--active')
			)
		).toEqual([false, false, true, false, false]);

		// Flush inside a group, 6px around the selected card.
		await expect(
			Math.round(cardBox(before).top - cardBox(first).bottom)
		).toBe(0);
		await expect(
			Math.round(cardBox(selected).top - cardBox(before).bottom)
		).toBe(6);
		await expect(
			Math.round(cardBox(after).top - cardBox(selected).bottom)
		).toBe(6);
		await expect(
			Math.round(cardBox(last).top - cardBox(after).bottom)
		).toBe(0);

		// One hairline between neighbours, never two.
		await expect(cardStyle(before).borderTopWidth).toBe('0px');
		await expect(cardStyle(last).borderTopWidth).toBe('0px');

		// Corners: rounded only where a group starts or ends.
		await expect(cardStyle(first).borderTopLeftRadius).toBe('24px');
		await expect(cardStyle(first).borderBottomLeftRadius).toBe('0px');
		await expect(cardStyle(before).borderBottomLeftRadius).toBe('24px');
		await expect(cardStyle(after).borderTopLeftRadius).toBe('24px');
		await expect(cardStyle(after).borderBottomLeftRadius).toBe('0px');
		await expect(cardStyle(last).borderBottomLeftRadius).toBe('24px');
		await expect(cardStyle(selected).borderTopLeftRadius).toBe('24px');

		// Focus elsewhere: calm 1px outline on the selected card.
		await waitFor(() =>
			expect(cardStyle(selected).borderTopColor).toBe(REST_OUTLINE)
		);
		await expect(cardStyle(selected).borderTopWidth).toBe('1px');

		// Focus on the selected card: the full 2px ring, size unchanged.
		const restingHeight = cardBox(selected).height;
		part(selected, '.sessionsListItem__content').focus();
		await waitFor(() =>
			expect(cardStyle(selected).borderTopColor).toBe(FOCUS_RING)
		);
		await expect(cardStyle(selected).boxShadow).toContain('inset');
		await expect(cardBox(selected).height).toBe(restingHeight);

		// The focus moves on: the ring goes with it, the selected card calms down.
		const neighbourHeight = cardBox(after).height;
		part(after, '.sessionsListItem__content').focus();
		await waitFor(() =>
			expect(cardStyle(selected).borderTopColor).toBe(REST_OUTLINE)
		);
		await waitFor(() =>
			expect(cardStyle(after).boxShadow).toContain('inset')
		);
		await expect(cardBox(after).height).toBe(neighbourHeight);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** Short list, nothing selected: the last card is rounded at the bottom too. */
export const GroupedShortList: Story = {
	name: 'Liste — gruppiert, kurze Liste ohne Auswahl',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedMatrixRoom(2);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				{groupedRows([
					runtimeGroupChat({ id: 5701, name: 'Elternrunde' }),
					runtimeSessionItem(),
					runtimeGroupChat({ id: 5702, name: 'Teamrunde' })
				])}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [first, middle, last] = await settledRows(canvasElement, 3);
		await expect(
			Math.round(cardBox(middle).top - cardBox(first).bottom)
		).toBe(0);
		await expect(cardStyle(first).borderTopLeftRadius).toBe('24px');
		await expect(cardStyle(middle).borderTopLeftRadius).toBe('0px');
		await expect(cardStyle(middle).borderBottomLeftRadius).toBe('0px');
		await expect(cardStyle(last).borderBottomRightRadius).toBe('24px');
	}
};

/** Ten cards: the selection moves with each click and the groups re-form. */
export const GroupedLongList: Story = {
	name: 'Liste — gruppiert, zehn Karten (Auswahl wandert)',
	render: () => {
		seedMatrixRoom(2);
		const cards = Array.from({ length: 10 }, (_, i) =>
			i === 4
				? runtimeSessionItem()
				: runtimeGroupChat({ id: 5800 + i, name: `Runde ${i + 1}` })
		);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				{groupedRows(cards)}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const rows = await settledRows(canvasElement, 10);
		const radii = () =>
			rows.map((row) => {
				const s = cardStyle(row);
				return `${s.borderTopLeftRadius}/${s.borderBottomLeftRadius}`;
			});

		// Cards 5..9 form one group; 2..4 are square inside their group.
		await expect(radii()[0]).toBe('24px/0px');
		await expect(radii()[2]).toBe('0px/0px');
		await expect(radii()[3]).toBe('0px/24px');
		await expect(radii()[5]).toBe('24px/0px');
		await expect(radii()[9]).toBe('0px/24px');

		// Select the eighth card: its neighbours close and open the groups.
		await userEvent.click(part(rows[7], '.sessionsListItem__content'));
		await waitFor(() =>
			expect(rows[7].classList.contains('sessionsListItem--active')).toBe(
				true
			)
		);
		await expect(
			rows.filter((r) => r.classList.contains('sessionsListItem--active'))
		).toHaveLength(1);
		// The corners ease in (200 ms): read them once they have settled.
		await waitFor(() => expect(radii()[6]).toBe('0px/24px'));
		await waitFor(() => expect(radii()[8]).toBe('24px/0px'));
		await expect(radii()[4]).toBe('0px/0px');
		await expect(radii()[9]).toBe('0px/24px');
		await waitFor(() => expect(radii()[7]).toBe('24px/24px'));
	}
};

/** A group chat explicitly typed `AGENCY_COUNSELLING` shows the team icon. */
export const GroupChatRow: Story = {
	name: 'Gruppe — Beratungsstelle (Team-Symbol)',
	render: () => {
		seedMatrixRoom(2).setMessage(
			'!storybook-group-5501:matrix.example.org',
			'Willkommen in der Teamrunde'
		);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({
						id: 5501,
						name: 'New Redeploy',
						conversationType: 'AGENCY_COUNSELLING',
						lastMessage: 'Willkommen in der Teamrunde'
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expectGroupRow(row, 'New Redeploy', 3, 'kein Thema gewählt');
		// The production preview reads the seeded decrypted Matrix event.
		await expect(part(row, '.sessionsListItem__subject').textContent).toBe(
			'Willkommen in der Teamrunde'
		);
		await expect(
			part(row, '.sessionsListItem__consultingTypeIcon--team')
		).toBeTruthy();
		// The team icon does not make this row a scheduled circle: the menu
		// (Interna P0, 1 Dec 2026: every counsellor group card has one) offers
		// group info, never the circle settings.
		await userEvent.click(part(row, '.sessionsListItem__menuIcon'));
		await waitFor(() =>
			expect(
				document.querySelector(
					'[data-cy="session-list-menu-group-info"]'
				)
			).not.toBeNull()
		);
		await expect(
			document.querySelector(
				'[data-cy="session-list-menu-chat-settings"]'
			)
		).toBeNull();
		await userEvent.keyboard('{Escape}');
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** No topic chosen: the postcode stands alone as a full pill. */
export const PostcodeOnly: Story = {
	name: 'Beratung — nur Postleitzahl',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedMatrixRoom(2);
		return (
			<RuntimeSessionListItem
				sessionOverrides={{ topic: undefined, postcode: 99322 }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expect(row.querySelector('.sessionsListItem__topic')).toBeNull();
		const postcode = part(row, '.sessionsListItem__postcode--standalone');
		await expect(postcode.textContent).toBe('99322');
		await expect(getComputedStyle(postcode).borderLeftWidth).toBe('1px');
		await expect(
			part(row, '.sessionsListItem__consultingTypeIcon--nearbyLabel')
				.textContent
		).toBe('Mail');
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** 390 px: a long topic truncates, the menu closes on Escape and on Tab past its last entry, Enter opens the chat. */
export const InteractiveMenuAndLongContent: Story = {
	name: 'Beratung — 390 px, langes Thema, Menü per Tastatur',
	globals: { viewport: { value: 'phone390' } },
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedMatrixRoom(2);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					index={0}
					item={runtimeSessionItem({
						lastMessage: 'Anfrage gesendet',
						sessionOverrides: { topic: longTopic }
					})}
				/>
				<RuntimeCard
					index={1}
					item={runtimeSessionItem({
						lastMessage: 'Hubi, schau dir das mal an!',
						sessionOverrides: {
							id: 4402,
							matrixRoomId: 'storybook-runtime-room-4402',
							topic: addictionTopic,
							postcode: 99322
						},
						userOverrides: {
							username: 'ludwig-bonn@example.invalid',
							displayName: 'Ludwig Bonn'
						}
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [first, second] = await settledRows(canvasElement, 2);

		// The long topic is cut with an ellipsis instead of pushing the menu out.
		const topic = part(first, '.sessionsListItem__topic');
		await expect(topic.textContent).toBe(longTopic.name);
		await expect(getComputedStyle(topic).textOverflow).toBe('ellipsis');
		await expect(topic.scrollWidth).toBeGreaterThan(topic.clientWidth);
		const card = part(first, '.sessionsListItem__content');
		await expect(
			part(first, '.sessionsListItem__menuIcon').getBoundingClientRect()
				.right
		).toBeLessThanOrEqual(card.getBoundingClientRect().right);

		// Escape closes the menu and gives the keyboard back to the trigger.
		const { trigger } = await openTheMenu(canvasElement);
		await userEvent.keyboard('{Escape}');
		await waitFor(() => {
			expect(
				document.querySelector('.sessionsListItem__dropdown')
			).toBeNull();
			expect(document.activeElement).toBe(trigger);
		});

		// So does Tab past the last entry (Tab between entries walks the menu).
		await openTheMenu(canvasElement);
		await waitFor(() =>
			expect(
				document
					.querySelector('.sessionsListItem__dropdown')
					?.contains(document.activeElement)
			).toBe(true)
		);
		const menuEntries = document.querySelectorAll<HTMLElement>(
			'.sessionsListItem__dropdown button:not(:disabled), .sessionsListItem__dropdown a[href]'
		);
		menuEntries[menuEntries.length - 1]?.focus();
		await userEvent.keyboard('{Tab}');
		await waitFor(() => {
			expect(
				document.querySelector('.sessionsListItem__dropdown')
			).toBeNull();
			expect(document.activeElement).toBe(trigger);
		});

		// Enter on the card opens that chat, which selects it and only it.
		card.focus();
		await userEvent.keyboard('{Enter}');
		await waitFor(() =>
			expect(first.classList.contains('sessionsListItem--active')).toBe(
				true
			)
		);
		await expect(
			second.classList.contains('sessionsListItem--active')
		).toBe(false);
	}
};

/** Internal counsellor group (Figma 98-20465): stacked avatars and the Interna mark. */
export const InternalCounsellorChat: Story = {
	name: 'Gruppe — Interna (Figma 98-20465)',
	render: () => {
		seedMatrixRoom(2).setMessage(
			'!storybook-group-5503:matrix.example.org',
			'Das ist schon komisch mit dieser Anfrage.'
		);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({
						id: 5503,
						name: 'Anfragenkoordinierung',
						lastMessage: 'Das ist schon komisch mit dieser Anfrage.'
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expectGroupRow(row, 'Anfragenkoordinierung');
		await expect(part(row, '.sessionsListItem__subject').textContent).toBe(
			'Das ist schon komisch mit dieser Anfrage.'
		);
		await expect(
			part(row, '.sessionsListItem__consultingTypeIcon--internalLabel')
				.textContent
		).toBe('Interna');
		await expect(
			part(row, '.sessionsListItem__consultingTypeIcon--kindIcon')
		).toBeTruthy();
	}
};

/**
 * Interna P0 (Frank, 1 Dec 2026): five colleagues as three faces and "+2",
 * the Beratungsstelle as the tag (internalGroupTag.ts), the date, and the ⋮
 * menu that mirrors the room header.
 */
export const InternalGroupWithTagStackAndMenu: Story = {
	name: 'Gruppe — Interna: Beratungsstelle, drei Gesichter +2, Menü',
	render: () => {
		seedMatrixRoom(0, 5);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({
						id: 5504,
						name: 'Fallbesprechung Schulden',
						active: true,
						agencyNames: ['Ankerpunkt Moabit'],
						moderators: ['consultant-storybook', 'colleague-2']
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expectGroupRow(
			row,
			'Fallbesprechung Schulden',
			5,
			'Ankerpunkt Moabit'
		);
		await expect(part(row, '.sessionsListItem__date')).toBeTruthy();
		await userEvent.click(part(row, '.sessionsListItem__menuIcon'));
		const menu = within(document.body);
		await expect(
			await menu.findByText('Informationen & Einstellungen')
		).toBeTruthy();
		await expect(menu.getByText('Chat verlassen')).toBeTruthy();
		await expect(menu.getByText('Chat beenden')).toBeTruthy();
	}
};

// ZipTopicSelection (Mail, Figma 98-20505) has no story of its own: topic,
// postcode and Mail are `ConsultantUnselected`.

/** Anonymous live chat (Figma 287-23471): animal name, no postcode, the Live Chat mark. */
export const LiveChat: Story = {
	name: 'Live-Chat — anonym (Figma 287-23471)',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedMatrixRoom(2);
		return (
			<RuntimeSessionListItem
				lastMessage="Das soll aber einzigartig"
				sessionOverrides={{ registrationType: 'ANONYMOUS' as any }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expect(
			row.classList.contains('sessionsListItem--anonymous')
		).toBe(true);
		await expect(
			part(row, '.sessionsListItem__content').classList.contains(
				'sessionsListItem__content--anonymous'
			)
		).toBe(true);
		await expect(part(row, '.sessionsListItem__topic').textContent).toBe(
			'Familienberatung'
		);
		await expect(
			row.querySelector('.sessionsListItem__postcode')
		).toBeNull();
		await expect(part(row, '.sessionsListItem__username').textContent).toBe(
			'ruhiges Yak Kim'
		);
		const mark = part(
			row,
			'.sessionsListItem__consultingTypeIcon--liveChat'
		);
		await expect(mark.querySelector('svg')).not.toBeNull();
		await expect(
			part(mark, '.sessionsListItem__consultingTypeIcon--liveChatLabel')
				.textContent
		).toBe('Live Chat');
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * Dec 2026: a live chat the counsellor archived (or that ended) stays readable
 * in the archive until the server removes it; the card says by when. The date
 * comes from the server (`liveChatDeletionDate`), at the latest 48 hours.
 */
const liveChatInTheArchive: Story = {
	parameters: {
		router: {
			initialPath:
				'/sessions/consultant/sessionView?sessionListTab=archive'
		}
	},
	render: () => {
		seedMatrixRoom(2);
		return (
			<RuntimeSessionListItem
				lastMessage="Das soll aber einzigartig"
				sessionOverrides={{
					registrationType: 'ANONYMOUS' as any,
					status: 4 as any,
					// Midday UTC: the 6th in every time zone a test runs in.
					liveChatDeletionDate: '2026-12-06T11:00:00Z'
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expect(
			part(row, '.sessionsListItem__liveChatDeletion').textContent
		).toMatch(/06\.12/);
		await expectOrdinarySessionCards(canvasElement);
		// The note is no title line: at most two lines, clipped with an ellipsis
		// and inside the card (AGENTS.md, session cards).
		const note = part(row, '.sessionsListItem__liveChatDeletion');
		const style = getComputedStyle(note);
		await expect(style.webkitLineClamp).toBe('2');
		await expect(style.overflow).toBe('hidden');
		const card = row.getBoundingClientRect();
		const box = note.getBoundingClientRect();
		await expect(box.left).toBeGreaterThanOrEqual(card.left);
		await expect(box.right).toBeLessThanOrEqual(card.right);
	}
};

/** #2856: archiving a running Live Chat ends it for the guest; the menu says so. */
export const LiveChatMenuArchiveHint: Story = {
	...LiveChat,
	name: 'Live-Chat — Menü: Archivieren beendet auch für den Gast (#2856)',
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await userEvent.click(part(row, '.sessionsListItem__menuIcon'));
		await waitFor(() =>
			expect(
				within(document.body).getByText(/auch für den Gast beendet/)
			).toBeTruthy()
		);
		await expect(
			within(document.body).getByText(/spätestens 48 Stunden/)
		).toBeTruthy();
	}
};

export const LiveChatInTheArchive: Story = {
	...liveChatInTheArchive,
	name: 'Live-Chat im Archiv — wird spätestens am … gelöscht'
};

export const LiveChatInTheArchiveOnThePhone: Story = {
	...liveChatInTheArchive,
	name: 'Live-Chat im Archiv — 390 px',
	globals: { viewport: { value: 'phone390' } }
};

/**
 * FE#2974, ADR-049 D1: the advice seeker deleted the chat. It waits in the
 * archive, read-only, and the card says when the server deletes it. The card
 * stays an ordinary card; the date is the same two-line note as a live chat's.
 */
const pendingDeletionInTheArchive: Story = {
	parameters: {
		router: {
			initialPath:
				'/sessions/consultant/sessionView?sessionListTab=archive'
		}
	},
	render: () => {
		seedMatrixRoom(2);
		return (
			<RuntimeSessionListItem
				lastMessage="Danke für alles, ich lösche den Chat jetzt."
				sessionOverrides={{
					status: 5 as any,
					// Midday UTC: the 25th in every time zone a test runs in.
					deletionDueAt: '2026-12-25T11:00:00Z',
					deletionRequestedBy: 'ADVICE_SEEKER'
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		const note = part(row, '[data-cy="pending-deletion-list-note"]');
		await expect(note.textContent).toMatch(/25\.12\./);
		await expectOrdinarySessionCards(canvasElement);
		const style = getComputedStyle(note);
		await expect(style.webkitLineClamp).toBe('2');
		const card = row.getBoundingClientRect();
		const box = note.getBoundingClientRect();
		await expect(box.left).toBeGreaterThanOrEqual(card.left);
		await expect(box.right).toBeLessThanOrEqual(card.right);
	}
};

export const PendingDeletionInTheArchive: Story = {
	...pendingDeletionInTheArchive,
	name: 'Vom Ratsuchenden gelöscht — wird am … gelöscht (FE#2974)'
};

export const PendingDeletionInTheArchiveOnThePhoneDark: Story = {
	...pendingDeletionInTheArchive,
	name: 'Vom Ratsuchenden gelöscht — 390 px, dark (FE#2974)',
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};

/**
 * FE#1134: in dark the selected card is the deep brand fill; the Live Chat
 * label and mark take the card's own ink instead of the light-mode red.
 */
export const LiveChatSelectedDark: Story = {
	name: 'Live-Chat — selected, dark: label takes the card ink (FE#1134)',
	render: () => {
		seedMatrixRoom(2);
		return (
			<RuntimeSessionListItem
				lastMessage="Das soll aber einzigartig"
				sessionOverrides={{ registrationType: 'ANONYMOUS' as any }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const root = document.documentElement;
		const ink = 'rgb(229, 226, 225)';
		root.dataset.orisoPersonalScheme = 'dark';
		root.style.setProperty('--oriso-on-selected-surface', '#e5e2e1');
		try {
			const [row] = await settledRows(canvasElement);
			await expect(
				row.classList.contains('sessionsListItem--active')
			).toBe(true);
			const mark = part(
				row,
				'.sessionsListItem__consultingTypeIcon--liveChat'
			);
			await waitFor(() =>
				expect(
					getComputedStyle(
						part(
							mark,
							'.sessionsListItem__consultingTypeIcon--liveChatLabel'
						)
					).color
				).toBe(ink)
			);
			await expect(
				getComputedStyle(mark.querySelector('svg')!).filter
			).toBe('brightness(0) invert(1)');
		} finally {
			delete root.dataset.orisoPersonalScheme;
			root.style.removeProperty('--oriso-on-selected-surface');
		}
	}
};

/** FE#2182/#2183: a live-chat guest who has written nothing yet, waiting 12 minutes. */
const waitingLiveChatGuest = (): RuntimeSessionOptions => ({
	lastMessage: '',
	listType: SESSION_LIST_TYPES.ENQUIRY,
	sessionOverrides: {
		registrationType: 'ANONYMOUS' as any,
		status: STATUS_ENQUIRY,
		lastMessageType: null as any,
		messageDate: 0,
		// Half a minute of slack, so a slow render still reads 12.
		createDate: new Date(Date.now() - 12.5 * 60 * 1000).toISOString()
	}
});

/**
 * Checks the "name only" card: no ⋮ menu, the top row still as high as the
 * menu pill, the name centred on the avatar, the Live Chat mark centred on
 * its label, and the waiting time in the date's place.
 */
const expectNameOnlyCard = async (canvasElement: HTMLElement) => {
	const [row] = await settledRows(canvasElement);
	await expect(row.querySelector('.sessionsListItem__menuIcon')).toBeNull();
	await expect(
		part(row, '.sessionsListItem__rowRight').getBoundingClientRect().height
	).toBeGreaterThanOrEqual(32);
	await expect(part(row, '.sessionCard')).toHaveClass(
		'sessionCard--nameOnly'
	);
	const centre = (rect: DOMRect) => rect.top + rect.height / 2;
	const name = part(row, '.sessionCard__name').getBoundingClientRect();
	const avatar = part(row, '.sessionCard__avatar').getBoundingClientRect();
	await expect(Math.abs(centre(name) - centre(avatar))).toBeLessThanOrEqual(
		1
	);
	const mark = part(row, '.sessionsListItem__consultingTypeIcon--liveChat');
	const glyph = mark.querySelector('svg')!.getBoundingClientRect();
	const label = part(
		mark,
		'.sessionsListItem__consultingTypeIcon--liveChatLabel'
	).getBoundingClientRect();
	await expect(Math.abs(centre(glyph) - centre(label))).toBeLessThanOrEqual(
		1
	);
	await expect(part(row, '.sessionsListItem__date').textContent).toBe(
		'wartet seit 12 Min.'
	);
	return row;
};

/** FE#2182: Anfragen → Live chat, not selected — name only, centred on the avatar. */
export const NameOnlyLiveChatEnquiry: Story = {
	name: 'Anfrage, nur Name — nicht ausgewählt (FE#2182)',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionPreview' }
	},
	render: () => {
		seedMatrixRoom(0);
		return <RuntimeSessionListItem {...waitingLiveChatGuest()} />;
	},
	play: async ({ canvasElement }) => {
		const row = await expectNameOnlyCard(canvasElement);
		await expect(row).not.toHaveClass('sessionsListItem--active');
	}
};

/** FE#2182: the same card selected — the ring changes nothing in the spacing. */
export const NameOnlyLiveChatEnquirySelected: Story = {
	name: 'Anfrage, nur Name — ausgewählt (FE#2182)',
	parameters: {
		router: {
			initialPath: '/sessions/consultant/sessionPreview/session/4401'
		}
	},
	render: () => {
		seedMatrixRoom(0);
		return <RuntimeSessionListItem {...waitingLiveChatGuest()} />;
	},
	play: async ({ canvasElement }) => {
		const row = await expectNameOnlyCard(canvasElement);
		await expect(row).toHaveClass('sessionsListItem--active');
	}
};

/** Guided self-help group (Figma 115-28318): a recurring group reads as Gesprächskreis. */
export const GuidedSelfHelpGroup: Story = {
	name: 'Gruppe — Gesprächskreis (Figma 115-28318)',
	render: () => {
		seedMatrixRoom(2).setMessage(
			'!storybook-group-5504:matrix.example.org',
			'Das soll aber einzigartig'
		);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({
						id: 5504,
						name: 'Montagsrunde',
						repetitive: true,
						lastMessage: 'Das soll aber einzigartig'
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expectGroupRow(row, 'Montagsrunde', 3, 'Montagsrunde');
		await expect(
			row.querySelector('.sessionsListItem__menuIcon')
		).not.toBeNull();
		await expect(
			part(row, '.sessionsListItem__consultingTypeIcon--selfHelpLabel')
				.textContent
		).toBe('Kreis');
		await expect(
			part(row, '.sessionsListItem__consultingTypeIcon--kindIcon')
		).toBeTruthy();
	}
};

/** FE#1913: a Gesprächskreis chip shows its topic; an Interna card has no chip. */
const GroupTopicChipPair = () => {
	seedMatrixRoom(2);
	return (
		<div style={listShell} role="list" aria-label="Conversations">
			<RuntimeCard
				index={0}
				item={runtimeGroupChat({
					id: 5511,
					name: 'Schulden',
					repetitive: true
				})}
			/>
			<RuntimeCard
				index={1}
				item={runtimeGroupChat({ id: 5512, name: 'Teamrunde' })}
			/>
		</div>
	);
};

const expectGroupTopicChips = async (canvasElement: HTMLElement) => {
	const [selfHelp, interna] = await settledRows(canvasElement, 2);
	await expectGroupRow(selfHelp, 'Schulden', 3, 'Schulden');
	const chip = part(selfHelp, '.sessionsListItem__topic');
	await expect(chip.classList.contains('topicTag')).toBe(true);
	await expect(chip.getBoundingClientRect().width).toBeGreaterThan(0);
	await expect(
		part(selfHelp, '.sessionsListItem__consultingTypeIcon--selfHelpLabel')
			.textContent
	).toBe('Kreis');
	await expectGroupRow(interna, 'Teamrunde', 3, null);
	await expect(
		part(interna, '.sessionsListItem__consultingTypeIcon--internalLabel')
			.textContent
	).toBe('Interna');
	await expect(canvasElement.textContent).not.toContain('kein Thema gewählt');
};

export const GroupTopicChip: Story = {
	name: 'Gruppe — Themen-Chip: Gesprächskreis „Schulden“, Interna ohne Chip',
	globals: { viewport: { value: 'desktop1366' } },
	render: () => <GroupTopicChipPair />,
	play: async ({ canvasElement }) => expectGroupTopicChips(canvasElement)
};

export const GroupTopicChipOnThePhone: Story = {
	name: 'Gruppe — Themen-Chip, 390 px',
	globals: { viewport: { value: 'phone390' } },
	render: () => <GroupTopicChipPair />,
	play: async ({ canvasElement }) => expectGroupTopicChips(canvasElement)
};

/* ------------------------------------------------------------------ *
 * Tenant colour
 * ------------------------------------------------------------------ */

/**
 * Every token of a light blue tenant, as `applyTenantPalette` sets them. Its
 * on-primary is dark, so a hard-coded white chip text cannot pass.
 */
const TENANT_TOKENS = computeOrisoPalette(
	{ primary: '#2e9bff' },
	'light'
).tokens;

const rgb = (hex: string) => {
	const value = parseInt(hex.slice(1), 16);
	return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`;
};

/** Selected card and its topic chip follow the tenant's palette, a resting chip its accent; Mail stays grey (Figma 316-16775). */
export const TenantPrimaryColour: Story = {
	name: 'Träger-Farbe — Auswahl und Themen-Chip folgen ihr',
	render: () => {
		seedMatrixRoom(2);
		return (
			<div style={TENANT_TOKENS as React.CSSProperties}>
				<div style={listShell} role="list" aria-label="Conversations">
					<RuntimeCard index={0} item={runtimeSessionItem()} />
					<RuntimeCard
						index={1}
						item={runtimeSessionItem({
							sessionOverrides: {
								id: 4402,
								matrixRoomId: 'storybook-runtime-room-4402'
							}
						})}
					/>
				</div>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [selected, resting] = await settledRows(canvasElement, 2);
		await expect(
			selected.classList.contains('sessionsListItem--active')
		).toBe(true);
		const style = (row: HTMLElement, selector: string) =>
			getComputedStyle(part(row, selector));
		const tenant = (token: string) => rgb(TENANT_TOKENS[token]);

		// The palette really is another colour, so the checks below can fail.
		await expect(tenant('--m3-primary')).not.toBe(PRIMARY);

		await waitFor(() =>
			expect(
				style(selected, '.sessionsListItem__content').borderTopColor
			).toBe(tenant('--m3-primary'))
		);

		const selectedChip = style(selected, '.sessionsListItem__topic');
		await expect(selectedChip.backgroundColor).toBe(
			tenant('--oriso-topic-tag-active-bg')
		);
		await expect(selectedChip.color).toBe(
			tenant('--oriso-topic-tag-active-fg')
		);
		// A resting card's pill wears the accent colour (Frank, 1 Dec, *5).
		const restingChip = style(resting, '.sessionsListItem__topic');
		await expect(restingChip.backgroundColor).toBe(
			tenant('--m3-secondary-fixed')
		);
		await expect(restingChip.color).toBe(
			tenant('--m3-on-secondary-fixed-variant')
		);
		const restingPostcode = style(resting, '.sessionsListItem__postcode');
		await expect(restingPostcode.borderTopColor).toBe(
			tenant('--m3-secondary-fixed')
		);
		// The postcode sits on the card surface, so it takes surface ink.
		await expect(restingPostcode.color).toBe(
			tenant('--m3-on-surface-variant')
		);

		for (const row of [selected, resting]) {
			await expect(
				style(row, '.sessionsListItem__consultingTypeIcon--nearbyLabel')
					.color
			).toBe(KIND_GREY);
			await expect(
				style(row, '.sessionsListItem__consultingTypeIcon--kindIcon')
					.backgroundColor
			).toBe(KIND_GREY);
		}
	}
};

/** Own enquiry not written yet: nobody searches, so the magnet rests. */
export const AskerEmptyEnquiryRow: Story = {
	name: 'Ratsuchende, Anfrage noch leer — Magnet ruht (FE#1115)',
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				asSearchingAsker
				sessionOverrides={{ status: STATUS_EMPTY }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const magnet = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.consultantSearchLoader'
			);
			expect(element).toBeTruthy();
			return element!;
		});
		await expect(magnet).not.toHaveClass(
			'consultantSearchLoader--animated'
		);
		await expect(
			canvasElement.querySelector('.sessionsListItem__content')
		).not.toHaveClass('consultantSearchLoaderHost');
	}
};

/**
 * Frank, 7 Dec 2026: the supervisor's row says who it is about and keeps its
 * kind. Supervision sits on top of any kind (Mail today, maybe Live-Chat
 * later), so the kind word stays and the supervision icon is added — a click
 * on it opens the supervision side room. Replaces #1306 ("Supervision, not
 * Mail").
 */
export const SupervisionRowLabel: Story = {
	name: 'Supervision — both people, the kind with its word, the supervision icon',
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				consultantId="consultant-owner"
				viewerId={SUPERVISOR_ID}
				sessionOverrides={{
					supervision: {
						supervisedByMe: true,
						supervisorConsultantIds: [SUPERVISOR_ID],
						supervisorDisplayNames: ['Sabine Supervisor']
					}
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				canvasElement.querySelector(
					'[data-testid="supervision-modality"]'
				)
			).toBeNull();
			expect(
				canvasElement.querySelector(
					'.sessionsListItem__consultingTypeIcon--nearbyLabel'
				)?.textContent
			).toBe('Mail');
			expect(
				canvasElement.querySelector('[data-testid="supervision-asker"]')
					?.textContent
			).toBe('ruhiges Yak KimRatsuchende:r');
			expect(
				canvasElement.querySelector('.sessionsListItem__username')
					?.textContent
			).toBe('Beraterin ORISOBerater:in');
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** A side-room-only message must keep the expanded supervisor card unread. */
export const SupervisionSideRoomUnread: Story = {
	name: 'Supervision — unread private message keeps the case unread (#1306)',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		const sideRoomId = '!supervision:matrix.example.org';
		seedMatrixRoom({ [sideRoomId]: 2 });
		return (
			<RuntimeSessionListItem
				viewerId={SUPERVISOR_ID}
				sessionOverrides={{
					supervision: {
						supervisedByMe: true,
						supervisorConsultantIds: [SUPERVISOR_ID],
						supervisorDisplayNames: ['Sabine Supervisor'],
						sideRoomId
					}
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const row = canvasElement.querySelector('.sessionsListItem');
			expect(row).not.toBeNull();
			expect(row).not.toHaveClass('sessionsListItem--active');
			expect(row).not.toHaveClass('sessionsListItem--read');
			expect(
				canvasElement.querySelector('[data-cy="supervision-people"]')
			).not.toBeNull();
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** A narrow column: both names end in an ellipsis inside the card. */
export const SupervisionRowLabelTruncates: Story = {
	name: 'Supervision — long names truncate inside a narrow card',
	render: () => {
		seedMatrixRoom(0);
		return (
			<div style={{ width: 320 }}>
				<RuntimeSessionListItem
					consultantId="consultant-owner"
					consultantOverrides={{
						displayName: 'Maximiliane Schönberger-Wiesenthal'
					}}
					userOverrides={{
						displayName: 'kangaroo_maximilian_mit_langem_namen_8126'
					}}
					viewerId={SUPERVISOR_ID}
					sessionOverrides={{
						supervision: {
							supervisedByMe: true,
							supervisorConsultantIds: [SUPERVISOR_ID],
							supervisorDisplayNames: ['Sabine Supervisor']
						}
					}}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const card = canvasElement.querySelector(
				'.sessionsListItem__content'
			) as HTMLElement | null;
			expect(card).not.toBeNull();
			const right = card!.getBoundingClientRect().right + 1;
			for (const selector of [
				'.sessionsListItem__username .sessionsListItem__personName',
				'[data-testid="supervision-asker"] .sessionsListItem__personName'
			]) {
				const name = canvasElement.querySelector(
					selector
				) as HTMLElement | null;
				expect(name).not.toBeNull();
				expect(name!.getBoundingClientRect().right).toBeLessThanOrEqual(
					right
				);
			}
		});
		// #2852: the role says who is who, so it stays whole; the name gives way.
		const roles = canvasElement.querySelectorAll<HTMLElement>(
			'.sessionsListItem__personRole'
		);
		expect(roles).toHaveLength(2);
		for (const role of roles) {
			expect(role.scrollWidth).toBeLessThanOrEqual(role.clientWidth);
			expect(role.clientWidth).toBeGreaterThan(0);
		}
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * Frank, 7 Dec 2026: the "Supervision" filter as a supervisor sees it — five
 * cases, each with the counsellor who is helped and the advice seeker.
 */
const SUPERVISION_LIST_CASES = [
	{
		id: 1,
		counsellor: 'Marge Simpson',
		asker: 'forelle_toni_5043',
		lastMessage:
			'Kannst du mal draufschauen? Er meldet sich seit drei Wochen nicht zurück.',
		topic: runtimeTopic,
		postcode: 10178
	},
	{
		id: 2,
		counsellor: 'Herb Powell',
		asker: 'okapi_kim_3396',
		lastMessage:
			'Der Gläubiger hat eine Frist bis Freitag gesetzt. Ratenplan oder Insolvenzberatung?',
		topic: addictionTopic,
		postcode: 10965
	},
	{
		id: 3,
		counsellor: 'Lisa Simpson',
		asker: 'duck_taylor_5142',
		lastMessage:
			'Danke für den Hinweis zur Gesprächsführung, ich probiere es morgen so.',
		topic: runtimeTopic,
		postcode: 12043
	},
	{
		id: 4,
		counsellor: 'Patty Bouvier',
		asker: 'squirrel_hollis_1101',
		lastMessage:
			'Die Anfrage wurde angenommen. Sie können das Gespräch beginnen.',
		topic: longTopic,
		postcode: 10437
	},
	{
		id: 5,
		counsellor: 'Maximiliane Schönberger-Wiesenthal',
		asker: 'kangaroo_max_8126',
		lastMessage: 'Ich habe das Protokoll ergänzt. Bitte einmal gegenlesen.',
		topic: runtimeTopic,
		postcode: 10178
	}
];

export const SupervisionFilterList: Story = {
	name: 'Supervision — the filter list: five cases, both people each',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<div style={listShell} role="list" aria-label="Supervision">
				{SUPERVISION_LIST_CASES.map((c, index) => (
					<RuntimeCard
						key={c.id}
						index={index}
						grouped
						isGroupStart={index === 0}
						isGroupEnd={index === SUPERVISION_LIST_CASES.length - 1}
						userData={runtimeViewer({ viewerId: SUPERVISOR_ID })}
						item={runtimeSessionItem({
							consultantId: `consultant-${c.id}`,
							consultantOverrides: { displayName: c.counsellor },
							userOverrides: {
								username: c.asker,
								displayName: c.asker
							},
							lastMessage: c.lastMessage,
							sessionOverrides: {
								id: 5000 + c.id,
								matrixRoomId: `storybook-supervision-${c.id}`,
								askerMatrixUserId: `@${c.asker}:oriso.example`,
								topic: c.topic,
								postcode: c.postcode,
								supervision: {
									supervisedByMe: true,
									supervisorConsultantIds: [SUPERVISOR_ID],
									supervisorDisplayNames: [
										'Sabine Supervisor'
									]
								}
							}
						})}
					/>
				))}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const names = Array.from(
				canvasElement.querySelectorAll(
					'.sessionsListItem__username .sessionsListItem__personName'
				)
			).map((node) => node.textContent);
			expect(names).toEqual(
				SUPERVISION_LIST_CASES.map((c) => c.counsellor)
			);
			expect(
				canvasElement.querySelectorAll(
					'[data-testid="supervision-indicator"]'
				)
			).toHaveLength(SUPERVISION_LIST_CASES.length);
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** Selected real group label on its actual surface, using the ordinary provider. */
const selectedSelfHelpContrast = (
	scheme: 'light' | 'dark' | 'inverted'
): Story => ({
	...GuidedSelfHelpGroup,
	name: `Selected self-help label — ${scheme}`,
	globals: { scheme },
	parameters: {
		...GuidedSelfHelpGroup.parameters,
		router: {
			initialPath: '/sessions/consultant/sessionView/session/5504'
		}
	},
	play: async (context) => {
		// Keep the real text/icon/group semantics from the original story.
		await GuidedSelfHelpGroup.play?.(context);
		const [row] = await settledRows(context.canvasElement);
		await expect(row.classList.contains('sessionsListItem--active')).toBe(
			true
		);
		const label = part(
			row,
			'.sessionsListItem__consultingTypeIcon--selfHelpLabel'
		);
		await expect(label).toBeVisible();
		const expected = computeOrisoPalette(
			{ primary: '#A5000A' },
			scheme
		).tokens;
		const { page } = await import('vitest/browser');
		const originalViewport = [window.innerWidth, window.innerHeight];
		const viewports =
			scheme === 'light'
				? [
						[390, 844],
						[820, 1180],
						[1440, 900]
					]
				: [originalViewport];
		try {
			for (const [width, height] of viewports) {
				await page.viewport(width, height);
				await waitFor(() => {
					expect(window.innerWidth).toBe(width);
					expect(window.innerHeight).toBe(height);
				});
				const actualStyle = getComputedStyle(label);
				console.info(
					'shared-svg-contrast-visual',
					JSON.stringify({
						case: 'selected-self-help',
						width: window.innerWidth,
						height: window.innerHeight,
						resolvedLanguage: i18n.resolvedLanguage,
						language: i18n.language,
						documentLanguage: document.documentElement.lang,
						scheme,
						foreground: actualStyle.color,
						background: getComputedStyle(
							part(row, '.sessionsListItem__content')
						).backgroundColor,
						path: `selected-self-help-${scheme}-${width}x${height}.png`
					})
				);
				await page.screenshot({
					path: `../../../test-results/shared-svg-contrast/selected-self-help-${scheme}-${width}x${height}.png`
				});
			}
		} finally {
			await page.viewport(originalViewport[0], originalViewport[1]);
		}
		await waitFor(() =>
			expect(getComputedStyle(label).color).toBe(
				rgb(expected['--m3-on-surface-variant'])
			)
		);
		// No rule/context exclusion: the ordinary complete-story raw axe audit
		// still runs, including any independent non-owned findings.
	}
});

export const SelectedSelfHelpContrastLight: Story =
	selectedSelfHelpContrast('light');
export const SelectedSelfHelpContrastDark: Story =
	selectedSelfHelpContrast('dark');
export const SelectedSelfHelpContrastInverted: Story =
	selectedSelfHelpContrast('inverted');

/** These use the production card, membership hydration and shared stack. */
export const GroupOneParticipant: Story = {
	name: 'Gruppe — 1 reale Person',
	render: () => {
		seedMatrixRoom(0, 1);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({ id: 5901, name: 'Eine Person' })}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expectGroupRow(row, 'Eine Person', 1);
	}
};
export const GroupTwoParticipants: Story = {
	name: 'Gruppe — 2 reale Personen, kein Zähler',
	render: () => {
		seedMatrixRoom(0, 2);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({ id: 5902, name: 'Zwei Personen' })}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expectGroupRow(row, 'Zwei Personen', 2);
	}
};
export const GroupManyParticipants: Story = {
	name: 'Gruppe — 27 reale Personen, +25',
	render: () => {
		seedMatrixRoom(0, 27);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({
						id: 5927,
						name: 'Große Gesprächsrunde mit langem Namen'
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expectGroupRow(row, 'Große Gesprächsrunde mit langem Namen', 27);
	}
};
const GroupHydrationDemo = () => {
	const [fixture] = React.useState(() => seedMatrixRoom(0, 3, true));
	return (
		<>
			<button onClick={fixture.finish}>Mitglieder laden</button>
			<button onClick={() => fixture.setCount(2)}>
				Person verlässt Gruppe
			</button>
			<button onClick={() => fixture.setCount(4)}>
				Person tritt Gruppe bei
			</button>
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({
						id: 5903,
						name: 'Mitglieder live'
					})}
				/>
			</div>
		</>
	);
};
export const GroupLoadingAndLiveMembership: Story = {
	name: 'Gruppe — verzögertes Laden, Person verlässt Gruppe',
	render: () => <GroupHydrationDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const [row] = await settledRows(canvasElement);
		await expect(
			row.querySelector('[data-cy="group-card-members-loading"]')
		).not.toBeNull();
		await expect(
			row.querySelector('[data-cy="participant-overflow"]')
		).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Mitglieder laden' })
		);
		await expectGroupRow(row, 'Mitglieder live');
		await userEvent.click(
			canvas.getByRole('button', { name: 'Person verlässt Gruppe' })
		);
		await expectGroupRow(row, 'Mitglieder live', 2);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Person tritt Gruppe bei' })
		);
		await expectGroupRow(row, 'Mitglieder live', 4);
	}
};

export const GroupNoParticipants: Story = {
	name: 'Gruppe — keine Teilnehmenden, fertig geladen',
	render: () => {
		seedMatrixRoom(0, 0);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({ id: 5900, name: 'Leere Gruppe' })}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="group-card-members-empty"]'
				)
			).not.toBeNull()
		);
		// A real Matrix room with no decrypted preview retains the existing fallback.
		await expect(
			canvasElement.querySelector('.sessionsListItem__subject')
				?.textContent
		).toBe('Nachricht verschlüsselt');
	}
};
export const GroupMembershipUnavailable: Story = {
	name: 'Gruppe — Teilnehmende nicht verfügbar',
	render: () => {
		seedMatrixRoom(0, 0, false, true);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					item={runtimeGroupChat({
						id: 5999,
						name: 'Offline-Gruppe'
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement
					.querySelector('[role="status"]')
					?.getAttribute('aria-label')
			).toBe('Teilnehmende konnten nicht geladen werden.')
		);
		await expect(
			canvasElement.querySelector('[data-cy="participant-overflow"]')
		).toBeNull();
	}
};
export const GroupSelectedWithRealParticipants: Story = {
	...GroupTwoParticipants,
	name: 'Gruppe — ausgewählt, 2 reale Personen',
	parameters: {
		router: {
			initialPath:
				'/sessions/consultant/sessionView/!storybook-group-5902:matrix.example.org/5902'
		}
	}
};

/* ------------------------------------------------------------------ *
 * #1923: an asker leaves a running group from its card
 * ------------------------------------------------------------------ */

const groupAsker = {
	...runtimeUserData,
	userId: 'asker-5601',
	userName: 'asker-5601',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
	userRoles: ['USER']
};

const AskerInRunningGroup = () => {
	seedMatrixRoom(2);
	return (
		<ModalProvider>
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					userData={groupAsker}
					item={runtimeGroupChat({
						id: 5601,
						name: 'Donnerstagsrunde',
						conversationType: 'SELF_HELP',
						active: true
					})}
				/>
			</div>
			{/* The app shell's portal target for Overlay. */}
			<div id="overlay" />
		</ModalProvider>
	);
};

/** Leave → confirmation with Leave and Cancel → Cancel keeps the group. */
const playAskerLeaveConfirmation = async ({
	canvasElement
}: {
	canvasElement: HTMLElement;
}) => {
	await settledRows(canvasElement);
	const { menu } = await openTheMenu(canvasElement);
	const leave = part(menu, '[data-cy="session-list-menu-leave-group"]');
	await expect(leave.textContent).toContain('Chat verlassen');
	await userEvent.click(leave);

	const dialog = await waitFor(() => {
		const element = document.querySelector<HTMLElement>('.overlay');
		expect(element).toBeTruthy();
		return element!;
	});
	const page = within(dialog);
	// The overlay fades in; wait for it instead of reading the first frame.
	await waitFor(() =>
		expect(
			page.getByText('Möchten Sie den Chat wirklich verlassen?')
		).toBeVisible()
	);
	await expect(
		page.getByRole('button', { name: 'Chat verlassen' })
	).toBeVisible();
	const cancel = page.getByRole('button', { name: 'Abbrechen' });
	const box = cancel.getBoundingClientRect();
	await expect(box.left).toBeGreaterThanOrEqual(0);
	await expect(box.right).toBeLessThanOrEqual(window.innerWidth);

	await userEvent.click(cancel);
	await waitFor(() => expect(document.querySelector('.overlay')).toBeNull());
	await expect(
		canvasElement.querySelectorAll('.sessionsListItem--groupChat')
	).toHaveLength(1);
};

export const AskerLeavesGroupFromCard: Story = {
	name: 'Gruppe — Ratsuchende verlassen sie über das Menü (#1923)',
	globals: { viewport: { value: 'desktop1366' } },
	render: () => <AskerInRunningGroup />,
	play: playAskerLeaveConfirmation
};

export const AskerLeavesGroupFromCardOnThePhone: Story = {
	name: 'Gruppe verlassen — 390 px (#1923)',
	globals: { viewport: { value: 'phone390' } },
	render: () => <AskerInRunningGroup />,
	play: playAskerLeaveConfirmation
};

/** A long enquiry topic yields to the waiting time without losing its postcode. */
export const EnquiryTopicAndWaiting: Story = {
	name: 'Anfrage — langes Thema und Wartezeit',
	globals: { viewport: { value: 'phone320' } },
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionPreview' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				listType={SESSION_LIST_TYPES.ENQUIRY}
				sessionOverrides={{
					status: STATUS_ENQUIRY,
					topic: longTopic,
					postcode: 10551,
					createDate: new Date(
						Date.now() - 37.5 * 60 * 1000
					).toISOString()
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		const topic = part(row, '.sessionsListItem__topic');
		const waiting = part(row, '.sessionsListItem__date--waiting');
		const postcode = part(row, '.sessionsListItem__postcode');
		const menu = part(row, '.sessionsListItem__menuIcon');
		await expect(waiting).toBeVisible();
		await expect(waiting.textContent).toMatch(/37/);
		await expect(waiting.scrollWidth).toBeLessThanOrEqual(
			waiting.clientWidth
		);
		await expect(getComputedStyle(topic).display).toBe('block');
		await expect(getComputedStyle(topic).textOverflow).toBe('ellipsis');
		await expect(topic.scrollWidth).toBeGreaterThan(topic.clientWidth);
		// Leave enough content width for the ellipsis, even beside a long translation.
		await expect(topic.clientWidth).toBeGreaterThan(32);
		await expect(topic.getBoundingClientRect().right).toBeLessThanOrEqual(
			postcode.getBoundingClientRect().left + 1
		);
		await expect(
			postcode.getBoundingClientRect().right
		).toBeLessThanOrEqual(waiting.getBoundingClientRect().left);
		await expect(waiting.getBoundingClientRect().right).toBeLessThanOrEqual(
			menu.getBoundingClientRect().left
		);
		await expectOrdinarySessionCards(canvasElement);
	}
};

const turkishEnquiry = createInstance();
void turkishEnquiry.init({
	lng: 'tr',
	fallbackLng: 'de',
	initImmediate: false,
	defaultNS: 'common',
	resources: { tr: { common: tr }, de: { common: de } }
});

/** Turkish and a narrow column preserve the complete waiting time too. */
export const EnquiryTopicAndWaitingTurkish: Story = {
	...EnquiryTopicAndWaiting,
	name: 'Anfrage — langes Thema und Wartezeit auf Türkisch',
	render: () => {
		seedMatrixRoom(0);
		return (
			<I18nextProvider i18n={turkishEnquiry}>
				<RuntimeSessionListItem
					listType={SESSION_LIST_TYPES.ENQUIRY}
					sessionOverrides={{
						status: STATUS_ENQUIRY,
						topic: longTopic,
						postcode: 10551,
						createDate: new Date(
							Date.now() - 37.5 * 60 * 1000
						).toISOString()
					}}
				/>
			</I18nextProvider>
		);
	}
};

/** A shorter waiting label gives the topic its unused space back. */
export const EnquiryTopicGrowsWhenWaitIsShort: Story = {
	name: 'Anfrage — Thema wächst bei kurzer Wartezeit',
	globals: { viewport: { value: 'phone390' } },
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionPreview' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				{[1.5, 37.5].map((minutes, index) => (
					<RuntimeCard
						key={minutes}
						index={index}
						listType={SESSION_LIST_TYPES.ENQUIRY}
						item={runtimeSessionItem({
							sessionOverrides: {
								id: 4401 + index,
								status: STATUS_ENQUIRY,
								topic: longTopic,
								postcode: 10551,
								createDate: new Date(
									Date.now() - minutes * 60 * 1000
								).toISOString()
							}
						})}
					/>
				))}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [shortWait, longerWait] = await settledRows(canvasElement, 2);
		await expect(
			part(shortWait, '.sessionsListItem__date--waiting').textContent
		).toMatch(/1/);
		await expect(
			part(longerWait, '.sessionsListItem__date--waiting').textContent
		).toMatch(/37/);
		await expect(
			part(shortWait, '.sessionsListItem__topic').clientWidth
		).toBeGreaterThan(
			part(longerWait, '.sessionsListItem__topic').clientWidth
		);
	}
};

const longWaitingTranslation = createInstance();
void longWaitingTranslation.init({
	lng: 'de',
	fallbackLng: 'de',
	initImmediate: false,
	defaultNS: 'common',
	resources: {
		de: {
			common: {
				...de,
				sessionList: {
					...de.sessionList,
					item: {
						...de.sessionList.item,
						waiting: {
							...de.sessionList.item.waiting,
							minutes:
								'Die ratsuchende Person wartet seit {{count}} Minuten auf eine Beratung und die Anfrage ist noch offen'
						}
					}
				}
			}
		}
	}
});

/** A much longer locale string wraps rather than losing the waiting time. */
export const EnquiryExtraLongWaitingTranslation: Story = {
	...EnquiryTopicAndWaiting,
	name: 'Anfrage — besonders lange Wartezeitübersetzung',
	render: () => {
		seedMatrixRoom(0);
		return (
			<I18nextProvider i18n={longWaitingTranslation}>
				<RuntimeSessionListItem
					listType={SESSION_LIST_TYPES.ENQUIRY}
					sessionOverrides={{
						status: STATUS_ENQUIRY,
						topic: longTopic,
						postcode: 10551,
						createDate: new Date(
							Date.now() - 37.5 * 60 * 1000
						).toISOString()
					}}
				/>
			</I18nextProvider>
		);
	}
};

/** A long waiting label on its own line wraps within the card. */
export const EnquiryLongWaitOnOwnLine: Story = {
	name: 'Anfrage — lange Wartezeit in eigener Zeile',
	globals: { viewport: { value: 'phone320' } },
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionPreview' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<I18nextProvider i18n={longWaitingTranslation}>
				<div style={listShell} role="list" aria-label="Conversations">
					<RuntimeCard
						datePlacement="line"
						listType={SESSION_LIST_TYPES.ENQUIRY}
						item={runtimeSessionItem({
							sessionOverrides: {
								status: STATUS_ENQUIRY,
								topic: longTopic,
								postcode: 10551,
								createDate: new Date(
									Date.now() - 37.5 * 60 * 1000
								).toISOString()
							}
						})}
					/>
				</div>
			</I18nextProvider>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		const wait = part(row, '.sessionsListItem__dateLine');
		await expect(wait.textContent).toMatch(/37/);
		await expect(wait).toBeVisible();
		await expect(wait.scrollWidth).toBeLessThanOrEqual(wait.clientWidth);
		await expect(wait.getBoundingClientRect().right).toBeLessThanOrEqual(
			window.innerWidth
		);
	}
};

/** A truncated topic without postcode retains its full accessible name. */
export const EnquiryTopicWithoutPostcode: Story = {
	name: 'Anfrage — langes Thema ohne Postleitzahl',
	globals: { viewport: { value: 'phone320' } },
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionPreview' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<RuntimeSessionListItem
				listType={SESSION_LIST_TYPES.ENQUIRY}
				sessionOverrides={{
					status: STATUS_ENQUIRY,
					topic: longTopic,
					postcode: 0,
					createDate: new Date(
						Date.now() - 37.5 * 60 * 1000
					).toISOString()
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		const topic = part(row, '.sessionsListItem__topic');
		const wait = part(row, '.sessionsListItem__date--waiting');
		await expect(
			row.querySelector('.sessionsListItem__postcode')
		).toBeNull();
		await expect(topic.textContent).toBe(longTopic.name);
		await expect(topic).toHaveAttribute('title', longTopic.name);
		await expect(topic.scrollWidth).toBeGreaterThan(topic.clientWidth);
		await expect(getComputedStyle(topic).textOverflow).toBe('ellipsis');
		await expect(wait).toBeVisible();
		await expect(wait.getBoundingClientRect().left).toBeGreaterThanOrEqual(
			topic.getBoundingClientRect().right
		);
	}
};

/** The explicit off setting continues to hide the date and waiting time. */
export const EnquiryWaitingHiddenWhenOff: Story = {
	name: 'Anfrage — Zeitangabe ausgeschaltet',
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionPreview' }
	},
	render: () => {
		seedMatrixRoom(0);
		return (
			<div style={listShell} role="list" aria-label="Conversations">
				<RuntimeCard
					datePlacement="off"
					listType={SESSION_LIST_TYPES.ENQUIRY}
					item={runtimeSessionItem({
						sessionOverrides: {
							status: STATUS_ENQUIRY,
							topic: longTopic,
							postcode: 10551,
							createDate: new Date(
								Date.now() - 37.5 * 60 * 1000
							).toISOString()
						}
					})}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const [row] = await settledRows(canvasElement);
		await expect(row.querySelector('.sessionsListItem__date')).toBeNull();
		await expect(
			row.querySelector('.sessionsListItem__dateLine')
		).toBeNull();
		await expect(part(row, '.sessionsListItem__topic').textContent).toBe(
			longTopic.name
		);
	}
};

/** The compact group rail uses UserAvatar directly, rather than MessageAvatar. */
export const GroupRailAvatarCustomTheme: Story = {
	name: 'Gruppenleiste — Avatar im eigenen Theme',
	render: () => {
		seedMatrixRoom(0);
		return (
			<div
				style={
					{
						...listShell,
						'--m3-outline-variant': '#314f69'
					} as React.CSSProperties
				}
			>
				<div role="tablist" aria-label="Conversations">
					<SessionListRailProvider rail>
						<RuntimeCard
							item={runtimeGroupChat({
								id: 5901,
								name: 'Eine Person'
							})}
						/>
					</SessionListRailProvider>
				</div>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const avatar = canvasElement.querySelector<HTMLElement>(
			'[data-testid="user-avatar"]'
		)!;
		const animal = avatar.querySelector<HTMLElement>(':scope > div')!;
		expect(getComputedStyle(avatar, '::after').content).toBe('none');
		const railFrame = avatar.closest<HTMLElement>(
			'.sessionRailPill__avatar'
		)!;
		expect(getComputedStyle(railFrame).boxShadow).toContain('2px');
		expect(getComputedStyle(animal).borderTopWidth).toBe('0px');
		expect(getComputedStyle(animal).boxShadow).toBe('none');
	}
};

/** A Träger's dark tokens on a wrapper, so several brands sit side by side. */
function DarkBrandColumn({
	primary,
	grouped = false
}: {
	primary: string;
	grouped?: boolean;
}) {
	const { tokens } = computeOrisoPalette({ primary }, 'dark');
	return (
		<div
			data-brand={primary}
			style={{
				...(tokens as React.CSSProperties),
				backgroundColor: tokens['--m3-surface'],
				padding: 8
			}}
		>
			<div style={{ ...listShell, maxWidth: 400 }} role="list">
				<RuntimeCard
					index={0}
					isBeforeActive
					grouped={grouped}
					isGroupEnd={!grouped}
					item={runtimeSessionItem({
						sessionOverrides: {
							id: 4402,
							matrixRoomId: '!dark-before:matrix.example.org'
						} as any
					})}
				/>
				<RuntimeCard
					index={1}
					grouped={grouped}
					isGroupStart={!grouped}
					item={runtimeSessionItem()}
				/>
			</div>
		</div>
	);
}

/**
 * Frank, 1 Dec (*5, revised): in dark the selected card is the lowest
 * surface, darker than the resting cards, for every Träger colour. A resting
 * card's topic pill wears the accent colour; the selected card's pill steps
 * up to the brand colour, with one even 1 px outline around topic and postcode.
 */
export const DarkSelectedCardAcrossBrands: Story = {
	name: 'Dunkel — ausgewählte Karte dunkel, Pill in Markenfarbe (drei Träger)',
	globals: { scheme: 'dark' },
	render: () => {
		seedMatrixRoom(2);
		return (
			<div
				style={{
					display: 'grid',
					gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
					gap: 12
				}}
			>
				{['#a5000a', '#1d4f91', '#2e7d32'].map((primary) => (
					<DarkBrandColumn key={primary} primary={primary} />
				))}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.sessionsListItem--active')
			).toHaveLength(3)
		);
		for (const column of canvasElement.querySelectorAll<HTMLElement>(
			'[data-brand]'
		)) {
			const row = column.querySelector<HTMLElement>(
				'.sessionsListItem--active'
			)!;
			const brand = computeOrisoPalette(
				{ primary: column.dataset.brand! },
				'dark'
			).tokens;
			const rgb = (hex: string) =>
				`rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
			const card = getComputedStyle(
				part(row, '.sessionsListItem__content')
			);
			await waitFor(() =>
				expect(card.backgroundColor).toBe(
					rgb(brand['--oriso-selected-surface'])
				)
			);
			// Darker than a resting card.
			await expect(brand['--oriso-selected-surface']).toBe(
				brand['--m3-surface-container-lowest']
			);
			const restRow = column.querySelector<HTMLElement>(
				'.sessionsListItem:not(.sessionsListItem--active)'
			)!;
			const restTopic = getComputedStyle(
				part(restRow, '.sessionsListItem__topic')
			);
			// Resting pill: accent colour. Selected pill: brand colour.
			await expect(restTopic.backgroundColor).toBe(
				rgb(brand['--m3-secondary-fixed'])
			);
			await expect(restTopic.color).toBe(
				rgb(brand['--m3-on-secondary-fixed-variant'])
			);
			const topic = getComputedStyle(
				part(row, '.sessionsListItem__topic')
			);
			const postcode = getComputedStyle(
				part(row, '.sessionsListItem__postcode')
			);
			await expect(topic.backgroundColor).not.toBe(
				restTopic.backgroundColor
			);
			// One even outline around the whole pill.
			await expect(topic.borderTopWidth).toBe('1px');
			await expect(postcode.borderTopWidth).toBe('1px');
			await expect(topic.borderTopColor).toBe(postcode.borderTopColor);
			await expect(postcode.backgroundColor).toBe('rgba(0, 0, 0, 0)');
		}
	}
};

/**
 * Dark, grouped list (CodeRabbit on FE#2666): the selected card's topic and
 * postcode keep one outline colour at rest and while focus is inside the card.
 */
export const DarkSelectedGroupedPillOutline: Story = {
	name: 'Dunkel — gruppiert, Pill-Umriss bleibt einheitlich (auch mit Fokus)',
	globals: { scheme: 'dark' },
	render: () => {
		seedMatrixRoom(2);
		return <DarkBrandColumn primary="#a5000a" grouped />;
	},
	play: async ({ canvasElement }) => {
		const row = await waitFor(() => {
			const active = canvasElement.querySelector<HTMLElement>(
				'.sessionsListItem--grouped.sessionsListItem--active'
			);
			expect(active).not.toBeNull();
			return active!;
		});
		const outlines = () => [
			getComputedStyle(part(row, '.sessionsListItem__topic'))
				.borderTopColor,
			getComputedStyle(part(row, '.sessionsListItem__postcode'))
				.borderTopColor
		];
		const [restTopic, restPostcode] = outlines();
		await expect(restPostcode).toBe(restTopic);
		const focusable = row.querySelector<HTMLElement>(
			'button, a[href], [tabindex]:not([tabindex="-1"])'
		)!;
		focusable.focus();
		await waitFor(() => expect(row.matches(':focus-within')).toBe(true));
		const [focusTopic, focusPostcode] = outlines();
		await expect(focusPostcode).toBe(focusTopic);
	}
};
