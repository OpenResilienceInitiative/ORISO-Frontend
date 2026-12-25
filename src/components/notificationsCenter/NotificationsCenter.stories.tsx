import * as React from 'react';
import { MatrixEvent } from 'matrix-js-sdk';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { NotificationsCenter } from './NotificationsCenter';
import { KNOWN_EVENT_TYPES } from './eventDescriptors';
import { APP_ORISO_FIGMA_URL } from '../storybookDesignLinks';
import { AUTHORITIES, SessionsDataContext } from '../../globalState';
import { useLocation } from 'react-router-dom';
import type { CaseHandoverStatus } from '../../api/apiCaseHandover';
import {
	minutesAgo,
	feedItem,
	noop,
	consultantUserData,
	withTimelineData
} from '../../../.storybook/notificationTimelineFixture';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import { installNotificationDraftFixture } from './notificationDraftFixture';
import { resetAppointmentStartsCache } from './useAppointmentStarts';
import {
	initDraftKeys,
	installStoryFrameAccess
} from '../../../.storybook/draftCryptographyFixture';
import { unbindDraftCryptographyClient } from '../../services/draftCryptography';
import {
	deleteCookieByName,
	getValueFromCookie,
	setValueInCookie
} from '../sessionCookie/accessSessionCookie';
import { expectTimelineGroupEnd } from '../../../.storybook/notificationsCenterGroupAssertions';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
	DEFAULT_DISPLAY_FILTERS,
	withSectionOverride
} from '../../utils/displayFilter/model';
import { withDisplayFilterStore } from '../displayFilter/displayFilterStoryStore';
import {
	getMatrixClientService,
	setMatrixClientServiceRef
} from '../../services/matrixClientRegistry';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';

/**
 * WP-06 Activity Timeline mock feed. Covers every seeded event family
 * (requests, messages, drafts, handover, calls, system) so the timeline,
 * family filter chips, unread states and the consent card are all visible
 * without live app data (ADR-AT-01: strings render client-side from the
 * event-descriptor registry; title/text here are only legacy fallbacks).
 */
const mockFeed: NotificationFeedItem[] = [
	feedItem({
		id: '1',
		eventType: 'message.new',
		category: 'message',
		createdAt: minutesAgo(4),
		actionPath: '/sessions/consultant/sessionView/room-101/101',
		sourceSessionId: '101'
	}),
	feedItem({
		id: '2',
		eventType: 'thread.reply.new',
		category: 'message',
		createdAt: minutesAgo(22),
		actionPath:
			'/sessions/consultant/sessionView/room-101/101?threadRootId=evt-abc',
		sourceSessionId: '101'
	}),
	feedItem({
		id: '3',
		eventType: 'request.new',
		createdAt: minutesAgo(45),
		actionPath: '/sessions/consultant/sessionPreview'
	}),
	feedItem({
		id: '3a',
		eventType: 'appointment.requested',
		createdAt: minutesAgo(50)
	}),
	feedItem({
		id: '3b',
		eventType: 'request.denied',
		createdAt: minutesAgo(70),
		readAt: minutesAgo(65),
		actionPath: '/sessions/consultant/sessionPreview'
	}),
	feedItem({
		id: '4',
		eventType: 'inquiry.accepted',
		createdAt: minutesAgo(90),
		readAt: minutesAgo(60),
		actionPath: '/sessions/consultant/sessionView/room-102/102',
		sourceSessionId: '102'
	}),
	feedItem({
		id: '5',
		eventType: 'case.handover.consent.requested',
		createdAt: minutesAgo(130),
		actionPath: '/sessions/user/view/room-103/103?caseHandoverRequestId=42',
		sourceSessionId: '103'
	}),
	feedItem({
		id: '6',
		eventType: 'handover.denied',
		createdAt: minutesAgo(200),
		readAt: minutesAgo(180),
		sourceSessionId: '104'
	}),
	feedItem({
		id: '7',
		eventType: 'draft.created',
		createdAt: minutesAgo(300),
		readAt: minutesAgo(280),
		actionPath: '/sessions/consultant/sessionView/room-101/101'
	}),
	feedItem({
		id: '8',
		eventType: 'call.missed',
		createdAt: minutesAgo(60 * 26),
		sourceSessionId: '105'
	}),
	feedItem({
		id: '9',
		eventType: 'call.ended',
		createdAt: minutesAgo(60 * 30),
		readAt: minutesAgo(60 * 29),
		sourceSessionId: '105'
	}),
	feedItem({
		id: '9a',
		eventType: 'call.invited',
		createdAt: minutesAgo(60 * 32),
		sourceSessionId: '106'
	}),
	feedItem({
		id: '9b',
		eventType: 'appointment.cancelled',
		createdAt: minutesAgo(60 * 36),
		readAt: minutesAgo(60 * 35)
	}),
	feedItem({
		id: '9c',
		eventType: 'appointment.scheduled',
		createdAt: minutesAgo(60 * 40),
		readAt: minutesAgo(60 * 39)
	}),
	feedItem({
		id: '9d',
		eventType: 'appointment.briefing',
		createdAt: minutesAgo(60 * 44),
		readAt: minutesAgo(60 * 43)
	}),
	feedItem({
		id: '9e',
		eventType: 'waiting_room.client.joined',
		createdAt: minutesAgo(60 * 46)
	}),
	feedItem({
		id: '10',
		eventType: 'supervisor.added',
		createdAt: minutesAgo(60 * 50),
		readAt: minutesAgo(60 * 49)
	}),
	feedItem({
		id: '11',
		eventType: 'counselor.renamed',
		createdAt: minutesAgo(60 * 24 * 8),
		readAt: minutesAgo(60 * 24 * 7)
	})
];

/**
 * #1377 slice 3: the display filter comes from the account-data store. The
 * story attaches a synced fake client holding `parameters.displayFilters`
 * so the dialog is live (writes go to the fake) and reset works.
 */
/** System without pill, drafts hidden: the dot is on, no System chip. */
const customisedDisplayFilters = withSectionOverride(
	DEFAULT_DISPLAY_FILTERS,
	'timeline',
	{
		kinds: {
			system: { show: true, pill: false },
			drafts: { show: false, pill: false }
		},
		autoReadHidden: true
	}
);

const meta = {
	title: 'Organisms/NotificationsCenter',
	component: NotificationsCenter,
	tags: ['autodocs'],
	decorators: [withDisplayFilterStore],
	// Meta and story beforeEach hooks compose: StructuredFirstResponse keeps its Matrix lifecycle.
	beforeEach: ({ parameters }) =>
		installNotificationDraftFixture(parameters.serverDrafts ?? []),
	parameters: {
		layout: 'fullscreen',
		router: { initialPath: '/notifications' },
		design: {
			type: 'figma',
			url: APP_ORISO_FIGMA_URL
		},
		docs: {
			description: {
				component:
					'WP-06 Activity Timeline: master-detail history of activity events with family-filter chips, client search, per-event icons from the event-descriptor registry and an embedded detail pane. Stories run on a mocked notification feed covering every seeded event family.'
			}
		}
	}
} satisfies Meta<typeof NotificationsCenter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Consultant view with a feed across all event families, mixed read/unread. */
export const FilledTimeline: Story = {
	decorators: [withTimelineData(mockFeed)]
};

const firstResponseRoomId = '!timeline-first-response:matrix.storybook.test';
const firstResponseEventId = '$timeline-first-response';
const firstResponseSession: ListItemInterface = {
	consultant: {
		id: 'sb-consultant',
		consultantId: 'sb-consultant',
		username: 'storybook-consultant',
		absent: false,
		absenceMessage: ''
	},
	session: {
		id: 1117,
		agencyId: 1,
		askerMatrixUserId: '@asker:matrix.storybook.test',
		attachment: null,
		consultingType: 1,
		matrixRoomId: firstResponseRoomId,
		e2eLastMessage: null,
		messageDate: 0,
		createDate: '2026-10-08T08:00:00.000Z',
		messagesRead: true,
		postcode: 10115,
		registrationType: 'REGISTERED',
		status: 2,
		videoCallMessageDTO: null,
		topic: { id: 1, name: 'Beratung', description: '' }
	}
};

/** #1117: the actual Matrix hydrator formats a structured first response for the timeline and search. */
export const StructuredFirstResponse: Story = {
	beforeEach: () => {
		const originalService = getMatrixClientService();
		const originalFetch = globalThis.fetch;
		const candidatesUrl =
			'https://api.storybook.test/service/users/case-handover/candidates?query=1117&offset=0&count=15&archived=false';
		// The selected preview also resolves the session. This story exercises
		// the activity card's Matrix message, not a handover candidate.
		globalThis.fetch = (input, init) => {
			const url = input instanceof Request ? input.url : String(input);
			const method =
				init?.method ??
				(input instanceof Request ? input.method : 'GET');
			return url === candidatesUrl && method === 'GET'
				? Promise.resolve(Response.json({ sessions: [] }))
				: originalFetch(input, init);
		};

		const restoreDrafts = installNotificationDraftFixture([]);
		const event = new MatrixEvent({
			event_id: firstResponseEventId,
			room_id: firstResponseRoomId,
			type: 'm.room.message',
			sender: '@carimat:matrix.storybook.test',
			origin_server_ts: Date.parse('2026-10-08T08:01:00.000Z'),
			content: {
				msgtype: 'm.text',
				body: '[SYSTEM_NOTIFICATION]{"type":"FIRST_RESPONSE","version":1,"bausteine":[{"id":"greeting","body":"Schön, dass Sie sich gemeldet haben."}]}'
			}
		});
		const room = {
			roomId: firstResponseRoomId,
			findEventById: (id: string) =>
				id === firstResponseEventId ? event : null
		};
		setMatrixClientServiceRef({
			getClient: () => ({
				getUserId: () => '@storybook:matrix.storybook.test',
				getRoom: (id: string) =>
					id === firstResponseRoomId ? room : null,
				on: noop,
				off: noop
			})
		} as any);
		return () => {
			restoreDrafts();
			globalThis.fetch = originalFetch;
			setMatrixClientServiceRef(originalService);
		};
	},
	decorators: [
		withTimelineData([
			feedItem({
				id: 'first-response-1117',
				eventType: 'message.new',
				category: 'message',
				createdAt: minutesAgo(4),
				sourceSessionId: '1117',
				params: {
					roomRef: firstResponseRoomId,
					matrixEventId: firstResponseEventId,
					senderName: 'Carimat'
				}
			})
		]),
		(Story) => (
			<SessionsDataContext.Provider
				value={{
					sessions: [firstResponseSession],
					ready: true,
					dispatch: noop
				}}
			>
				<Story />
			</SessionsDataContext.Provider>
		)
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				'Carimat: Schön, dass Sie sich gemeldet haben.'
			)
		).toBeVisible();
		await expect(canvasElement).not.toHaveTextContent('FIRST_RESPONSE');
		const search = canvas.getByRole('searchbox', {
			name: 'Aktivität durchsuchen…'
		});
		await userEvent.type(search, 'Schön, dass Sie sich gemeldet haben.');
		await expect(
			canvas.getByText('Carimat: Schön, dass Sie sich gemeldet haben.')
		).toBeVisible();
		await userEvent.clear(search);
	}
};

const clientUserData = {
	...consultantUserData,
	userId: 'sb-client',
	userName: 'Storybook Client',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
};
const consentEvent = mockFeed.find((item) => item.id === '5')!;
const consentRequestPath = '/service/users/sessions/103/case-handover/42';

const installConsentStatus = (status: CaseHandoverStatus['status']) => {
	const originalFetch = globalThis.fetch;
	const consentFetch: typeof fetch = (input, init) => {
		const request = input instanceof Request ? input : undefined;
		const url = new URL(
			request?.url ?? String(input),
			window.location.href
		);
		const method = init?.method ?? request?.method ?? 'GET';
		if (url.pathname !== consentRequestPath || method !== 'GET') {
			return originalFetch(input, init);
		}
		return Promise.resolve(
			new Response(
				JSON.stringify({
					requestId: 42,
					sessionId: 103,
					status,
					canViewContent: status === 'GRANTED_PENDING_CLIENT_OPTOUT',
					clientConsent:
						status === 'GRANTED_PENDING_CLIENT_OPTOUT'
							? 'OPT_OUT'
							: 'OPT_IN',
					clientConsentRequired:
						status !== 'GRANTED_PENDING_CLIENT_OPTOUT'
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			)
		);
	};
	globalThis.fetch = consentFetch;
	// The draft fixture only answers while it owns the outer fetch guard.
	const restoreDrafts = installNotificationDraftFixture([]);
	return () => {
		restoreDrafts();
		if (globalThis.fetch === consentFetch) globalThis.fetch = originalFetch;
	};
};

const ConsentRouteProbe = () => {
	const { pathname, search } = useLocation();
	return (
		<span hidden data-testid="consent-destination">
			{pathname}
			{search}
		</span>
	);
};

/** Client (asker) view with an actionable consent request. */
export const ClientView: Story = {
	decorators: [withTimelineData(mockFeed, clientUserData)],
	beforeEach: () => installConsentStatus('PENDING_CLIENT_CONSENT')
};

export const HistoricalConsentRequest: Story = {
	globals: { viewport: { value: 'desktop1440' } },
	decorators: [
		withTimelineData(
			[{ ...consentEvent, readAt: minutesAgo(125) }],
			clientUserData
		)
	],
	beforeEach: () => installConsentStatus('CLIENT_CONSENT_DECLINED'),
	render: () => (
		<>
			<NotificationsCenter />
			<ConsentRouteProbe />
		</>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const open = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLButtonElement>(
				'.notificationsCenter__detailActions .notificationsCenter__openButton'
			);
			expect(button).toBeVisible();
			return button!;
		});
		const expectNoDecisionActions = async () => {
			await expect(
				canvas.queryByRole('button', { name: 'Zugriff freigeben' })
			).toBeNull();
			await expect(
				canvas.queryByRole('button', { name: 'Zugriff verweigern' })
			).toBeNull();
		};
		await expectNoDecisionActions();
		await expect(
			await canvas.findByText(
				'Diese Anfrage ist abgeschlossen. Es steht keine weitere Entscheidung aus.'
			)
		).toBeVisible();
		await expectNoDecisionActions();
		await userEvent.click(open);
		await expect(
			canvas.getByTestId('consent-destination')
		).toHaveTextContent(consentEvent.actionPath!);
	}
};

const actionableConsentStory = (
	status: CaseHandoverStatus['status']
): Story => ({
	globals: { viewport: { value: 'desktop1440' } },
	decorators: [withTimelineData([consentEvent], clientUserData)],
	beforeEach: () => installConsentStatus(status),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole('button', { name: 'Zugriff freigeben' })
		).toBeEnabled();
		await expect(
			canvas.getByRole('button', { name: 'Zugriff verweigern' })
		).toBeEnabled();
	}
});

export const PendingOptInConsent = actionableConsentStory(
	'PENDING_CLIENT_CONSENT'
);
export const RevocableOptOutConsent = actionableConsentStory(
	'GRANTED_PENDING_CLIENT_OPTOUT'
);

/**
 * An OPT_OUT handover does not wait for the advice seeker: the entry says the
 * counselling goes on and that they may object, never "your consent is
 * required" (the OPT_IN wording it used to borrow).
 */
export const OptOutConsentNotice: Story = {
	name: 'Opt-out notice — counselling continues, you may object',
	globals: { viewport: { value: 'desktop1440' } },
	decorators: [
		withTimelineData(
			[
				{
					...consentEvent,
					params: {
						requesterName: 'Kim G.',
						clientConsent: 'OPT_OUT',
						caseHandoverRequestId: 42
					}
				}
			],
			clientUserData
		)
	],
	beforeEach: () => installConsentStatus('GRANTED_PENDING_CLIENT_OPTOUT'),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const notice =
			'Ihre Beratung wird jetzt von Kim G. weitergeführt. Sie können widersprechen.';
		await waitFor(() =>
			expect(canvas.getAllByText(notice)[0]).toBeVisible()
		);
		await expect(
			canvas.queryByText(
				/Ihre Zustimmung ist laut Richtlinie erforderlich/
			)
		).toBeNull();
	}
};

/**
 * #1377 slice 3: a customised display filter — drafts hidden (no card, no
 * chip), System shown without a pill (no chip although unread), the tune
 * button carries the dot, and the dialog opens from it.
 */
export const WithDisplayFilter: Story = {
	decorators: [withTimelineData(mockFeed)],
	parameters: { displayFilters: customisedDisplayFilters },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByRole('button', { name: 'Ansicht einstellen' })
			).toBeVisible()
		);
		await expect(
			canvas.queryByRole('button', { name: /^Entwürfe/ })
		).not.toBeInTheDocument();
		await expect(
			canvas.queryByRole('button', { name: /^System/ })
		).not.toBeInTheDocument();
		await expect(
			canvas
				.getByRole('button', { name: 'Ansicht einstellen' })
				.querySelector('.displayFilterButton__dot')
		).not.toBeNull();
	}
};

/** The dialog wired to the store: reset removes the override (dot goes). */
export const DisplayFilterDialogOpen: Story = {
	decorators: [withTimelineData(mockFeed)],
	parameters: { displayFilters: customisedDisplayFilters },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Ansicht einstellen' })
		);
		// MUI fades the surface in; wait for the transition to settle.
		await waitFor(() => expect(body.getByRole('dialog')).toBeVisible());
		await expect(
			body.getByRole('checkbox', { name: 'In der Liste: Entwürfe' })
		).not.toBeChecked();
		await expect(
			body.getByRole('button', { name: 'Im Filter: System' })
		).toHaveTextContent('Aus');
	}
};

/** Empty state. */
export const Empty: Story = {
	decorators: [withTimelineData([])]
};

/**
 * QA sweep: one card per seeded event type (all 32, unread), so every
 * descriptor's icon, i18n strings and detail rendering can be checked in one
 * place. Order follows the registry.
 */
export const AllEventTypes: Story = {
	decorators: [
		withTimelineData(
			KNOWN_EVENT_TYPES.map((eventType, index) =>
				feedItem({
					id: `qa-${index}`,
					eventType,
					createdAt: minutesAgo(5 + index * 7),
					sourceSessionId: '101',
					actionPath: '/sessions/consultant/sessionView/room-101/101',
					// #846: mirror the backend params contract so interpolated
					// templates ({{senderDisplayName}}) render realistically.
					params:
						eventType === 'team.discussion.new'
							? {
									roomRef: '!team:matrix.example',
									senderDisplayName: 'Marge Bouvier',
									mentioned: false
								}
							: undefined
				})
			)
		)
	],
	// ADR-023: the row is the button; its event icon is decoration.
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.notificationsCenter__cardIcon')
					.length
			).toBeGreaterThan(0)
		);
		for (const icon of Array.from(
			canvasElement.querySelectorAll('.notificationsCenter__cardIcon')
		)) {
			await expect(icon.getAttribute('aria-hidden')).toBe('true');
			await expect(icon.closest('button')).not.toBeNull();
		}
	}
};

/** User-approved library choices, rendered through the real row and detail CSS. */
export const ApprovedEventIcons: Story = {
	decorators: [
		withTimelineData([
			feedItem({
				id: 'approved-thread',
				eventType: 'thread.reply.new',
				createdAt: minutesAgo(2)
			}),
			feedItem({
				id: 'approved-message',
				eventType: 'message.new',
				createdAt: minutesAgo(3)
			}),
			feedItem({
				id: 'approved-appointment',
				eventType: 'appointment.scheduled',
				createdAt: minutesAgo(4)
			})
		])
	],
	globals: { viewport: { value: 'desktop1440' }, scheme: 'light' },
	parameters: {
		design: {
			type: 'figma',
			url: 'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=7574-39299'
		},
		docs: {
			description: {
				story: 'Approved library icons and Figma timeline states: neutral grouped entries, white selected card, primary icon circle and neutral timestamp. Small text on gray uses the darker on-surface-variant token for readable contrast. Thread, outline messages and calendar retain the approved shapes and contrasting check. Request filters retain their existing selected Full / unselected Outline variants. Missing variants are later design work; the account-deletion assignment remains open.'
			}
		}
	},
	play: async ({ canvasElement }) => {
		const rowIcon = (id: string) =>
			canvasElement.querySelector<SVGSVGElement>(
				`[data-notification-id="approved-${id}"] .notificationsCenter__cardIcon svg`
			);
		await waitFor(() => expect(rowIcon('appointment')).toBeVisible());
		const expectGroupEnd = () =>
			expectTimelineGroupEnd(
				canvasElement,
				'approved-message',
				'approved-appointment'
			);
		await expectGroupEnd();
		expect(
			within(canvasElement).queryByText(
				/Ende des Aktivitätsverlaufs|End of activity history/
			)
		).not.toBeInTheDocument();

		// The browser renders the actual assets; unit SVG stubs cannot prove shape or paint.
		expect(
			rowIcon('thread')?.querySelector('path')?.getAttribute('d')
		).toContain('M15 21V18H11V8');
		expect(
			rowIcon('message')?.querySelector('path')?.getAttribute('d')
		).toContain('M7.09737 14.6816');
		const expectContrastingCheck = (icon: SVGSVGElement | null) => {
			expect(icon).toBeVisible();
			const badge = icon?.querySelector('circle');
			const check = icon?.querySelector('path:last-child');
			expect(badge).not.toBeNull();
			expect(check).not.toBeNull();
			if (!badge || !check)
				throw new Error('Calendar badge and check must render');
			const probe = document.createElement('span');
			probe.style.color = 'var(--m3-on-primary, #ffffff)';
			icon?.parentElement?.appendChild(probe);
			try {
				expect(getComputedStyle(check).fill).toBe(
					getComputedStyle(probe).color
				);
				expect(getComputedStyle(check).fill).not.toBe(
					getComputedStyle(badge).fill
				);
			} finally {
				probe.remove();
			}
		};
		expectContrastingCheck(rowIcon('appointment'));
		const threadCard = canvasElement.querySelector<HTMLButtonElement>(
			'[data-notification-id="approved-thread"] .notificationsCenter__card'
		);
		if (!threadCard) throw new Error('Thread reply card must render');
		const messageCard = canvasElement.querySelector<HTMLButtonElement>(
			'[data-notification-id="approved-message"] .notificationsCenter__card'
		);
		if (!messageCard) throw new Error('Message card must render');
		const expectColor = (
			element: Element | null,
			property:
				| 'color'
				| 'backgroundColor'
				| 'borderColor'
				| 'borderLeftColor',
			token: string
		) => {
			if (!element) throw new Error('Timeline color target must render');
			const probe = document.createElement('span');
			probe.style.color = `var(${token})`;
			element.appendChild(probe);
			try {
				expect(getComputedStyle(element)[property]).toBe(
					getComputedStyle(probe).color
				);
			} finally {
				probe.remove();
			}
		};
		expectColor(
			messageCard,
			'backgroundColor',
			'--m3-surface-container-high'
		);
		expectColor(
			messageCard.querySelector('.notificationsCenter__cardIcon'),
			'backgroundColor',
			'--m3-surface-container-lowest'
		);
		expectColor(
			messageCard.querySelector('.notificationsCenter__cardIcon'),
			'borderColor',
			'--m3-outline-variant'
		);
		expectColor(
			messageCard.querySelector('.notificationsCenter__cardTitle'),
			'color',
			'--m3-secondary'
		);
		expectColor(
			messageCard.querySelector('.notificationsCenter__cardTime'),
			'color',
			'--m3-on-surface-variant'
		);
		expectColor(
			messageCard.querySelector('.notificationsCenter__cardConnector'),
			'borderLeftColor',
			'--m3-tertiary-container'
		);
		// Phones/tablets route directly to the conversation instead of selecting a detail.
		if (window.innerWidth < 900) return;
		await userEvent.click(threadCard);
		await waitFor(() =>
			expect(threadCard).toHaveClass('notificationsCenter__card--active')
		);
		expectColor(
			threadCard,
			'backgroundColor',
			'--m3-surface-container-lowest'
		);
		expectColor(threadCard, 'borderColor', '--m3-primary');
		expectColor(
			threadCard.querySelector('.notificationsCenter__cardIcon'),
			'backgroundColor',
			'--m3-primary'
		);
		expectColor(
			threadCard.querySelector('.notificationsCenter__cardIcon'),
			'color',
			'--m3-on-primary'
		);
		expectColor(
			threadCard.querySelector('.notificationsCenter__cardTitle'),
			'color',
			'--m3-on-primary-fixed'
		);
		expectColor(
			threadCard.querySelector('.notificationsCenter__cardText'),
			'color',
			'--m3-on-tertiary-fixed'
		);
		expectColor(
			threadCard.querySelector('.notificationsCenter__cardTime'),
			'color',
			'--m3-secondary-container'
		);
		expectColor(
			threadCard.querySelector('.notificationsCenter__cardConnector'),
			'borderLeftColor',
			'--m3-primary'
		);
		expectColor(
			canvasElement.querySelector(
				'[data-notification-id="approved-thread"] .notificationsCenter__cardMenuButton'
			),
			'borderColor',
			'--m3-on-primary-container'
		);
		await userEvent.hover(threadCard);
		expectColor(
			threadCard,
			'backgroundColor',
			'--m3-surface-container-lowest'
		);
		const card = canvasElement.querySelector<HTMLButtonElement>(
			'[data-notification-id="approved-appointment"] .notificationsCenter__card'
		);
		if (!card) throw new Error('Scheduled appointment card must render');
		await userEvent.click(card);
		await waitFor(() =>
			expect(card).toHaveClass('notificationsCenter__card--active')
		);
		expectContrastingCheck(rowIcon('appointment'));
		await waitFor(() =>
			expectContrastingCheck(
				canvasElement.querySelector(
					'.notificationsCenter__detailIcon svg'
				)
			)
		);
		// Leave the user-reported thread reply selected in the interactive preview.
		await userEvent.click(threadCard);
		const search = within(canvasElement).getByPlaceholderText(
			/Aktivität durchsuchen|Search activity/
		);
		await userEvent.type(
			search,
			messageCard
				.querySelector('.notificationsCenter__cardTitle')
				?.textContent?.trim() || ''
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.notificationsCenter__listRow')
			).toHaveLength(1)
		);
		const single = canvasElement.querySelector(
			'.notificationsCenter__card'
		);
		if (!single) throw new Error('Filtered timeline card must render');
		await waitFor(() =>
			expect(
				parseFloat(getComputedStyle(single).borderBottomLeftRadius)
			).toBeGreaterThan(0)
		);
		await userEvent.clear(search);
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.notificationsCenter__listRow')
			).toHaveLength(3)
		);
		const restoredThread = canvasElement.querySelector<HTMLButtonElement>(
			'[data-notification-id="approved-thread"] .notificationsCenter__card'
		);
		if (!restoredThread)
			throw new Error('Thread card must return after clearing search');
		await userEvent.click(restoredThread);
		await expectGroupEnd();
	}
};

/**
 * #876: a planned maintenance notice to counselling-centre admins. Title and
 * text render from the locale catalogue with the window from the event params
 * (the server title/text below are only the English fallback and must not
 * show). The action opens the public status page in a new tab.
 */
const plannedServiceNotice = (
	params: NotificationFeedItem['params']
): NotificationFeedItem =>
	feedItem({
		id: 'notice-1',
		eventType: 'service.notice.planned',
		createdAt: minutesAgo(3),
		title: 'Planned maintenance',
		text: 'Planned maintenance on 2026-10-15 from 22:00 to 23:30. Current status: https://status.example.org/',
		params
	});

const plannedServiceNoticeFeed = (params: NotificationFeedItem['params']) => [
	plannedServiceNotice(params),
	...mockFeed.slice(0, 3)
];

const PLANNED_NOTICE_PARAMS = {
	campaignKey: 'maint-2026-10-15',
	maintenanceDate: '2026-10-15',
	maintenanceStart: '22:00',
	maintenanceEnd: '23:30',
	statusUrl: 'https://status.example.org/'
};

export const PlannedServiceNotice: Story = {
	decorators: [
		withTimelineData(plannedServiceNoticeFeed(PLANNED_NOTICE_PARAMS))
	],
	// The detail pane with the status-page link exists from 1200 px upwards.
	globals: { viewport: { value: 'desktop1440' } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getAllByText(/Geplante Wartung|Scheduled maintenance/)
					.length
			).toBeGreaterThan(0)
		);
		await expect(canvas.getAllByText(/22:00/).length).toBeGreaterThan(0);
		await expect(
			canvas.queryByText(/Current status:/)
		).not.toBeInTheDocument();
		const link = await canvas.findByRole('link', {
			name: /Statusseite ansehen|View status page/
		});
		await expect(link).toHaveAttribute(
			'href',
			'https://status.example.org/'
		);
		await expect(link).toHaveAttribute('target', '_blank');
		await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
		await expect(link).toHaveAccessibleName(
			/(öffnet in einem neuen Tab|opens in a new tab)/
		);
	}
};

/**
 * On a phone the card has no detail pane: tapping it opens the status page in
 * a new tab instead of jumping into the conversation list.
 */
export const PlannedServiceNoticeOnPhone: Story = {
	decorators: [
		withTimelineData(plannedServiceNoticeFeed(PLANNED_NOTICE_PARAMS))
	],
	globals: { viewport: { value: 'phone390' } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const view = canvasElement.ownerDocument.defaultView!;
		const open = fn();
		const original = view.open;
		view.open = open as unknown as typeof view.open;
		try {
			const title = await canvas.findByText(
				/Geplante Wartung|Scheduled maintenance/
			);
			await userEvent.click(title);
			await expect(open).toHaveBeenCalledTimes(1);
			await expect(open).toHaveBeenCalledWith(
				'https://status.example.org/',
				'_blank',
				'noopener,noreferrer'
			);
		} finally {
			view.open = original;
		}
	}
};

/** Without a valid status link the notice still shows, with no open action. */
export const PlannedServiceNoticeWithoutStatusLink: Story = {
	decorators: [
		withTimelineData(
			plannedServiceNoticeFeed({
				...PLANNED_NOTICE_PARAMS,
				statusUrl: undefined
			})
		)
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getAllByText(/Geplante Wartung|Scheduled maintenance/)
					.length
			).toBeGreaterThan(0)
		);
		await expect(
			canvas.queryByRole('link', {
				name: /Statusseite ansehen|View status page/
			})
		).not.toBeInTheDocument();
		await expect(
			canvas.queryByRole('button', { name: /Chat öffnen|Open chat/ })
		).not.toBeInTheDocument();
	}
};

/**
 * #1159: a deleted advice seeker's chat in the activity stream. The entry
 * opens the deletion notice in the conversations, where the counsellor moves
 * it into the archive; that also takes the entry out of this stream.
 */
const deletedAskerEvent = feedItem({
	id: 'asker-deleted-77',
	eventType: 'session.asker_deleted',
	createdAt: minutesAgo(6),
	title: 'Deleted advice seeker',
	text: "An advice seeker's chat was deleted. Their data is no longer available.",
	actionPath: '/sessions/consultant/sessionView/deleted/77'
});

export const DeletedAdviceSeeker: Story = {
	globals: { viewport: { value: 'desktop1440' } },
	decorators: [
		withTimelineData([deletedAskerEvent, ...mockFeed.slice(0, 2)])
	],
	render: () => (
		<>
			<NotificationsCenter />
			<ConsentRouteProbe />
		</>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const title = await waitFor(() => {
			const match = canvas.getAllByText(
				/Gelöschte:r Ratsuchende:r|Deleted advice seeker/
			);
			expect(match.length).toBeGreaterThan(0);
			return match[0];
		});
		await userEvent.click(title);
		const open = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLButtonElement>(
				'.notificationsCenter__detailActions .notificationsCenter__openButton'
			);
			expect(button).toBeVisible();
			return button!;
		});
		await userEvent.click(open);
		await expect(
			canvas.getByTestId('consent-destination')
		).toHaveTextContent('/sessions/consultant/sessionView/deleted/77');
	}
};

/**
 * #3064: an advice seeker deleted a chat or their account. The counsellor is
 * told until when the chat can still be read, and opens it from here.
 */
export const DeletionScheduled: Story = {
	globals: { viewport: { value: 'desktop1440' } },
	decorators: [
		withTimelineData([
			feedItem({
				id: 'deletion-scheduled-101',
				eventType: 'session.deletion_scheduled',
				createdAt: minutesAgo(6),
				sourceSessionId: '101',
				title: 'Chat will be deleted',
				text: 'An advice seeker deleted a chat. You can still read it for a limited time.',
				params: {
					readableUntil: new Date(2030, 0, 15, 10, 0).toISOString()
				}
			}),
			...mockFeed.slice(0, 2)
		])
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getAllByText(/bis 15\.01\.2030, 10:00 Uhr/)[0]
			).toBeVisible()
		);
	}
};

/**
 * #2500: what a counsellor's absence cancelled. The advice seeker's card opens
 * the conversation; the counsellor's record names the number and opens nothing.
 */
export const AbsenceCancellations: Story = {
	globals: { viewport: { value: 'desktop1440' } },
	decorators: [
		withTimelineData([
			feedItem({
				id: 'absence-asker',
				eventType: 'appointment.cancelled.absence',
				createdAt: minutesAgo(3),
				sourceSessionId: '101',
				actionPath: '/sessions/user/view/room-101/101'
			}),
			feedItem({
				id: 'absence-record',
				eventType: 'absence.appointments.cancelled',
				createdAt: minutesAgo(4),
				params: { cancelled: 3 }
			}),
			...mockFeed.slice(0, 2)
		])
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getAllByText(
					/Termine während Ihrer Abwesenheit abgesagt|Appointments cancelled during your absence/
				).length
			).toBeGreaterThan(0)
		);
		await expect(canvasElement).toHaveTextContent(/: 3\./);
		await expect(canvasElement).not.toHaveTextContent('{{cancelled}}');
	}
};

/**
 * ORISO-UserService#1874: the feed no longer stores the appointment's time.
 * The card loads it through the conversation's appointments and names it;
 * without it (see AbsenceCancellations) the card reads the same, minus the time.
 */
const stubAbsenceAppointment = () => {
	resetAppointmentStartsCache();
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async (input, init) => {
		const url =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.toString()
					: input.url;
		if (url.endsWith('/service/users/sessions/101/appointments')) {
			return new Response(
				JSON.stringify([
					{
						id: 'appt-101',
						sessionId: 101,
						startTime: '2026-12-10T09:00:00Z',
						endTime: '2026-12-10T10:00:00Z',
						status: 'CANCELLED'
					}
				]),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			);
		}
		return originalFetch(input, init);
	};
	return () => {
		globalThis.fetch = originalFetch;
		resetAppointmentStartsCache();
	};
};

export const AbsenceCancellationWithLoadedTime: Story = {
	globals: { viewport: { value: 'desktop1440' } },
	decorators: [
		withTimelineData([
			feedItem({
				id: 'absence-asker-timed',
				eventType: 'appointment.cancelled.absence',
				createdAt: minutesAgo(3),
				sourceSessionId: '101',
				actionPath: '/sessions/user/view/room-101/101',
				params: {
					sourceSessionId: 101,
					appointmentId: 'appt-101'
				}
			})
		])
	],
	beforeEach: stubAbsenceAppointment,
	play: async ({ canvasElement }) => {
		const day = new Date('2026-12-10T09:00:00Z').toLocaleDateString('de', {
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		});
		await waitFor(() =>
			expect(canvasElement.textContent ?? '').toMatch(
				new RegExp(`${day}|December 10, 2026`)
			)
		);
		await expect(canvasElement).not.toHaveTextContent(
			'{{appointmentDate}}'
		);
	}
};

/**
 * #1535: an unsent draft loaded from the server sits in the timeline next to
 * the two events that used to show as a bare "Activity" card — the asker's
 * first reply ("Ihre ersten Schritte") and the end of an anonymous chat.
 */
export const DraftAndChatEvents: Story = {
	decorators: [
		withTimelineData(
			[
				feedItem({
					id: 'first-response',
					eventType: 'first_response.received',
					createdAt: minutesAgo(3),
					sourceSessionId: '103',
					actionPath: '/sessions/user/view/session/103'
				}),
				feedItem({
					id: 'finished',
					eventType: 'conversation.finished',
					createdAt: minutesAgo(40),
					sourceSessionId: '104',
					params: {
						sourceSessionId: '104',
						roomRef: '!anon:matrix.example'
					}
				})
			],
			{
				...consultantUserData,
				userId: 'sb-client',
				userName: 'Storybook Client',
				grantedAuthorities: []
			}
		)
	],
	beforeEach: async () => {
		if (
			getValueFromCookie('keycloak') ||
			getValueFromCookie('refreshToken')
		) {
			throw new Error(
				'Draft story requires a preview without existing credentials'
			);
		}
		const cookiePath = window.location.pathname;
		const token = `fixture.${btoa(
			JSON.stringify({
				iss: 'https://storybook.invalid',
				sub: 'timeline-draft',
				sid: crypto.randomUUID()
			})
		)}.fixture`;
		const owner = {};
		const controller = new AbortController();
		let removeFrameAccess = () => {};
		let removeDraftFeed = () => {};
		const dispose = () => {
			controller.abort();
			removeDraftFeed();
			removeFrameAccess();
			unbindDraftCryptographyClient(owner);
			if (getValueFromCookie('keycloak') === token)
				deleteCookieByName('keycloak', cookiePath);
		};
		try {
			setValueInCookie('keycloak', token, cookiePath);
			const cryptography = await initDraftKeys(owner, controller.signal);
			const scopeKey = 'scope:!room103:matrix.example|thread:main';
			const opaqueScope = await cryptography.opaqueScope(scopeKey);
			removeFrameAccess = installStoryFrameAccess(opaqueScope);
			const text = await cryptography.seal(opaqueScope, {
				scopeKey,
				text: 'Private draft content',
				actionPath: '/sessions/user/view/session/103',
				sourceSessionId: 103,
				roomRef: '!room103:matrix.example'
			});
			removeDraftFeed = installNotificationDraftFixture(
				[{ scopeKey: opaqueScope, text, updatedAt: minutesAgo(15) }],
				`Bearer ${token}`
			);
			return dispose;
		} catch (error) {
			dispose();
			throw error;
		}
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getAllByText('Entwurf gespeichert').length
			).toBeGreaterThan(0)
		);
		await expect(
			canvas.getAllByText('Ihre ersten Schritte').length
		).toBeGreaterThan(0);
		await expect(
			canvas.getAllByText('Chat beendet').length
		).toBeGreaterThan(0);
		await expect(
			canvas.queryByText('Private draft content')
		).not.toBeInTheDocument();
	}
};

/** #1714: the visible timeline distinguishes transfer, first acceptance and refusal. */
export const HandoverEventGlyphs: Story = {
	decorators: [
		withTimelineData([
			feedItem({
				id: 'glyph-transfer',
				eventType: 'case.handover.granted',
				createdAt: minutesAgo(2)
			}),
			feedItem({
				id: 'glyph-accepted',
				eventType: 'inquiry.accepted',
				createdAt: minutesAgo(3)
			}),
			feedItem({
				id: 'glyph-denied',
				eventType: 'case.handover.consent.declined',
				createdAt: minutesAgo(4)
			})
		])
	],
	play: async ({ canvasElement }) => {
		// Known approved SVG shapes, checked at the public rendered cards rather
		// than the descriptor map. The unit SVG stub cannot prove visual identity.
		const cases = [
			{
				id: 'glyph-transfer',
				shape: 'M37.5124 79.1667',
				viewBox: '0 0 100 100'
			},
			{
				id: 'glyph-accepted',
				shape: 'M16.55 8L13 4.45',
				viewBox: '0 0 24 24'
			},
			{
				id: 'glyph-denied',
				shape: 'M13.6667 7.5L12.5 6.33333',
				viewBox: '0 0 20 20'
			}
		];
		for (const glyph of cases) {
			const row = canvasElement.querySelector<HTMLElement>(
				`[data-notification-id="${glyph.id}"]`
			)!;
			const checkVisibleGlyph = (icon: SVGSVGElement | null) => {
				expect(icon).toBeVisible();
				expect(icon).toHaveAttribute('viewBox', glyph.viewBox);
				expect(
					icon?.querySelector('path')?.getAttribute('d')
				).toContain(glyph.shape);
			};
			checkVisibleGlyph(
				row.querySelector('.notificationsCenter__cardIcon svg')
			);
			const card = row.querySelector<HTMLButtonElement>(
				'.notificationsCenter__card'
			)!;
			expect(card).toBeVisible();
			await userEvent.click(card);
			await waitFor(() => {
				expect(
					row.querySelector('.notificationsCenter__card--active')
				).toBeVisible();
				checkVisibleGlyph(
					row.querySelector('.notificationsCenter__cardIcon svg')
				);
				expect(row).toHaveClass(
					'notificationsCenter__listRow--withExpander'
				);
			});
		}
	}
};

const groupedPagingFeed = Array.from({ length: 10 }, (_, index) =>
	feedItem({
		id: `group-${index}`,
		eventType: 'message.new',
		createdAt: minutesAgo(index + 1)
	})
);
const loadGroupedHistory = fn(async () => {});

/** The real pagination controls follow the final row without breaking its rounded edge. */
export const GroupWithMoreActivity: Story = {
	decorators: [
		withTimelineData(groupedPagingFeed, consultantUserData, {
			hasOlderNotifications: true,
			loadOlderNotifications: loadGroupedHistory
		})
	],
	globals: { viewport: { value: 'desktop1440' } },
	beforeEach: () => {
		loadGroupedHistory.mockClear();
	},
	play: async ({ canvasElement }) => {
		await expectTimelineGroupEnd(canvasElement, 'group-8', 'group-9');
		await userEvent.click(
			within(canvasElement).getByRole('button', {
				name: /Ältere Aktivitäten laden|Load older activity/
			})
		);
		await expect(loadGroupedHistory).toHaveBeenCalledOnce();
		await expectTimelineGroupEnd(canvasElement, 'group-8', 'group-9');
	}
};

export const GroupWithHistoryError: Story = {
	decorators: [
		withTimelineData(groupedPagingFeed, consultantUserData, {
			olderNotificationsError: true,
			loadOlderNotifications: loadGroupedHistory
		})
	],
	globals: { viewport: { value: 'desktop1440' } },
	beforeEach: () => {
		loadGroupedHistory.mockClear();
	},
	play: async ({ canvasElement }) => {
		await expectTimelineGroupEnd(canvasElement, 'group-8', 'group-9');
		expect(within(canvasElement).getByRole('alert')).toBeVisible();
		await userEvent.click(
			within(canvasElement).getByRole('button', {
				name: /Erneut versuchen|Try again/
			})
		);
		await expect(loadGroupedHistory).toHaveBeenCalledOnce();
		await expectTimelineGroupEnd(canvasElement, 'group-8', 'group-9');
	}
};

/**
 * FE#1952: someone opened the counsellor's video direct link and knocks. The
 * entry rings with the call tone (covered by tests, not visible here); a
 * click on the card previews it, and "Join" starts the call of that
 * conversation (covered by `NotificationsCenter.knockCall.test.tsx`).
 */
export const KnockOnDirectLink: Story = {
	// #2226: the knock card shows its conversation, which resolves the
	// session like the chat does; no handover candidates in this story.
	beforeEach: () => {
		const originalFetch = globalThis.fetch;
		globalThis.fetch = (input, init) => {
			const url = input instanceof Request ? input.url : String(input);
			return url.includes('/service/users/case-handover/candidates?')
				? Promise.resolve(Response.json({ sessions: [] }))
				: originalFetch(input, init);
		};
		return () => {
			globalThis.fetch = originalFetch;
		};
	},
	decorators: [
		withTimelineData([
			feedItem({
				id: 'knock-video',
				eventType: 'call.knock.requested',
				createdAt: minutesAgo(1),
				sourceSessionId: '500',
				actionPath:
					'/sessions/consultant/sessionView/!direct:matrix.example/500',
				params: {
					conversationType: 'AGENCY_COUNSELLING',
					roomRef: '!direct:matrix.example',
					medium: 'VIDEO'
				}
			}),
			feedItem({
				id: 'knock-audio',
				eventType: 'call.knock.requested',
				createdAt: minutesAgo(12),
				readAt: minutesAgo(10),
				sourceSessionId: '501',
				actionPath:
					'/sessions/consultant/sessionView/!direct-audio:matrix.example/501',
				params: {
					conversationType: 'AGENCY_COUNSELLING',
					roomRef: '!direct-audio:matrix.example',
					medium: 'AUDIO'
				}
			})
		])
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getAllByText('Jemand klopft an – Videoanruf').length
			).toBeGreaterThan(0)
		);
		await expect(
			canvas.getAllByText('Jemand klopft an – Audioanruf').length
		).toBeGreaterThan(0);
	}
};

const colleagueCaseRoomId = '!colleague:matrix.example';
const colleagueCase: ListItemInterface = {
	...firstResponseSession,
	consultant: {
		...firstResponseSession.consultant,
		id: 'sb-colleague',
		consultantId: 'sb-colleague',
		username: 'colleague'
	},
	session: {
		...firstResponseSession.session,
		id: 612,
		matrixRoomId: colleagueCaseRoomId
	}
};

/**
 * Frank, 2026-11-16: a call invitation from a colleague's 1:1 case, in whose
 * room the counsellor only sits silently (ADR-002 §1). The entry used to show
 * a bare summary card; it now says why the conversation is not shown. The
 * backend no longer sends these invitations to silent colleagues
 * (ORISO-UserService); this covers entries that already exist.
 */
export const InvitationFromColleaguesCase: Story = {
	beforeEach: () => {
		const originalService = getMatrixClientService();
		const originalFetch = globalThis.fetch;
		// The chat resolves as a colleague's 1:1 case: the counsellor only
		// sits in its room silently (ADR-002 §1).
		globalThis.fetch = (input, init) => {
			const url = input instanceof Request ? input.url : String(input);
			if (url.includes('/service/users/case-handover/candidates?')) {
				return Promise.resolve(Response.json({ sessions: [] }));
			}
			// Without a granted handover the colleague's case stays curtained.
			if (url.endsWith('/612/case-handover')) {
				return Promise.resolve(
					Response.json({ canViewContent: false })
				);
			}
			return url.includes('/service/users/sessions/')
				? Promise.resolve(Response.json({ sessions: [colleagueCase] }))
				: originalFetch(input, init);
		};
		const room = {
			roomId: colleagueCaseRoomId,
			getMyMembership: () => 'join',
			getMember: () => null,
			getLiveTimeline: () => ({ getEvents: () => [] })
		};
		setMatrixClientServiceRef({
			getClient: () => ({
				getUserId: () => '@storybook:matrix.storybook.test',
				getRoom: (id: string) => (id === room.roomId ? room : null),
				on: noop,
				off: noop
			})
		} as any);
		return () => {
			globalThis.fetch = originalFetch;
			setMatrixClientServiceRef(originalService);
		};
	},
	decorators: [
		withTimelineData([
			feedItem({
				id: 'invite-colleague',
				eventType: 'call.invited',
				createdAt: minutesAgo(2),
				sourceSessionId: '612',
				actionPath:
					'/sessions/consultant/sessionView/!colleague:matrix.example/612',
				params: {
					conversationType: 'AGENCY_COUNSELLING',
					roomRef: '!colleague:matrix.example',
					medium: 'VIDEO'
				}
			})
		])
	],
	globals: { viewport: { value: 'desktop1440' } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByText('Sie wurden zu einem Anruf eingeladen.')
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="activity-conversation-hidden"]'
				)
			).toBeTruthy()
		);
		// Opening leads to the case's curtain, where access can be requested.
		await expect(
			canvas.getByText(
				/Dieser Fall ist für Sie gerade nicht einsehbar|not visible to you/
			)
		).toBeVisible();
	}
};
