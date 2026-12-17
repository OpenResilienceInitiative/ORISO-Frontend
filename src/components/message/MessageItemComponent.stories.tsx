import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { resolveColour } from '../../../.storybook/outlineAssertions';
import { ALIAS_MESSAGE_TYPES } from '../../api/apiSendAliasMessage';
import {
	ActiveSessionContext,
	AUTHORITIES,
	E2EEContext,
	UserDataContext,
	type ExtendedSessionInterface
} from '../../globalState';
import { ConsultantListContext } from '../../globalState/provider/ConsultantListProvider';
import { ServerSettingsContext } from '../../globalState/provider/ServerSettingsProvider';
import type { UserDataInterface } from '../../globalState/interfaces';
import { MessageItemComponent, type MessageItem } from './MessageItemComponent';
import {
	buildVisibleToPrefix,
	SUPERVISOR_FEEDBACK_PREFIX
} from './messageConstants';
import { composerHtmlToTransportMarkup } from '../messageSubmitInterface/composerTransportEncoding';
import { useSilentAudio } from '../voicePlayer/__storybook__/silentAudio';
import { buildSupervisionTimeline } from '../session/sessionHelpers';
import { Modality } from '../session/getModality';
import {
	MOCK_ASKER_MATRIX_ID,
	MOCK_CONSULTANT_MATRIX_ID,
	MOCK_GROUP_MODERATOR_MATRIX_ID,
	mockActiveSession1on1,
	mockActiveSessionGroup,
	mockAppointmentAliasContent,
	mockConsultantListContext,
	mockE2EEContext,
	mockE2eeParams,
	mockLongGermanMessage,
	mockMessageItem,
	mockMessageItemComponentProps,
	mockServerSettingsContext,
	mockCaseHandoverGrantedMessage,
	mockManyReactions,
	mockReactions,
	mockSystemNotificationMessage,
	mockUserData,
	mockVisibilityMessage,
	mockVisibilityMessageForViewer
} from './MessageItemComponent.mocks';
import {
	MESSAGE_STORY_BACKGROUND,
	desktop1440Globals,
	mobileParameters,
	phone320Globals,
	tablet820Globals,
	phone390Globals,
	tablet834Globals
} from './messageStoryShell';
import { StandingAccessPreferenceStoryFixture } from '../caseHandover/standingAccessPreferenceStoryFixture';
import './message.styles.scss';
import englishCatalogue from '../../resources/i18n/en/common.json';
import frenchCatalogue from '../../resources/i18n/fr/common.json';

/** The shape of a consultant-list entry the bubble reads names from. */
type ConsultantListEntry = {
	value?: string;
	username?: string;
	rawUsername?: string;
	consultantDisplayName?: string;
	firstName?: string;
	lastName?: string;
	/** Legal-name label as `prepareConsultantDataForSelect` builds it. */
	label?: string;
};

type MessageItemStoryParameters = {
	activeSession?: ExtendedSessionInterface;
	userData?: UserDataInterface;
	avatarMembers?: UserService.Schemas.ChatMemberResponseDTO[];
	/**
	 * Entries for `ConsultantListContext`. This is the list the bubble used to
	 * pull a counsellor's legal name out of (#1486), so a story has to be able
	 * to seed it with one.
	 */
	consultantList?: ConsultantListEntry[];
};

function MessageItemContextDecorator({
	activeSession,
	userData,
	consultantList,
	avatarMembers,
	children,
	compact = false
}: {
	activeSession: ExtendedSessionInterface;
	userData: UserDataInterface;
	consultantList?: ConsultantListEntry[];
	avatarMembers?: UserService.Schemas.ChatMemberResponseDTO[];
	children: React.ReactNode;
	compact?: boolean;
}) {
	const consultantListContextValue = consultantList
		? { ...mockConsultantListContext(), consultantList }
		: mockConsultantListContext();
	return (
		<ServerSettingsContext.Provider value={mockServerSettingsContext()}>
			<ConsultantListContext.Provider
				value={consultantListContextValue as never}
			>
				<E2EEContext.Provider value={mockE2EEContext()}>
					<UserDataContext.Provider
						value={{
							userData,
							setUserData: () => {},
							reloadUserData: async () => null as any
						}}
					>
						<ActiveSessionContext.Provider
							value={{
								activeSession,
								avatarMembers,
								reloadActiveSession: () => {},
								readActiveSession: () => {}
							}}
						>
							<div
								style={{
									maxWidth: compact ? 390 : 1000,
									padding: compact
										? '16px 12px'
										: '24px 16px',
									background: MESSAGE_STORY_BACKGROUND
								}}
							>
								{children}
							</div>
						</ActiveSessionContext.Provider>
					</UserDataContext.Provider>
				</E2EEContext.Provider>
			</ConsultantListContext.Provider>
		</ServerSettingsContext.Provider>
	);
}

const baseHandlers = {
	handleDecryptionErrors: () => {},
	handleDecryptionSuccess: () => {},
	e2eeParams: mockE2eeParams()
};

const longMessageArgs = {
	...mockMessageItemComponentProps({
		isMyMessage: false,
		userId: MOCK_ASKER_MATRIX_ID,
		askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
		message: mockLongGermanMessage
	}),
	...baseHandlers
};

/** `.messageItem` enters at scale(0.98). Measuring mid-animation is why
 *  "Long message — expanded — tablet 834" failed in CI: the 700–770 band
 *  accepts 0.98×width, then expand settles at scale(1) and the delta is ~14px.
 *  Desktop's 769–771 band happens to wait this out. Same pin as
 *  CaseHandoverClientCards "Pending client consent". */
const waitForMessageEnterAnimation = async (canvasElement: HTMLElement) => {
	const messageItem =
		canvasElement.querySelector<HTMLElement>('.messageItem');
	expect(messageItem).not.toBeNull();
	await waitFor(() => {
		const style = getComputedStyle(messageItem!);
		expect(style.opacity).toBe('1');
		expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(style.transform);
	});
};

const verifyLongMessageState = async ({
	canvasElement,
	expanded,
	minWidth,
	maxWidth
}: {
	canvasElement: HTMLElement;
	expanded: boolean;
	minWidth: number;
	maxWidth: number;
}) => {
	const canvas = within(canvasElement);
	const showMore = await canvas.findByRole('button', {
		name: /^(Mehr anzeigen|Show more)$/
	});
	const bubble = canvasElement.querySelector<HTMLElement>(
		'.messageItem__message--wide'
	);
	expect(bubble).not.toBeNull();

	await waitForMessageEnterAnimation(canvasElement);

	await waitFor(() => {
		const width = bubble!.getBoundingClientRect().width;
		expect(width).toBeGreaterThanOrEqual(minWidth);
		expect(width).toBeLessThanOrEqual(maxWidth);
	});

	if (!expanded) return;

	const collapsedWidth = bubble!.getBoundingClientRect().width;
	await userEvent.click(showMore);
	await canvas.findByRole('button', {
		name: /^(Weniger anzeigen|Show less)$/
	});
	await waitFor(() => {
		expect(
			Math.abs(bubble!.getBoundingClientRect().width - collapsedWidth)
		).toBeLessThanOrEqual(1);
	});
};

const meta = {
	title: 'Components/Chat/MessageItem',
	component: MessageItemComponent,
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				component:
					'Chat message row (avatar, bubble, kebab). Production `.messageItem__kebabButton` is a **32×32px** touch zone (Figma Message Menu 772:18407 / issue #564 Android Compact). See `AndroidCompactKebabTouchZone`.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps(),
		...baseHandlers
	},
	decorators: [
		(Story, { parameters }) => (
			<MessageItemContextDecorator
				activeSession={
					(parameters as MessageItemStoryParameters).activeSession ??
					mockActiveSession1on1()
				}
				userData={
					(parameters as MessageItemStoryParameters).userData ??
					mockUserData()
				}
				consultantList={
					(parameters as MessageItemStoryParameters).consultantList
				}
				avatarMembers={
					(parameters as MessageItemStoryParameters).avatarMembers
				}
				compact={Boolean(
					(parameters as { compactShell?: boolean }).compactShell
				)}
			>
				<Story />
			</MessageItemContextDecorator>
		)
	]
} satisfies Meta<typeof MessageItemComponent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ClientIn1on1Incoming: Story = {
	name: 'Client 1-on-1 incoming (animal avatar)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: 'Sanftes Alpaka Kala',
			username: 'sanftes.alpaka.kala@oriso.invalid'
		}),
		...baseHandlers
	}
};

/** The colour an element actually sits on: the first opaque ancestor fill. */
const backdropOf = (element: Element): string => {
	for (let node = element.parentElement; node; node = node.parentElement) {
		const fill = getComputedStyle(node).backgroundColor;
		if (fill && !/rgba\(.*,\s*0\)$/.test(fill) && fill !== 'transparent') {
			return fill;
		}
	}
	return getComputedStyle(document.body).backgroundColor;
};

/**
 * Avatar ring contract (Frontend#1134). The 6 px ring around every message
 * avatar is cut out of the bubble in the colour of the chat canvas, so it
 * must follow light and dark. A fixed light ring (#ebe2e2 before) shows as a
 * white halo on the dark canvas.
 */
const avatarRingPlay: Story['play'] = async ({ canvasElement }) => {
	await waitFor(() =>
		expect(
			canvasElement.querySelector('.messageItem__avatar')
		).not.toBeNull()
	);
	const avatar = canvasElement.querySelector(
		'.messageItem__avatar'
	) as HTMLElement;
	const style = getComputedStyle(avatar);
	// The shared chat avatar frame paints the ring with its own background
	// through a transparent 6 px border (Frontend#2463).
	await expect(style.borderTopWidth).toBe('6px');
	await expect(style.borderTopColor).toBe('rgba(0, 0, 0, 0)');
	await expect(style.backgroundClip).toBe('border-box');
	await expect(style.backgroundColor).toBe(backdropOf(avatar.parentElement!));
};

export const AvatarRingContractLight: Story = {
	...ClientIn1on1Incoming,
	name: 'Avatar ring contract · light',
	globals: { scheme: 'light' },
	play: avatarRingPlay
};

export const AvatarRingContractDark: Story = {
	...ClientIn1on1Incoming,
	name: 'Avatar ring contract · dark',
	globals: { scheme: 'dark' },
	play: avatarRingPlay
};

export const ClientIn1on1Outgoing: Story = {
	name: 'Client 1-on-1 outgoing (animal avatar)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			message:
				'Danke, dass du dich meldest. Lass uns zuerst die nächsten 10 Minuten strukturieren.'
		}),
		...baseHandlers
	}
};

/**
 * Issue #564 / Figma Android Compact: kebab (⋮) touch zone must be 32×32px.
 * Uses the real MessageItemComponent + production `message.styles.scss`.
 */
export const AndroidCompactKebabTouchZone: Story = {
	globals: phone390Globals,
	name: 'Android Compact — kebab 32×32 touch zone',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		compactShell: true,
		docs: {
			description: {
				story: 'Incoming + outgoing rows on a compact viewport. Each `.messageItem__kebabButton` must measure **32×32px** (min-width/height + box-sizing from production SCSS).'
			}
		}
	},
	render: () => (
		<div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
			<MessageItemComponent
				{...mockMessageItemComponentProps({
					isMyMessage: false,
					userId: MOCK_ASKER_MATRIX_ID,
					askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
					displayName: 'Sanftes Alpaka Kala',
					username: 'sanftes.alpaka.kala@oriso.invalid',
					message: 'Okay. Ich bin gerade zuhause und kann schreiben.'
				})}
				{...baseHandlers}
			/>
			<MessageItemComponent
				{...mockMessageItemComponentProps({
					isMyMessage: true,
					userId: MOCK_CONSULTANT_MATRIX_ID,
					displayName: 'Beratende Person Kim G.',
					username: 'kim.g@oriso.invalid',
					message:
						'Danke, dass du dich meldest. Lass uns zuerst die nächsten 10 Minuten strukturieren.'
				})}
				{...baseHandlers}
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() => {
			const kebabs = canvasElement.querySelectorAll(
				'.messageItem__kebabButton'
			);
			expect(kebabs.length).toBeGreaterThanOrEqual(2);
			kebabs.forEach((button) => {
				const rect = (button as HTMLElement).getBoundingClientRect();
				expect(Math.round(rect.width)).toBe(32);
				expect(Math.round(rect.height)).toBe(32);
				// German is the preview default; keep the assertion readable
				// in either language rather than pinning one.
				expect(button.getAttribute('aria-label')).toMatch(
					/^(More|Weitere Optionen)$/
				);
			});
		});
		// Keep canvas typed usage so Storybook interaction panel stays wired.
		expect(
			canvas.getAllByLabelText(/^(More|Weitere Optionen)$/).length
		).toBeGreaterThanOrEqual(2);
	}
};

/** #1254: the last row must not stretch its controls into composer clearance. */
export const LastMessageSideColumn: Story = {
	name: 'Last message — avatar and menu beside bubble — phone 390',
	globals: phone390Globals,
	parameters: {
		...mobileParameters,
		docs: {
			description: {
				story: 'Incoming and outgoing messages above reserved composer space. Avatar and menu positions must follow their own message row, including after the menu opens.'
			}
		}
	},
	render: () => (
		<div
			data-testid="last-message-timeline"
			style={{
				height: 500,
				overflowY: 'auto'
			}}
		>
			<div
				style={{
					minHeight: 900,
					paddingBottom: 196,
					boxSizing: 'border-box'
				}}
			>
				{[false, true].map((isMyMessage) => (
					<MessageItemComponent
						key={String(isMyMessage)}
						{...mockMessageItemComponentProps({
							_id: `side-column-${isMyMessage ? 'outgoing' : 'incoming'}`,
							isMyMessage,
							userId: isMyMessage
								? MOCK_CONSULTANT_MATRIX_ID
								: MOCK_ASKER_MATRIX_ID,
							message: isMyMessage
								? 'Danke, dass du dich meldest. Wir nehmen uns Zeit für deine Fragen.'
								: 'Ich brauche Hilfe.'
						})}
						{...baseHandlers}
					/>
				))}
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		await waitForMessageEnterAnimation(canvasElement);
		const verifyControls = () => {
			const rows = canvasElement.querySelectorAll(
				'.messageItem__messageWrap'
			);
			expect(rows.length).toBe(2);
			rows.forEach((row) => {
				const bubble = row.querySelector('.messageItem__message')!;
				const column = row.querySelector('.messageItem__sideColumn')!;
				const bubbleRect = bubble.getBoundingClientRect();
				const rowRect = row.getBoundingClientRect();
				const columnRect = column.getBoundingClientRect();
				expect(
					Math.abs(columnRect.top - rowRect.top)
				).toBeLessThanOrEqual(1);
				expect(
					Math.abs(columnRect.bottom - rowRect.bottom)
				).toBeLessThanOrEqual(1);
				for (const selector of [
					'.messageItem__avatar',
					'.messageItem__kebabButton'
				]) {
					const control = row
						.querySelector(selector)!
						.getBoundingClientRect();
					expect(control.top).toBeLessThan(bubbleRect.bottom + 40);
					expect(control.bottom).toBeGreaterThan(bubbleRect.top - 40);
				}
			});
		};
		await waitFor(verifyControls);
		const buttons = canvasElement.querySelectorAll<HTMLButtonElement>(
			'.messageItem__kebabButton'
		);
		await userEvent.click(buttons[buttons.length - 1]);
		await waitFor(verifyControls);
		const lastButton = buttons[buttons.length - 1];
		const timeline = within(canvasElement).getByTestId(
			'last-message-timeline'
		);
		const menu = canvasElement.ownerDocument.querySelector<HTMLElement>(
			'.messageItem__actionMenu'
		)!;
		await waitFor(() => {
			const menuRect = menu.getBoundingClientRect();
			const viewportHeight =
				canvasElement.ownerDocument.defaultView!.innerHeight;
			expect(menuRect.top).toBeGreaterThanOrEqual(0);
			expect(menuRect.bottom).toBeLessThanOrEqual(viewportHeight);
		});
		const buttonTop = lastButton.getBoundingClientRect().top;
		const menuTop = menu.getBoundingClientRect().top;
		timeline.scrollTop = 100;
		await waitFor(() => {
			const buttonDelta =
				lastButton.getBoundingClientRect().top - buttonTop;
			const menuDelta = menu.getBoundingClientRect().top - menuTop;
			expect(buttonDelta).toBeLessThan(-20);
			expect(Math.abs(menuDelta - buttonDelta)).toBeLessThanOrEqual(2);
		});
	}
};

export const GroupIncoming: Story = {
	name: 'Group incoming (initials avatar)',
	parameters: {
		activeSession: mockActiveSessionGroup(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
			rid: mockActiveSessionGroup().rid,
			displayName: 'Angela K',
			username: 'angela.k@oriso.invalid',
			message:
				'Kurzes Update für das Team: Der Fall bleibt heute bei mir.'
		}),
		...baseHandlers
	}
};

export const GroupOutgoing: Story = {
	name: 'Group outgoing (initials avatar)',
	parameters: {
		activeSession: mockActiveSessionGroup(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			rid: mockActiveSessionGroup().rid,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			message:
				'Verstanden, ich übernehme die Rückmeldung an die Klientin.'
		}),
		...baseHandlers
	}
};

export const NormalMessage: Story = {
	name: 'Normal text message',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID
		}),
		...baseHandlers
	}
};

export const EndedCall: Story = {
	name: 'Ended call with durable attendance',
	parameters: NormalMessage.parameters,
	// #1338: the card asks the server whether the call really ended; it did.
	beforeEach: () => {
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
			if (url.includes('/service/matrix/calls/state')) {
				return new Response(
					JSON.stringify({
						sourceRoomId: '!conversation:example',
						callId: 'call-story',
						callRoomId: '!media:example',
						callType: 'video',
						invitedAt: Date.parse('2026-09-11T09:00:00Z'),
						durationSeconds: 125,
						state: 'ended'
					}),
					{
						status: 200,
						headers: { 'content-type': 'application/json' }
					}
				);
			}
			return realFetch(input, init);
		}) as typeof window.fetch;
		return () => {
			window.fetch = realFetch;
		};
	},
	args: {
		...NormalMessage.args,
		rid: '!conversation:example',
		callLifecycle: {
			callId: 'call-story',
			roomRef: '!conversation:example',
			callRoomId: '!media:example',
			state: 'ended',
			callType: 'video',
			startedAt: '2026-09-11T09:00:00Z',
			endedAt: '2026-09-11T09:02:05Z',
			durationSeconds: 125,
			participants: [
				{ userId: '@alex:example', displayName: 'Alex Test' },
				{ userId: '@sam:example', displayName: 'Sam Test' }
			]
		}
	},
	play: async ({ canvas, canvasElement }) => {
		await waitForMessageEnterAnimation(canvasElement);
		// #2237: the title is the call type (and topic); the state sits
		// once, below it.
		await expect(
			canvas.getByText(/^(Videoanruf|Video call)( · .+)?$/)
		).toBeVisible();
		await expect(canvas.getByText(/^(Beendet|Ended)$/)).toBeVisible();
		const attendance = within(
			canvas.getByRole('group', { name: /Teilgenommen|Attended/ })
		);
		await expect(
			attendance.getByRole('img', { name: 'Alex Test' })
		).toBeVisible();
		await expect(
			attendance.getByRole('img', { name: 'Sam Test' })
		).toBeVisible();
		await expect(attendance.getAllByRole('img')).toHaveLength(2);
		await expect(
			attendance.getByText(/(?:Teilgenommen|Attended) · 2/)
		).toBeVisible();
		await expect(canvas.getByText(/02:05/)).toBeVisible();
		await expect(
			canvasElement.querySelector(
				'.messageItem__message:not(.messageItem__message--systemNotification)'
			)
		).toBeNull();
	}
};

export const SystemNotification: Story = {
	name: 'System notification',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: 'system',
			displayName: 'system',
			username: 'system',
			message: mockSystemNotificationMessage
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const avatar = canvasElement.querySelector<HTMLElement>(
				'.carimatMessageFrame__avatar'
			)!;
			const title = within(canvasElement).getByText('Carimat');
			expect(title.getBoundingClientRect().left).toBeGreaterThanOrEqual(
				avatar.getBoundingClientRect().right + 8
			);
		});
	}
};

export const CaseHandoverGranted: Story = {
	name: 'Case handover granted (system card)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: 'system',
			displayName: 'system',
			username: 'system',
			message: mockCaseHandoverGrantedMessage
		}),
		...baseHandlers
	},
	// Legacy notice label "Counsellor is ill" must render neutrally (#1536).
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() => expect(canvas.getByText('Carimat')).toBeVisible());
		// Rendered inside the collapsed details panel.
		await expect(
			await canvas.findByText(/Unplanned absence|Ungeplant abwesend/)
		).toBeInTheDocument();
		await expect(canvas.queryByText(/is ill|erkrankt/i)).toBeNull();
	}
};

/* ORISO-Frontend#1315: UserService tells the advice seeker once, in her own
   room, that a supervisor of the counselling centre reads along (standing
   supervision, ADR-008 addendum 2026-09-05). Wording is a DRAFT until the
   data protection officer signs it off. */
const supervisionActiveMessage = (storedWording?: string) =>
	`[SYSTEM_NOTIFICATION]${JSON.stringify({
		type: 'SUPERVISION_ACTIVE',
		agencyName: 'Beratungsstelle Springfield',
		...(storedWording
			? { description: storedWording, wording: 'STORED' }
			: {
					description:
						'In dieser Beratung liest bei Beratungsstelle Springfield eine erfahrene Supervisor:in mit.'
				})
	})}`;

const SUPERVISION_ACTIVE_STORED =
	'Bei Beratungsstelle Springfield liest eine Supervisor:in mit (freigegebener Wortlaut der Beratungsstelle).';

const supervisionActiveArgs = (storedWording?: string) => ({
	...mockMessageItemComponentProps({
		isMyMessage: false,
		userId: MOCK_CONSULTANT_MATRIX_ID,
		displayName: 'Karina P',
		username: 'karina.p@oriso.invalid',
		message: supervisionActiveMessage(storedWording)
	}),
	...baseHandlers
});

export const SupervisionActive: Story = {
	name: 'Supervision active — advice seeker is told (#1315)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'Posted once per conversation when a standing supervisor is attached. The platform info card (`ChatSystemMessageCard`), no Carimat; names the counselling centre only, never the supervisor. Worded here in the reader language and register. DRAFT wording pending the data protection officer.'
			}
		}
	},
	args: supervisionActiveArgs(),
	play: async ({ canvas }) => {
		const card = await canvas.findByTestId('supervision-active-notice');
		// Message rows fade in; wait for the end of the entry animation.
		await waitFor(() => expect(card).toBeVisible());
		await expect(card).toHaveTextContent(
			/Supervisor:in liest mit|supervisor reads along/i
		);
		await expect(card).toHaveTextContent(
			/(bei|at) Beratungsstelle Springfield/
		);
		await expect(canvas.queryByText('Carimat')).toBeNull();
	}
};

export const SupervisionActiveStoredWording: Story = {
	name: 'Supervision active — approved stored wording (#1315)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'An operator stored the approved wording in UserService (`supervision_notice_template`); the server marks it `wording: "STORED"` and the card shows it as sent.'
			}
		}
	},
	args: supervisionActiveArgs(SUPERVISION_ACTIVE_STORED),
	play: async ({ canvas }) => {
		const card = await canvas.findByTestId('supervision-active-notice');
		await waitFor(() => expect(card).toBeVisible());
		await expect(card).toHaveTextContent(/freigegebener Wortlaut/);
	}
};

export const SupervisionActiveMobile390: Story = {
	name: 'Supervision active — phone 390 (#1315)',
	globals: phone390Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		...mobileParameters
	},
	args: supervisionActiveArgs(),
	play: async ({ canvas, canvasElement }) => {
		const card = await canvas.findByTestId('supervision-active-notice');
		await waitFor(() => expect(card).toBeVisible());
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(
			canvasElement.clientWidth + 1
		);
	}
};

export const AppointmentSet: Story = {
	name: 'Appointment set',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			message: '',
			alias: {
				messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_SET,
				content: mockAppointmentAliasContent
			}
		}),
		...baseHandlers
	}
};

export const DeletedMessage: Story = {
	name: 'Deleted message',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			t: 'rm',
			message: 'Diese Nachricht wurde gelöscht.'
		}),
		...baseHandlers
	}
};

export const LongMessage: Story = {
	name: 'Long message with show more',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			message: mockLongGermanMessage
		}),
		...baseHandlers
	}
};

export const LongMessageCollapsedMobile390: Story = {
	name: 'Long message — collapsed — mobile 390',
	globals: phone390Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		...mobileParameters
	},
	args: longMessageArgs,
	play: ({ canvasElement }) =>
		verifyLongMessageState({
			canvasElement,
			expanded: false,
			minWidth: 280,
			maxWidth: 350
		})
};

export const LongMessageExpandedMobile390: Story = {
	name: 'Long message — expanded — mobile 390',
	globals: phone390Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		...mobileParameters
	},
	args: longMessageArgs,
	play: ({ canvasElement }) =>
		verifyLongMessageState({
			canvasElement,
			expanded: true,
			minWidth: 280,
			maxWidth: 350
		})
};

export const LongMessageCollapsedTablet834: Story = {
	name: 'Long message — collapsed — tablet 834',
	globals: tablet834Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: longMessageArgs,
	play: ({ canvasElement }) =>
		verifyLongMessageState({
			canvasElement,
			expanded: false,
			minWidth: 700,
			maxWidth: 770
		})
};

export const LongMessageExpandedTablet834: Story = {
	name: 'Long message — expanded — tablet 834',
	globals: tablet834Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: longMessageArgs,
	play: ({ canvasElement }) =>
		verifyLongMessageState({
			canvasElement,
			expanded: true,
			minWidth: 700,
			maxWidth: 770
		})
};

export const LongMessageCollapsedDesktop1440: Story = {
	name: 'Long message — collapsed — desktop 1440',
	globals: desktop1440Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: longMessageArgs,
	play: ({ canvasElement }) =>
		verifyLongMessageState({
			canvasElement,
			expanded: false,
			minWidth: 769,
			maxWidth: 771
		})
};

export const LongMessageExpandedDesktop1440: Story = {
	name: 'Long message — expanded — desktop 1440',
	globals: desktop1440Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: longMessageArgs,
	play: ({ canvasElement }) =>
		verifyLongMessageState({
			canvasElement,
			expanded: true,
			minWidth: 769,
			maxWidth: 771
		})
};

export const IncomingWithReactions: Story = {
	name: 'Incoming with reactions',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: 'Sanftes Alpaka Kala',
			username: 'sanftes.alpaka.kala@oriso.invalid'
		}),
		reactions: mockReactions(),
		onReact: () => {},
		onUnreact: () => {},
		...baseHandlers
	}
};

/** Un-reacting from the menu closes it and hands focus back to the kebab. */
export const UnreactFromMenuReturnsFocus: Story = {
	name: 'Un-react from menu — focus back on the kebab',
	parameters: IncomingWithReactions.parameters,
	args: {
		...IncomingWithReactions.args,
		onUnreact: fn()
	},
	play: async ({ canvasElement, args }) => {
		const kebab = canvasElement.querySelector<HTMLButtonElement>(
			'.messageItem__kebabButton'
		);
		expect(kebab).not.toBeNull();
		await userEvent.click(kebab!);
		const mine = await waitFor(() => {
			const button = document.querySelector<HTMLButtonElement>(
				'.messageItem__actionMenuReactionEmoji--mine'
			);
			expect(button).not.toBeNull();
			return button!;
		});
		await userEvent.click(mine);
		expect(args.onUnreact).toHaveBeenCalledWith('$own-reaction-1');
		await waitFor(() => {
			expect(
				document.querySelector(
					'.messageItem__actionMenuReactionEmoji--mine'
				)
			).toBeNull();
			expect(document.activeElement).toBe(kebab);
		});
	}
};

export const OutgoingWithReactions: Story = {
	name: 'Outgoing with reactions (delivered)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			isNotRead: true,
			message:
				'Danke für deine Offenheit. Wir schauen uns das morgen gemeinsam an.'
		}),
		reactions: mockReactions(),
		onReact: () => {},
		onUnreact: () => {},
		...baseHandlers
	}
};

async function assertReactionRailScrollsHorizontally(
	canvasElement: HTMLElement
) {
	await waitForMessageEnterAnimation(canvasElement);
	const item = canvasElement.querySelector<HTMLElement>('.messageItem')!;
	const bubble = item.querySelector<HTMLElement>('.messageItem__message')!;
	const rail = item.querySelector<HTMLElement>('.messageItem__reactions')!;
	const pills = Array.from(
		rail.querySelectorAll<HTMLButtonElement>('button')
	);
	expect(pills.length).toBeGreaterThan(3);

	// Constrain the real message's host, rather than asserting CSS declarations.
	const host = item.parentElement!;
	const originalWidth = host.style.width;
	const originalMaxWidth = host.style.maxWidth;
	try {
		for (const width of [320, 390, 412, 820, 1440]) {
			host.style.width = `${width}px`;
			host.style.maxWidth = '100%';
			await waitFor(() => {
				const bounds = host.getBoundingClientRect();
				for (const element of [
					bubble,
					item.querySelector<HTMLElement>('.messageItem__avatar')!,
					item.querySelector<HTMLElement>(
						'.messageItem__kebabButton'
					)!
				]) {
					const rect = element.getBoundingClientRect();
					expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
					expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
				}
				expect(bubble.scrollWidth).toBeLessThanOrEqual(
					bubble.clientWidth + 1
				);
				pills.forEach((pill) =>
					expect(pill.offsetTop).toBe(pills[0].offsetTop)
				);
			});
		}

		host.style.width = '320px';
		expect(rail.scrollWidth).toBeGreaterThan(rail.clientWidth);
		const initialBubble = bubble.getBoundingClientRect();
		// Tabbing into an off-screen reaction must bring it into view without
		// moving the whole message. This is the native button/scroll-container path.
		pills[0].focus();
		for (let index = 1; index < pills.length; index++)
			await userEvent.tab();
		expect(document.activeElement).toBe(pills[pills.length - 1]);
		await waitFor(() => {
			const last = pills[pills.length - 1].getBoundingClientRect();
			const visible = rail.getBoundingClientRect();
			expect(last.left).toBeGreaterThanOrEqual(visible.left - 1);
			expect(last.right).toBeLessThanOrEqual(visible.right + 1);
		});
		expect(bubble.getBoundingClientRect().left).toBeCloseTo(
			initialBubble.left,
			0
		);
		pills[0].focus();
		await waitFor(() => expect(rail.scrollLeft).toBe(0));
		const kebab = item.querySelector<HTMLButtonElement>(
			'.messageItem__kebabButton'
		)!;
		await userEvent.click(kebab);
		await waitFor(() =>
			expect(
				document.querySelector('.messageItem__actionMenuReactionEmoji')
			).not.toBeNull()
		);
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(document.activeElement).toBe(kebab));
		expect(bubble.getBoundingClientRect().left).toBeCloseTo(
			initialBubble.left,
			0
		);
	} finally {
		host.style.width = originalWidth;
		host.style.maxWidth = originalMaxWidth;
	}
}

export const OutgoingWithManyReactions: Story = {
	name: 'Outgoing with many reactions (horizontal scroll)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		// Narrow shell so the chip rail overflows and must scroll (#564).
		compactShell: true,
		docs: {
			description: {
				story: 'Many reaction chips stay on one row and scroll horizontally (`overflow-x: auto`) instead of wrapping.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			isNotRead: true,
			message: 'Viele Reaktionen: die Chip-Leiste scrollt horizontal.'
		}),
		reactions: mockManyReactions(),
		onReact: () => {},
		onUnreact: () => {},
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		await assertReactionRailScrollsHorizontally(canvasElement);
	}
};

export const IncomingWithManyReactions: Story = {
	name: 'Incoming with many reactions (horizontal scroll)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		compactShell: true,
		docs: {
			description: {
				story: 'Many reaction chips stay on one row and scroll horizontally (`overflow-x: auto`) instead of wrapping.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: 'Sanftes Alpaka Kala',
			username: 'sanftes.alpaka.kala@oriso.invalid'
		}),
		reactions: mockManyReactions(),
		onReact: () => {},
		onUnreact: () => {},
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		await assertReactionRailScrollsHorizontally(canvasElement);
	}
};

export const OutgoingDelivered: Story = {
	name: 'Outgoing delivered (single checkmark)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			isNotRead: true,
			message: 'Diese Nachricht ist zugestellt, aber noch nicht gelesen.'
		}),
		onReact: () => {},
		...baseHandlers
	}
};

export const OutgoingRead: Story = {
	name: 'Outgoing read (double checkmark)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			isNotRead: false,
			message: 'Diese Nachricht wurde bereits gelesen.'
		}),
		onReact: () => {},
		...baseHandlers
	}
};

export const OutgoingSendFailed: Story = {
	name: 'Outgoing send failed (cross)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			isNotRead: true,
			message: 'Diese Nachricht hat den Server nicht erreicht.'
		}),
		sendFailed: true,
		onReact: () => {},
		...baseHandlers
	}
};

export const IncomingEncryptionBroke: Story = {
	name: 'Incoming encryption broke (cross)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Leila Pavlov',
			username: 'leila.p@oriso.invalid',
			isNotRead: true,
			message: 'Diese Nachricht konnte nicht entschlüsselt werden.'
		}),
		// Incoming message whose Megolm decryption failed: the red cross shows
		// on the received message (not own-message-only), labelled
		// "Verschlüsselung gebrochen".
		encryptionBroke: true,
		onReact: () => {},
		...baseHandlers
	}
};

export const WideLongMessageDesktop: Story = {
	name: 'Long text widens bubble (desktop 770px)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			message:
				'Hier ist das folgende Problem mit der Länge der Chatnachrichten: Oft sind die natürlich wie in einem Chat nicht so lang, weil sie eine direkte Unterhaltung sind. Manchmal sind das aber riesige Textbrocken, und da wäre auf dem Desktop besser, wenn die eher die breite Variante nutzen, damit die Zeilen nicht endlos umbrechen und der Text gut lesbar bleibt.'
		}),
		...baseHandlers
	}
};

export const OutgoingWithVisibility: Story = {
	name: 'Outgoing with visibility chip',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			message: mockVisibilityMessage
		}),
		...baseHandlers
	}
};

export const GroupMessageEveryoneNoChip: Story = {
	name: 'Group message everyone can see — NO visibility chip',
	parameters: {
		activeSession: mockActiveSessionGroup(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'Regression pin for ORISO-Frontend#892. A group message with no recipient restriction addresses everyone, so the chip must **not** render. Before the fix it showed "visible only to: Alle" — a restriction chip claiming there is no restriction.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
			displayName: 'Angela K',
			username: 'angela.k@oriso.invalid',
			message:
				'Kurzes Update für das Team: Der Fall bleibt heute bei mir.'
		}),
		...baseHandlers
	}
};

export const GroupMessageRestrictedShowsChip: Story = {
	name: 'Group message restricted — chip IS shown',
	parameters: {
		activeSession: mockActiveSessionGroup(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'The other half of the pin: when the message really is limited to some participants, the chip must still appear. Guards against the #892 fix hiding the chip everywhere.\n\nThe recipient list names the viewer ("Karina P" from `mockUserData`) on purpose. A restricted message addressed to *other* people is hidden from the viewer entirely — `MessageItemComponent` returns `null` — so a story built on that fixture would render an empty frame and pin nothing.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
			displayName: 'Angela K',
			username: 'angela.k@oriso.invalid',
			message: mockVisibilityMessageForViewer
		}),
		...baseHandlers
	}
};

/**
 * Figma "Message Menu" (666:25242): the open kebab is a 28×32 red pill with
 * **white** dots, and the menu lists "Reply directly" first.
 *
 * Pins the regression Frank reported: `.messageItem__kebabButton svg` forced
 * 20×20 and `path, circle { fill: #17191c }` applied to *every* glyph, so
 * opening the menu shrank the pill and painted its white dots near-black.
 */
export const KebabActiveState: Story = {
	name: 'Kebab open — red pill, white dots (Figma 666:25242)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'Click the ⋮ and the trigger must stay a 28×32 red pill with white dots. Also the only story that wires `onReplyDirect`, so "Reply directly" is actually rendered.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: 'Sanftes Alpaka Kala',
			username: 'sanftes.alpaka.kala@oriso.invalid',
			message: 'Okay. Ich bin gerade zuhause und kann schreiben.'
		}),
		onReact: () => {},
		onUnreact: () => {},
		onReplyDirect: () => {},
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const kebab = canvasElement.querySelector(
			'.messageItem__kebabButton'
		) as HTMLElement;
		expect(kebab).toBeTruthy();
		kebab.click();

		await waitFor(() => {
			const active = canvasElement.querySelector(
				'.messageItem__kebabIconActive'
			) as HTMLElement;
			expect(active).toBeTruthy();

			const rect = active.getBoundingClientRect();
			expect(Math.round(rect.width)).toBe(28);
			expect(Math.round(rect.height)).toBe(32);

			// The dots must take the pill's on-colour — this is the exact bit
			// the blanket `path { fill: #17191c }` used to clobber.
			const dots = active.querySelectorAll('circle');
			expect(dots.length).toBe(3);
			const onColour = getComputedStyle(active).color;
			dots.forEach((dot) => {
				expect(getComputedStyle(dot).fill).toBe(onColour);
				expect(getComputedStyle(dot).fill).not.toBe('rgb(23, 25, 28)');
			});
		});

		await waitFor(() => {
			const menu = document.querySelector(
				'.messageItem__actionMenu'
			) as HTMLElement;
			expect(menu).toBeTruthy();
			expect(getComputedStyle(menu).backgroundColor).toBe(
				'rgb(255, 255, 255)'
			);
			expect(menu.textContent).toMatch(/Reply directly|Direkt antworten/);
		});
	}
};

/** The six recent reactions and the more button remain visible in one line. */
const checkQuickReactionRow = async ({
	canvasElement
}: {
	canvasElement: HTMLElement;
}) => {
	const trigger = canvasElement.querySelector(
		'.messageItem__kebabButton'
	) as HTMLElement;
	expect(trigger).toBeTruthy();
	await userEvent.click(trigger);
	const row = await waitFor(() => {
		const found = document.querySelector(
			'.messageItem__actionMenuReactions'
		) as HTMLElement;
		expect(found).toBeTruthy();
		expect(found.getBoundingClientRect().top).toBeGreaterThan(0);
		return found;
	});
	const controls = [...row.querySelectorAll('button')];
	expect(controls).toHaveLength(7);
	const rowRect = row.getBoundingClientRect();
	const menuRect = (
		row.closest('.messageItem__actionMenu') as HTMLElement
	).getBoundingClientRect();
	expect(menuRect.left).toBeGreaterThanOrEqual(0);
	expect(menuRect.right).toBeLessThanOrEqual(window.innerWidth);
	const triggerRect = trigger.getBoundingClientRect();
	expect(
		menuRect.right <= triggerRect.left ||
			menuRect.left >= triggerRect.right ||
			menuRect.bottom <= triggerRect.top ||
			menuRect.top >= triggerRect.bottom
	).toBe(true);
	const rects = controls.map((control) => control.getBoundingClientRect());
	for (let index = 0; index < rects.length; index += 1) {
		const rect = rects[index];
		expect(Math.abs(rect.top - rects[0].top)).toBeLessThan(1);
		expect(rect.width).toBeGreaterThanOrEqual(24);
		expect(rect.height).toBeGreaterThanOrEqual(24);
		expect(rect.left).toBeGreaterThanOrEqual(rowRect.left - 0.5);
		expect(rect.right).toBeLessThanOrEqual(rowRect.right + 0.5);
		if (index > 0)
			expect(rect.left).toBeGreaterThanOrEqual(
				rects[index - 1].right - 0.5
			);
	}
	const more = row.querySelector(
		'.messageItem__actionMenuReactionMore'
	) as HTMLElement;
	more.focus();
	expect(document.activeElement).toBe(more);
	await userEvent.keyboard('{Enter}');
	await waitFor(() =>
		expect(
			document.querySelector('[data-testid="emoji-picker-popup"]')
		).toBeTruthy()
	);
	await userEvent.click(more);
	await waitFor(() =>
		expect(
			document.querySelector('[data-testid="emoji-picker-popup"]')
		).toBeNull()
	);
	// Leave nothing open: the next story's accessibility audit must not see
	// this story's action menu or emoji picker.
	await userEvent.keyboard('{Escape}');
	await waitFor(() => {
		expect(document.querySelector('.messageItem__actionMenu')).toBeNull();
		expect(document.querySelector('.EmojiPickerReact')).toBeNull();
	});
};

export const QuickReactionsDesktop: Story = {
	...KebabActiveState,
	name: 'Quick reactions — one row desktop',
	globals: desktop1440Globals,
	play: checkQuickReactionRow
};
export const QuickReactionsTablet: Story = {
	...KebabActiveState,
	name: 'Quick reactions — one row tablet',
	globals: tablet820Globals,
	play: checkQuickReactionRow
};
export const QuickReactionsMobile: Story = {
	...KebabActiveState,
	name: 'Quick reactions — one row mobile',
	globals: phone390Globals,
	play: checkQuickReactionRow
};
export const QuickReactionsNarrow: Story = {
	...KebabActiveState,
	name: 'Quick reactions — one row narrow',
	globals: phone320Globals,
	play: checkQuickReactionRow
};

/**
 * Same pins as `KebabActiveState`, but for the **outgoing** side: the kebab
 * lives in the right side column (`--right`) and the menu is positioned from
 * the other edge, so the fix has to hold there independently.
 */
export const KebabActiveStateOutgoing: Story = {
	name: 'Kebab open — outgoing side (Figma 666:25242)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'Outgoing counterpart of the incoming kebab pin. Also asserts the full emoji picker renders **above** the action menu that opened it.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			message:
				'Danke, dass du dich meldest. Lass uns zuerst die nächsten 10 Minuten strukturieren.'
		}),
		onReact: () => {},
		onUnreact: () => {},
		onReplyDirect: () => {},
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const kebab = canvasElement.querySelector(
			'.messageItem__kebabButton--right'
		) as HTMLElement;
		expect(kebab).toBeTruthy();
		kebab.click();

		await waitFor(() => {
			const active = canvasElement.querySelector(
				'.messageItem__kebabIconActive'
			) as HTMLElement;
			expect(active).toBeTruthy();

			const rect = active.getBoundingClientRect();
			expect(Math.round(rect.width)).toBe(28);
			expect(Math.round(rect.height)).toBe(32);

			const dots = active.querySelectorAll('circle');
			expect(dots.length).toBe(3);
			const onColour = getComputedStyle(active).color;
			dots.forEach((dot) => {
				expect(getComputedStyle(dot).fill).toBe(onColour);
				expect(getComputedStyle(dot).fill).not.toBe('rgb(23, 25, 28)');
			});
		});

		const menu = await waitFor(() => {
			const found = document.querySelector(
				'.messageItem__actionMenu'
			) as HTMLElement;
			expect(found).toBeTruthy();
			return found;
		});
		expect(menu.textContent).toMatch(/Reply directly|Direkt antworten/);

		// The menu must stay inside the viewport on this side too — it is
		// positioned from the right edge, so a wrong clamp pushes it off-screen.
		const menuRect = menu.getBoundingClientRect();
		expect(menuRect.left).toBeGreaterThanOrEqual(0);
		expect(menuRect.right).toBeLessThanOrEqual(window.innerWidth);

		// The picker the quick row opens has to sit ON TOP of that menu.
		const more = menu.querySelector(
			'.messageItem__actionMenuReactionMore'
		) as HTMLElement;
		expect(more).toBeTruthy();
		more.click();

		await waitFor(() => {
			const picker = document.querySelector(
				'[data-testid="emoji-picker-popup"]'
			) as HTMLElement;
			expect(picker).toBeTruthy();
			expect(Number(getComputedStyle(picker).zIndex)).toBeGreaterThan(
				Number(menu.style.zIndex)
			);

			// …and beside the menu, not over its entries.
			const pickerRect = picker.getBoundingClientRect();
			const menuRect2 = menu.getBoundingClientRect();
			const overlaps = !(
				pickerRect.right <= menuRect2.left ||
				pickerRect.left >= menuRect2.right ||
				pickerRect.bottom <= menuRect2.top ||
				pickerRect.top >= menuRect2.bottom
			);
			expect(overlaps).toBe(false);
			expect(pickerRect.left).toBeGreaterThanOrEqual(0);
			expect(pickerRect.right).toBeLessThanOrEqual(window.innerWidth);
		});

		// Close the third-party picker again before the accessibility audit:
		// its search field carries `aria-controls="epr-search-id"`, which axe
		// rejects. Whether the audit saw that field depended on how fast the
		// picker had rendered (the dev run happens to miss it). The menu stays
		// open, so its own markup is still audited.
		more.click();
		await waitFor(() =>
			expect(
				document.querySelector('[data-testid="emoji-picker-popup"]')
			).toBeNull()
		);
	}
};

/** The outgoing trigger also remains accessible at the narrowest supported width. */
export const QuickReactionsOutgoingNarrow: Story = {
	...KebabActiveStateOutgoing,
	name: 'Quick reactions — outgoing one row narrow',
	globals: phone320Globals,
	play: checkQuickReactionRow
};

/**
 * #1081: the action menu must follow its message. It used to be positioned once
 * at open time and frozen there, so scrolling the conversation left it pointing
 * at a different message — and the next click applied "Reply directly" or
 * "Delete Message" to something the counsellor was no longer looking at.
 *
 * Renders inside a short scroll container so the story can actually scroll.
 */
export const KebabMenuFollowsScroll: Story = {
	name: 'Kebab open — menu follows the message on scroll (#1081)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'Open the ⋮ and scroll the container: the menu keeps the same offset to its message instead of staying put.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: 'Sanftes Alpaka Kala',
			username: 'sanftes.alpaka.kala@oriso.invalid',
			message: 'Okay. Ich bin gerade zuhause und kann schreiben.'
		}),
		onReact: () => {},
		onUnreact: () => {},
		onReplyDirect: () => {},
		...baseHandlers
	},
	decorators: [
		(Story) => (
			<div
				data-testid="scroll-container"
				style={{ height: 260, overflowY: 'auto' }}
			>
				<div style={{ height: 200 }} />
				<Story />
				<div style={{ height: 600 }} />
			</div>
		)
	],
	play: async ({ canvasElement }) => {
		const kebab = canvasElement.querySelector(
			'.messageItem__kebabButton'
		) as HTMLElement;
		expect(kebab).toBeTruthy();
		kebab.click();

		const menu = await waitFor(() => {
			const found = document.querySelector(
				'.messageItem__actionMenu'
			) as HTMLElement;
			expect(found).toBeTruthy();
			// Wait for floating-ui to place it, not the off-screen default.
			expect(found.getBoundingClientRect().top).toBeGreaterThan(-1000);
			return found;
		});

		const offsetBefore =
			menu.getBoundingClientRect().top -
			kebab.getBoundingClientRect().top;

		const kebabTopBefore = kebab.getBoundingClientRect().top;
		const scroller = canvasElement.querySelector(
			'[data-testid="scroll-container"]'
		) as HTMLElement;
		scroller.scrollTop = 120;
		scroller.dispatchEvent(new Event('scroll'));

		await waitFor(() => {
			// Guard against a vacuous pass: if the container did not actually
			// scroll, "the offset is unchanged" is true for the wrong reason.
			expect(
				kebabTopBefore - kebab.getBoundingClientRect().top
			).toBeGreaterThan(100);

			const offsetAfter =
				menu.getBoundingClientRect().top -
				kebab.getBoundingClientRect().top;
			// The menu tracks the trigger: their distance is unchanged.
			expect(Math.abs(offsetAfter - offsetBefore)).toBeLessThan(2);
		});

		// And it is still inside the viewport after the scroll.
		const rect = menu.getBoundingClientRect();
		expect(rect.left).toBeGreaterThanOrEqual(0);
		expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
	}
};

/**
 * T21: the thread entry under a root message — reply count and
 * "Author: last reply…" on one line — opens the thread.
 */
export const ThreadEntryWithLastReply: Story = {
	name: 'Thread entry — replies + "Author: last reply…" (T21)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: 'Sanftes Alpaka Kala',
			username: 'sanftes.alpaka.kala@oriso.invalid',
			message:
				'Es sind ein paar Briefe gekommen, die ich nicht aufgemacht habe. Mahnbescheide, glaube ich.'
		}),
		...baseHandlers,
		renderMode: 'main',
		threadsEnabled: true,
		threadSummary: {
			replyCount: 2,
			lastReplyText:
				'Sanftes Alpaka Kala: Okay. Vielleicht nächste Woche, wenn ich weiß, wie es mit dem Vertrag weitergeht.'
		},
		onOpenThread: fn()
	},
	play: async ({ canvasElement, args }) => {
		const entry = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="thread-entry"]'
			);
			expect(element).not.toBeNull();
			return element!;
		});
		await expect(entry.textContent).toContain('2 Antworten');
		const preview = entry.querySelector<HTMLElement>(
			'[data-cy="thread-entry-preview"]'
		)!;
		await expect(preview.textContent).toContain('Sanftes Alpaka Kala:');
		// One line, ellipsis — never a second line (D1: the entry follows
		// the chat text scale, label/medium 12/16 — one line-height plus rounding).
		await expect(
			preview.getBoundingClientRect().height
		).toBeLessThanOrEqual(
			Number.parseFloat(getComputedStyle(preview).lineHeight) + 2
		);
		await expect(getComputedStyle(preview).textOverflow).toBe('ellipsis');
		const bubble = canvasElement.querySelector<HTMLElement>(
			'.messageItem__message'
		)!;
		const bubbleRect = bubble.getBoundingClientRect();
		const entryRect = entry.getBoundingClientRect();
		await expect(Math.abs(entryRect.left - bubbleRect.left)).toBeLessThan(
			1
		);
		await expect(Math.abs(entryRect.right - bubbleRect.right)).toBeLessThan(
			1
		);
		await expect(getComputedStyle(entry).borderRadius).toBe(
			getComputedStyle(bubble).borderRadius
		);
		await expect(entry.scrollWidth).toBeLessThanOrEqual(entry.clientWidth);
		entry.focus();
		await userEvent.keyboard('{Enter}');
		await expect(args.onOpenThread).toHaveBeenCalledTimes(1);
	}
};

/** Same reply-entry contract in constrained conversation columns. */
export const ThreadEntryPhone: Story = {
	...ThreadEntryWithLastReply,
	name: 'Thread entry — phone alignment (W02)',
	render: (args) => (
		<div style={{ width: 320, maxWidth: '100%' }}>
			<MessageItemComponent {...args} />
		</div>
	)
};

export const ThreadEntryOutgoing: Story = {
	...ThreadEntryWithLastReply,
	name: 'Thread entry — outgoing short message alignment (W02)',
	args: {
		...ThreadEntryWithLastReply.args,
		isMyMessage: true,
		message: 'Danke.'
	}
};

export const ThreadEntryTablet: Story = {
	...ThreadEntryWithLastReply,
	name: 'Thread entry — tablet alignment (W02)',
	render: (args) => (
		<div style={{ width: 820, maxWidth: '100%' }}>
			<MessageItemComponent {...args} />
		</div>
	)
};

/* ---------------------------------------------------------------------------
 * T49 — the supervision side room's system notice.
 *
 * The notice is not a message someone wrote: `buildSupervisionTimeline`
 * (session/sessionHelpers.ts) builds it in the frontend and prepends it to the
 * side room's timeline. Its `[SYSTEM_NOTIFICATION]` payload carries
 * `type: 'SUPERVISION_NOTICE'`, and that type is what makes
 * `MessageItemComponent` return the **Carimat organism** (`ErstantwortSequence`
 * → `CarimatMessageFrame`) instead of the generic system-notification chrome.
 *
 * That was the promise in T49, and until now it could only be seen two levels
 * up — in `Components/Session/SidePanel` "first visit, empty side room" and in
 * the stage story "(a2)". Here it stands at the block that actually renders it.
 *
 * The fixtures come from `buildSupervisionTimeline` itself rather than a
 * hand-written payload, so a change to the builder shows up here instead of
 * quietly passing against a copy of what it used to emit.
 * ------------------------------------------------------------------------- */

const SUPERVISION_ROOM_ID = '!storybook-supervision:example.org';
const SUPERVISION_NOTICE_TITLE = 'Supervision';
const SUPERVISION_NOTICE_TEXT =
	'Supervision durch Angela K. ist aktiv. Eine andere Supervisorin oder einen anderen Supervisor können Sie über das Plus neben dem Mail-Symbol anfragen.';

const buildSupervisionNoticeTimeline = (messages: MessageItem[] = []) =>
	buildSupervisionTimeline(messages, {
		roomId: SUPERVISION_ROOM_ID,
		title: SUPERVISION_NOTICE_TITLE,
		description: SUPERVISION_NOTICE_TEXT,
		askerMatrixUserId: MOCK_ASKER_MATRIX_ID
	});

/** One counsellor line under the notice — the side room's first real message. */
const supervisionFirstMessage = (): MessageItem =>
	mockMessageItem({
		_id: 'supervision-msg-1',
		rid: SUPERVISION_ROOM_ID,
		userId: MOCK_CONSULTANT_MATRIX_ID,
		displayName: 'Beratende Person Kim G.',
		username: 'kim.g@oriso.invalid',
		message:
			'Ich komme beim Thema Mahnbescheide nicht weiter und hätte gern einen zweiten Blick darauf.',
		messageDate: { str: 'Heute', date: null }
	});

const renderSupervisionTimeline = (items: MessageItem[]) => (
	<div style={{ display: 'flex', flexDirection: 'column' }}>
		{items.map((item) => (
			<MessageItemComponent
				key={item._id}
				{...mockMessageItemComponentProps(item)}
				{...baseHandlers}
			/>
		))}
	</div>
);

/**
 * The whole point of T49, asserted rather than eyeballed: the notice is drawn
 * with the Carimat organism and carries **none** of the generic system chrome.
 *
 * Every negative check is scoped to the notice's own subtree — in the story
 * where a real message sits below it, a kebab and a bubble legitimately exist
 * on that message, and an unscoped `querySelector` would pass for the wrong
 * reason (or fail for one).
 */
const expectCarimatNoticeStructure = async (canvasElement: HTMLElement) => {
	const notice = await waitFor(() => {
		const element = canvasElement.querySelector<HTMLElement>(
			'.messageItem--supervisionNotice'
		);
		expect(element).not.toBeNull();
		return element!;
	});

	// Carimat structure: the staged sequence and its pseudonym card.
	expect(
		notice.querySelector('[data-testid="erstantwort-sequence"]')
	).not.toBeNull();
	expect(notice.querySelector('.carimatMessageFrame')).not.toBeNull();
	expect(notice.querySelector('.carimatMessageFrame__avatar')).not.toBeNull();
	expect(
		notice.querySelector<HTMLElement>('.carimatMessageFrame__name')
			?.textContent
	).toBe('Carimat');
	await waitFor(() =>
		expect(within(notice).getByText(SUPERVISION_NOTICE_TITLE)).toBeVisible()
	);
	expect(
		notice.querySelector<HTMLElement>('.carimatMessageFrame__subtitle')
			?.textContent
	).toMatch(/^(Systembenachrichtigung|System Notification)$/);
	expect(
		notice.querySelector<HTMLElement>(
			'.carimatMessageFrame__bubble .erstantwort__body'
		)?.textContent
	).toBe(SUPERVISION_NOTICE_TEXT);

	// No generic system-notification chrome: no kebab, no notification bubble
	// class, no bot avatar, no two-line notification header.
	expect(notice.querySelector('.messageItem__kebabButton')).toBeNull();
	expect(
		notice.querySelector('.messageItem__message--systemNotification')
	).toBeNull();
	expect(notice.querySelector('.messageItem__avatar--bot')).toBeNull();
	expect(notice.querySelector('.messageItem__botAvatarIcon')).toBeNull();
	expect(
		notice.querySelector('.messageItem__systemNotificationHeaderText')
	).toBeNull();
	expect(
		notice.querySelector('.messageItem__systemNotificationDescription')
	).toBeNull();

	return notice;
};

/** Header labels must clear the entire avatar frame, including its backdrop. */
const expectReadableCarimatHeader = async (notice: HTMLElement) => {
	const card = notice.querySelector<HTMLElement>('.carimatMessageFrame')!;
	const avatar = notice.querySelector<HTMLElement>(
		'.carimatMessageFrame__avatar'
	)!;
	const labels = notice.querySelectorAll<HTMLElement>(
		'.carimatMessageFrame__name, .carimatMessageFrame__subtitle'
	);
	const originalWidth = card.style.width;
	const originalMaxWidth = card.style.maxWidth;
	try {
		for (const width of [320, 390, 412, 820, 1440]) {
			card.style.width = `${width}px`;
			card.style.maxWidth = '100%';
			await waitFor(() => {
				for (const label of labels) {
					const rect = label.getBoundingClientRect();
					expect(rect.left).toBeGreaterThanOrEqual(
						avatar.getBoundingClientRect().right + 8
					);
					expect(rect.right).toBeLessThanOrEqual(
						card.getBoundingClientRect().right + 1
					);
					expect(label.scrollWidth).toBeLessThanOrEqual(
						label.clientWidth + 1
					);
				}
			});
		}
	} finally {
		card.style.width = originalWidth;
		card.style.maxWidth = originalMaxWidth;
	}
};

export const SupervisionNotice: Story = {
	name: 'Supervision notice — Carimat organism, no system chrome (T49)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'The side room notice `SUPERVISION_NOTICE`, rendered by `MessageItemComponent` as the **Carimat** sequence (`ErstantwortSequence` → `CarimatMessageFrame`) under the room name — never with the generic system-notification chrome (kebab, bot avatar, `messageItem__message--systemNotification`).'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps(
			buildSupervisionNoticeTimeline([supervisionFirstMessage()])[0]
		),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const notice = await expectCarimatNoticeStructure(canvasElement);
		await expectReadableCarimatHeader(notice);
		// The day pill moves onto the notice when the room already has history.
		expect(notice.querySelector('.messageDateDivider')).not.toBeNull();
	}
};

export const SupervisionNoticeLongHeader: Story = {
	...SupervisionNotice,
	name: 'Supervision notice — long translated header',
	args: {
		...mockMessageItemComponentProps(
			buildSupervisionTimeline([], {
				roomId: SUPERVISION_ROOM_ID,
				title: 'Supervision und gemeinsame fachliche Beratung innerhalb der Beratungsstelle',
				description: SUPERVISION_NOTICE_TEXT,
				askerMatrixUserId: MOCK_ASKER_MATRIX_ID
			})[0]
		),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const notice = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.messageItem--supervisionNotice'
			);
			expect(element).not.toBeNull();
			return element!;
		});
		await expectReadableCarimatHeader(notice);
	}
};

export const SupervisionNoticeAboveMessage: Story = {
	name: 'Supervision notice — above the first real message (T49)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'Notice plus the counsellor line beneath it. The day pill sits on the notice and the message below gives its own up, so the same day is never drawn twice — and the message keeps its ordinary chrome (kebab, bubble) while the notice keeps none of it.'
			}
		}
	},
	render: () =>
		renderSupervisionTimeline(
			buildSupervisionNoticeTimeline([supervisionFirstMessage()])
		),
	play: async ({ canvasElement }) => {
		await expectCarimatNoticeStructure(canvasElement);

		const rows = canvasElement.querySelectorAll(
			'.messageItem[data-message-id]'
		);
		expect(rows.length).toBe(2);
		expect(rows[0].classList).toContain('messageItem--supervisionNotice');

		// Exactly one day pill in the pair, and it belongs to the notice.
		expect(
			canvasElement.querySelectorAll('.messageDateDivider').length
		).toBe(1);
		expect(rows[0].querySelector('.messageDateDivider')).not.toBeNull();

		// The ordinary message below is untouched — it still has its kebab,
		// which is what makes the notice's missing one meaningful.
		await waitFor(() =>
			expect(
				rows[1].querySelector('.messageItem__kebabButton')
			).not.toBeNull()
		);
	}
};

export const SupervisionNoticeEmptyRoom: Story = {
	name: 'Supervision notice — empty side room, no day pill (T49)',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		docs: {
			description: {
				story: 'What a freshly assigned standing supervisor sees before anyone has written. N-2: `buildSupervisionTimeline` sets an explicit empty `PrettyDate` here — the earlier version cloned `list[0]`, left `messageDate` undefined on an empty room and crashed the timeline.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps(buildSupervisionNoticeTimeline()[0]),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const notice = await expectCarimatNoticeStructure(canvasElement);
		// No history, so no day pill — and no crash on the empty date.
		expect(notice.querySelector('.messageDateDivider')).toBeNull();
		expect(
			canvasElement.querySelectorAll('.messageItem[data-message-id]')
				.length
		).toBe(1);
	}
};

export const SupervisionNoticeMobile390: Story = {
	name: 'Supervision notice — phone 390 (T49)',
	globals: phone390Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData(),
		...mobileParameters,
		docs: {
			description: {
				story: 'The notice at 390px, where the side room is a full-width sheet. The card and its text stay inside the column — the notice is the first thing in that room, so a horizontal overflow here would be the first thing anyone sees.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps(
			buildSupervisionNoticeTimeline([supervisionFirstMessage()])[0]
		),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const notice = await expectCarimatNoticeStructure(canvasElement);
		const card = notice.querySelector<HTMLElement>('.carimatMessageFrame')!;
		const shell = notice.parentElement!;
		await waitFor(() => {
			expect(card.getBoundingClientRect().width).toBeGreaterThan(0);
			expect(card.getBoundingClientRect().right).toBeLessThanOrEqual(
				shell.getBoundingClientRect().right + 1
			);
		});
	}
};

// ---------------------------------------------------------------------------
// Identity: the name a counsellor is published under (#1486)
// ---------------------------------------------------------------------------

/** A counsellor whose legal name is on file and whose public name is not. */
const consultantWithRealName: ConsultantListEntry[] = [
	{
		value: 'consultant-storybook',
		username: 'karina.p@oriso.invalid',
		rawUsername: 'karina.p',
		consultantDisplayName: 'Karina P',
		firstName: 'Karina',
		lastName: 'P'
	}
];

/**
 * The leak this issue is about, at the surface an advice seeker reads.
 *
 * An anonymous Live Chat guest is granted `ANONYMOUS_DEFAULT`, not
 * `ASKER_DEFAULT`, so the asker-facing name resolution never ran for them and
 * the bubble fell through to the consultant list — printing the counsellor's
 * legal name ("Karina P") above the message, overriding the public display
 * name the session carries. ADR-002 §2: the published identity is the display
 * name. See OpenResilienceInitiative/ORISO-Frontend#1486.
 */
export const AnonymousGuestSeesDisplayName: Story = {
	name: 'Identity — anonymous guest sees the display name, never the real name',
	parameters: {
		activeSession: mockActiveSession1on1({
			consultant: {
				consultantId: 'consultant-storybook',
				id: 'consultant-storybook',
				username: 'karina.p@oriso.invalid',
				displayName: 'sanftes Alpaka Kim',
				firstName: 'Karina',
				lastName: 'P',
				absent: false
			} as never
		}),
		userData: mockUserData({
			userId: 'anon-guest-storybook',
			userName: 'anon_5',
			displayName: undefined,
			firstName: undefined,
			lastName: undefined,
			grantedAuthorities: [AUTHORITIES.ANONYMOUS_DEFAULT],
			userRoles: ['ANONYMOUS']
		}),
		consultantList: consultantWithRealName,
		docs: {
			description: {
				story: 'Display name and real name are both available to the client. The bubble must show "sanftes Alpaka Kim" — the counsellor\'s legal name must not appear anywhere in the thread.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			// The Matrix member event carries the legal name too — a third
			// identity layer that must not win either.
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			message:
				'Danke, dass du dich meldest. Lass uns die nächsten Schritte sortieren.'
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(async () => {
			await expect(
				canvas.getByText('sanftes Alpaka Kim')
			).toBeInTheDocument();
		});
		await expect(canvasElement.textContent).not.toContain('Karina');
	}
};

/**
 * A historical REASSIGN_CONSULTANT record seen by an anonymous guest: the
 * card must use the names stored in the record, never the consultant list's
 * legal-name label (#1536, #1486).
 */
export const AnonymousGuestSeesHistoricalReassignWithoutLegalName: Story = {
	name: 'Identity — anonymous guest, historical reassign record, no real name',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData({
			userId: 'anon-guest-storybook',
			userName: 'anon_5',
			displayName: undefined,
			firstName: undefined,
			lastName: undefined,
			grantedAuthorities: [AUTHORITIES.ANONYMOUS_DEFAULT],
			userRoles: ['ANONYMOUS']
		}),
		consultantList: [
			{
				...consultantWithRealName[0],
				label: 'Karina P (karina.p)'
			}
		]
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: 'system',
			displayName: 'system',
			username: 'system',
			message: JSON.stringify({
				status: 'CONFIRMED',
				fromConsultantId: 'consultant-storybook',
				fromConsultantName: 'sanftes Alpaka Kim',
				toConsultantId: 'consultant-storybook',
				toConsultantName: 'sanftes Alpaka Kim',
				toAskerName: 'anon_5'
			}),
			alias: {
				messageType: ALIAS_MESSAGE_TYPES.REASSIGN_CONSULTANT
			}
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(async () => {
			await expect(
				canvas.getAllByText(/sanftes Alpaka Kim/).length
			).toBeGreaterThan(0);
		});
		await expect(canvasElement.textContent).not.toContain('Karina');
		await expect(canvas.getByLabelText('Information')).toBeInTheDocument();
		const notice = canvasElement.querySelector<HTMLElement>(
			'.reassignRequestMessage'
		);
		const host =
			notice?.closest<HTMLElement>('.messageItem')?.parentElement;
		if (!notice || !host) throw new Error('Historical message is missing');
		const originalWidth = host.style.width;
		for (const width of [320, 390, 412, 820, 1440]) {
			host.style.width = `${width}px`;
			await new Promise((resolve) => requestAnimationFrame(resolve));
			const icon = notice.querySelector<SVGElement>('svg');
			const title = notice.querySelector<HTMLElement>('strong');
			if (!icon || !title)
				throw new Error('Historical info header is missing');
			await expect(
				title.getBoundingClientRect().left
			).toBeGreaterThanOrEqual(icon.getBoundingClientRect().right + 8);

			await expect(notice.scrollWidth).toBeLessThanOrEqual(
				notice.clientWidth + 1
			);
			await expect(
				notice.getBoundingClientRect().right
			).toBeLessThanOrEqual(host.getBoundingClientRect().right + 1);
		}
		host.style.width = originalWidth;
	}
};

/**
 * Same counsellor with no public display name: the bubble shows the neutral
 * label, like the chat header and the session list, and still not the legal
 * name (#1486). Since #2934 (product owner, 11 Dec) the advice seeker never
 * reads a login either; this one is e-mail-shaped.
 */
export const AnonymousGuestWithoutDisplayNameSeesTheAnchor: Story = {
	name: 'Identity — no display name shows the neutral label, not the login or the real name',
	parameters: {
		activeSession: mockActiveSession1on1({
			consultant: {
				consultantId: 'consultant-storybook',
				id: 'consultant-storybook',
				username: 'karina.p@oriso.invalid',
				displayName: '',
				firstName: 'Karina',
				lastName: 'P',
				absent: false
			} as never
		}),
		userData: mockUserData({
			userId: 'anon-guest-storybook',
			userName: 'anon_5',
			displayName: undefined,
			firstName: undefined,
			lastName: undefined,
			grantedAuthorities: [AUTHORITIES.ANONYMOUS_DEFAULT],
			userRoles: ['ANONYMOUS']
		}),
		consultantList: consultantWithRealName,
		docs: {
			description: {
				story: 'With the public display name cleared, the counsellor is shown with the neutral label. Neither the login nor the legal name appears in the thread.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: undefined,
			username: 'karina.p@oriso.invalid',
			message: 'Ich bin da. Erzähl mir, was gerade am dringendsten ist.'
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(canvasElement.querySelector('.messageItem')).not.toBeNull();
		});
		await expect(canvasElement.textContent).not.toContain('Karina P');
		await expect(canvasElement.textContent).not.toContain('karina.p');
		await expect(canvasElement.textContent).toMatch(
			/Beratungsperson|Counsellor/
		);
	}
};

/**
 * Follow-up to #2963 (review, 11 Dec): a plain login such as "beraterin1" is
 * not e-mail-shaped, so the shape filter let it through. A counsellor without
 * a display name has the login as Matrix name; the bubble shows the neutral
 * label instead.
 */
export const AskerSeesNeutralLabelForPlainLogin: Story = {
	...AnonymousGuestWithoutDisplayNameSeesTheAnchor,
	name: 'Identity — plain login without display name shows the neutral label',
	parameters: {
		...AnonymousGuestWithoutDisplayNameSeesTheAnchor.parameters,
		activeSession: mockActiveSession1on1({
			consultant: {
				consultantId: 'consultant-storybook',
				id: 'consultant-storybook',
				username: 'beraterin1',
				displayName: '',
				absent: false
			} as never
		}),
		userData: mockUserData({
			userId: MOCK_ASKER_MATRIX_ID,
			grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
		})
	},
	args: {
		...AnonymousGuestWithoutDisplayNameSeesTheAnchor.args,
		displayName: 'beraterin1',
		username: 'beraterin1'
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(canvasElement.querySelector('.messageItem')).not.toBeNull();
		});
		await expect(canvasElement.textContent).not.toContain('beraterin1');
		await expect(canvasElement.textContent).toMatch(
			/Beratungsperson|Counsellor/
		);
	}
};

export const AskerSeesNeutralLabelForPlainLoginMobile: Story = {
	...AskerSeesNeutralLabelForPlainLogin,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: {
		...AskerSeesNeutralLabelForPlainLogin.parameters,
		...mobileParameters
	}
};

/**
 * The counsellor-internal view of the same rule (#1486).
 *
 * The bubble used to reach into `ConsultantListContext` for a colleague's
 * `firstName`/`lastName`, while the chat header and the session list resolve
 * the same colleague as display name → User-ID. One person, two names, one
 * conversation. The bubble now passes no name parts at all, so all three
 * surfaces land on the same string.
 */
export const InternalGroupColleagueName: Story = {
	name: 'Identity — colleague in an internal group chat is named like the header',
	parameters: {
		activeSession: mockActiveSessionGroup(),
		userData: mockUserData(),
		consultantList: [
			{
				value: 'consultant-angela',
				username: 'angela.k@oriso.invalid',
				rawUsername: 'angela.k',
				// No public display name on file — the leak used to fill the
				// gap with the legal name instead of the User-ID.
				firstName: 'Angela',
				lastName: 'K'
			}
		],
		docs: {
			description: {
				story: 'A colleague with a legal name on file and no published display name. The bubble names them by their User-ID, exactly as the chat header and the session list do.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			displayName: undefined,
			username: 'angela.k@oriso.invalid',
			message:
				'Ich übernehme die Fallübergabe und melde mich nach der Supervision.'
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(canvasElement.querySelector('.messageItem')).not.toBeNull();
		});
		await expect(canvasElement.textContent).not.toContain('Angela K');
		await expect(canvasElement.textContent).toContain('angela.k');
	}
};

export const InformationalGrantedForAsker: Story = {
	name: 'Persisted handover — passive informational grant',
	decorators: [
		(Story) => (
			<StandingAccessPreferenceStoryFixture
				sessionId={mockActiveSession1on1().item.id}
			>
				<Story />
			</StandingAccessPreferenceStoryFixture>
		)
	],
	globals: { ...desktop1440Globals, locale: 'de' },
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData({
			userId: MOCK_ASKER_MATRIX_ID,
			grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
		})
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: 'system',
			displayName: 'system',
			username: 'system',
			message:
				'[SYSTEM_NOTIFICATION]' +
				JSON.stringify({
					type: 'CASE_HANDOVER_GRANTED',
					description:
						'Ihre neue Fachkraft hat die Beratung übernommen.',
					handover: {
						requestId: 42,
						clientConsent: 'NONE',
						accessType: 'TAKEOVER'
					}
				})
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				'Ihre neue Fachkraft hat die Beratung übernommen.'
			)
		).toBeInTheDocument();
		await expect(within(document.body).queryByRole('dialog')).toBeNull();
		const bubble = canvasElement.querySelector<HTMLElement>(
			'.messageItem__message--systemNotification'
		)!;
		const header = canvasElement.querySelector<HTMLElement>(
			'.carimatMessageFrame__header'
		)!;
		const more = canvas.getByRole('button', {
			name: /Mehr erfahren|Learn more/
		});
		await waitFor(() => {
			expect(
				bubble.getBoundingClientRect().top -
					header.getBoundingClientRect().bottom
			).toBeLessThanOrEqual(5);
			expect(more.getBoundingClientRect().width).toBeLessThan(200);
		});
		await expect(more).toHaveClass('button__link');
		await expect(more).toHaveAttribute('aria-haspopup', 'dialog');
		more.focus();
		await waitFor(() => {
			const style = getComputedStyle(more);
			expect(parseFloat(style.outlineWidth)).toBeGreaterThan(0);
			expect(parseFloat(style.borderRadius)).toBeGreaterThan(0);
			expect(more.getBoundingClientRect().height).toBeGreaterThanOrEqual(
				44
			);
			const copy = bubble.querySelector<HTMLElement>(
				'.messageItem__systemNotificationDescription'
			)!;
			expect(bubble.getBoundingClientRect().height).toBeLessThanOrEqual(
				copy.getBoundingClientRect().height +
					more.getBoundingClientRect().height +
					bubble
						.querySelector<HTMLElement>(
							'.carimatMessageFrame__topic'
						)!
						.getBoundingClientRect().height +
					bubble
						.querySelector<HTMLElement>('.messageItem__timeRail')!
						.getBoundingClientRect().height +
					44
			);
		});
		await userEvent.click(
			canvas.getByRole('button', { name: /Mehr erfahren|Learn more/ })
		);
		const dialog = within(await within(document.body).findByRole('dialog'));
		await expect(await dialog.findByRole('switch')).not.toBeChecked();
	}
};
export const InformationalGrantedForAskerMobile: Story = {
	...InformationalGrantedForAsker,
	name: 'Persisted informational grant — phone 390',
	globals: phone390Globals,
	parameters: {
		...InformationalGrantedForAsker.parameters,
		...mobileParameters
	}
};

export const InformationalGrantedForAskerTablet: Story = {
	...InformationalGrantedForAsker,
	name: 'Persisted informational grant — tablet 834',
	globals: { ...tablet834Globals, locale: 'de' }
};
export const InformationalGrantedForAskerRussianMobile: Story = {
	...InformationalGrantedForAskerMobile,
	name: 'Persisted informational grant — Russian phone',
	globals: { ...phone390Globals, locale: 'ru' },
	play: async ({ canvasElement }) => {
		const more = canvasElement.querySelector<HTMLButtonElement>(
			'.caseHandoverInformational__more button'
		);
		await waitFor(() => expect(more).toBeTruthy());
		await userEvent.click(more!);
		const dialog = await within(document.body).findByRole('dialog');
		await expect(
			await within(dialog).findByRole('switch')
		).not.toBeChecked();
		await expect(dialog.scrollWidth).toBeLessThanOrEqual(
			dialog.clientWidth + 1
		);
	}
};
export const InformationalGrantedNotificationContinuation: Story = {
	...InformationalGrantedForAsker,
	name: 'Persisted informational grant — manual notification continuation',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvasElement.querySelector('.notificationChoiceHost')
		).toBeNull();
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Mehr erfahren|Learn more/
			})
		);
		const dialog = within(await within(document.body).findByRole('dialog'));
		await userEvent.click(
			dialog.getByRole('button', {
				name: /Benachrichtigungen einrichten|Set up notifications/
			})
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.notificationChoiceHost')
			).toBeTruthy()
		);
		await expect(
			canvasElement
				.querySelector('.notificationChoiceHost')
				?.closest('.messageItem__message')
		).toBeNull();
		const grant = canvasElement.querySelector<HTMLElement>(
			'.messageItem__message--systemNotification'
		)!;
		const setup = canvasElement
			.querySelector<HTMLElement>('.notificationChoiceHost')!
			.closest<HTMLElement>('.erstantwort__bubble')!;
		await waitFor(() => {
			const grantBounds = grant.getBoundingClientRect();
			const setupBounds = setup.getBoundingClientRect();
			expect(
				Math.abs(grantBounds.width - setupBounds.width)
			).toBeLessThanOrEqual(1);
			expect(
				Math.abs(grantBounds.left - setupBounds.left)
			).toBeLessThanOrEqual(1);
			expect(grant.scrollWidth).toBeLessThanOrEqual(
				grant.clientWidth + 1
			);
		});
	}
};

export const InformationalGrantedNotificationContinuationMobile: Story = {
	...InformationalGrantedNotificationContinuation,
	name: 'Persisted notification continuation — phone 390',
	globals: { ...phone390Globals, locale: 'de' }
};
export const InformationalGrantedNotificationContinuationTablet: Story = {
	...InformationalGrantedNotificationContinuation,
	name: 'Persisted notification continuation — tablet 834',
	globals: { ...tablet834Globals, locale: 'de' }
};

export const GrantedPreferenceSaveAndReadBack: Story = {
	...InformationalGrantedForAsker,
	name: 'Persisted grant — scoped preference save and readback',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const more = await canvas.findByRole('button', {
			name: /Mehr erfahren|Learn more/
		});
		await expect(
			more.closest('.messageItem__message--systemNotification')
		).toBeTruthy();
		await expect(
			canvasElement.querySelectorAll(
				'.messageItem__message--systemNotification'
			)
		).toHaveLength(1);
		await userEvent.click(more);
		const page = within(document.body);
		const control = await page.findByRole('switch');
		await expect(control).not.toBeChecked();
		await userEvent.click(control);
		// Switching to "ask me every time" asks first (product owner,
		// 2 Dec 2026): confirm, then the choice is saved and read back.
		await userEvent.click(
			await page.findByRole('button', {
				name: /Ja, jedes Mal fragen|Yes, ask every time/
			})
		);
		await waitFor(() =>
			expect(page.queryByRole('dialog')).not.toBeInTheDocument()
		);
		await userEvent.click(more);
		await expect(await page.findByRole('switch')).toBeChecked();
	}
};
export const GrantedPreferenceSaveAndReadBackMobile: Story = {
	...GrantedPreferenceSaveAndReadBack,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: {
		...GrantedPreferenceSaveAndReadBack.parameters,
		...mobileParameters
	}
};
export const GrantedPreferenceSaveAndReadBackTablet: Story = {
	...GrantedPreferenceSaveAndReadBack,
	globals: { ...tablet834Globals, locale: 'de' }
};

export const InitialAcceptanceWithScopedPreference: Story = {
	...GrantedPreferenceSaveAndReadBack,
	name: 'Initial acceptance — persisted scoped settings notice',
	args: {
		...GrantedPreferenceSaveAndReadBack.args,
		message:
			'[SYSTEM_NOTIFICATION]' +
			JSON.stringify({
				type: 'INQUIRY_ACCEPTED',
				title: 'Anfrage angenommen',
				description:
					'Die Anfrage wurde angenommen. Sie können das Gespräch beginnen.',
				username: 'freundliches Alpaka Mika',
				acceptance: {
					sessionId: mockActiveSession1on1().item.id,
					acceptedAt: '2026-10-09T10:20:00Z'
				}
			})
	}
};
export const InitialAcceptanceWithScopedPreferenceMobile: Story = {
	...InitialAcceptanceWithScopedPreference,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: {
		...InitialAcceptanceWithScopedPreference.parameters,
		...mobileParameters
	}
};
export const InitialAcceptanceWithScopedPreferenceTablet: Story = {
	...InitialAcceptanceWithScopedPreference,
	globals: { ...tablet834Globals, locale: 'de' }
};

// Static entry states: capture these before any save or notification continuation.
export const InitialAcceptanceDefault: Story = {
	...InitialAcceptanceWithScopedPreference,
	name: 'Initial acceptance — default chat notice',
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const avatar = canvasElement.querySelector<HTMLElement>(
				'.carimatMessageFrame__avatar'
			)!;
			const bubble = canvasElement.querySelector<HTMLElement>(
				'.carimatMessageFrame__bubble'
			)!;
			const avatarRect = avatar.getBoundingClientRect();
			const bubbleRect = bubble.getBoundingClientRect();
			expect(bubbleRect.left - avatarRect.left).toBeCloseTo(40, 0);
			expect(bubbleRect.top - avatarRect.top).toBeLessThanOrEqual(44);
			expect(getComputedStyle(avatar).borderTopWidth).toBe('6px');
			expect(getComputedStyle(avatar, '::after').content).toBe('none');
		});
	}
};
export const InitialAcceptanceDefaultMobile: Story = {
	...InitialAcceptanceDefault,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: { ...InitialAcceptanceDefault.parameters, ...mobileParameters }
};
export const InitialAcceptanceDefaultTablet: Story = {
	...InitialAcceptanceDefault,
	globals: { ...tablet834Globals, locale: 'de' }
};
export const GrantedPreferenceDefault: Story = {
	...GrantedPreferenceSaveAndReadBack,
	name: 'Persisted handover — default chat notice',
	play: undefined
};
export const GrantedPreferenceDefaultMobile: Story = {
	...GrantedPreferenceDefault,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: { ...GrantedPreferenceDefault.parameters, ...mobileParameters }
};
export const GrantedPreferenceDefaultTablet: Story = {
	...GrantedPreferenceDefault,
	globals: { ...tablet834Globals, locale: 'de' }
};

/*
 * #2934, product owner 11 Dec: the case went back to a counsellor who had it
 * before. The advice seeker reads "Ihre Beratungsperson {Name} ist wieder für
 * Sie da." — never the absence text of the offer's reason (shown here as the
 * stored description, which must not appear) and never "Neue Berater:in".
 */
export const CaseHandBackForAsker: Story = {
	...GrantedPreferenceDefault,
	name: 'Persisted handover — hand-back to the previous counsellor',
	args: {
		...GrantedPreferenceDefault.args,
		message:
			'[SYSTEM_NOTIFICATION]' +
			JSON.stringify({
				type: 'CASE_HANDOVER_GRANTED',
				handBack: true,
				// The case owner's configured display name (mockActiveSession1on1).
				username: 'Karina P',
				description:
					'Ihre bisherige Beratungsperson ist vorübergehend abwesend.',
				handover: {
					requestId: 43,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				}
			})
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				'Ihre Beratungsperson Karina P ist wieder für Sie da.'
			)
		).toBeInTheDocument();
		await expect(
			canvas.getAllByText('Ihre Beratungsperson ist wieder für Sie da')
				.length
		).toBeGreaterThan(0);
		await expect(canvasElement.textContent).not.toContain('abwesend');
		await expect(canvasElement.textContent).not.toContain('Neue Berater');
	}
};
export const CaseHandBackForAskerMobile: Story = {
	...CaseHandBackForAsker,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: { ...CaseHandBackForAsker.parameters, ...mobileParameters }
};
/* Without a public display name: neutral, never the login (#2934). */
export const CaseHandBackForAskerWithoutName: Story = {
	...CaseHandBackForAsker,
	name: 'Persisted handover — hand-back, counsellor without public name',
	args: {
		...CaseHandBackForAsker.args,
		message:
			'[SYSTEM_NOTIFICATION]' +
			JSON.stringify({
				type: 'CASE_HANDOVER_GRANTED',
				handBack: true,
				// Stored text of the offer's reason: must not be shown.
				description:
					'Ihre bisherige Beratungsperson ist vorübergehend abwesend.',
				handover: {
					requestId: 44,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				}
			})
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				'Ihre bisherige Beratungsperson ist wieder für Sie da.'
			)
		).toBeInTheDocument();
		await expect(canvasElement.textContent).not.toContain('abwesend');
		await expect(canvasElement.textContent).not.toContain('Neue Berater');
	}
};

/*
 * Follow-up to #2963 (review, 11 Dec): any room member can post a hand-back
 * card, and its name may be a plain login. The advice seeker reads the name
 * only when it is the case owner's configured display name.
 */
export const CaseHandBackForAskerLoginName: Story = {
	...CaseHandBackForAsker,
	name: 'Persisted handover — hand-back card with a login, neutral wording',
	args: {
		...CaseHandBackForAsker.args,
		message:
			'[SYSTEM_NOTIFICATION]' +
			JSON.stringify({
				type: 'CASE_HANDOVER_GRANTED',
				handBack: true,
				username: 'beraterin1',
				handover: {
					requestId: 45,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				}
			})
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				'Ihre bisherige Beratungsperson ist wieder für Sie da.'
			)
		).toBeInTheDocument();
		await expect(canvasElement.textContent).not.toContain('beraterin1');
	}
};
export const CaseHandBackForAskerLoginNameMobile: Story = {
	...CaseHandBackForAskerLoginName,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: {
		...CaseHandBackForAskerLoginName.parameters,
		...mobileParameters
	}
};

export const CoAccessPreferenceDefault: Story = {
	...GrantedPreferenceDefault,
	name: 'Persisted co-access — support notice, no takeover claim',
	args: {
		...GrantedPreferenceDefault.args,
		message:
			'[SYSTEM_NOTIFICATION]' +
			JSON.stringify({
				type: 'CASE_HANDOVER_GRANTED',
				description:
					'Eine weitere Fachkraft hat Zugriff auf diese Beratung erhalten.',
				handover: {
					requestId: 42,
					clientConsent: 'NONE',
					accessType: 'CO_ACCESS'
				}
			})
	}
};
export const CoAccessPreferenceDefaultMobile: Story = {
	...CoAccessPreferenceDefault,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: { ...CoAccessPreferenceDefault.parameters, ...mobileParameters }
};
export const CoAccessPreferenceDefaultTablet: Story = {
	...CoAccessPreferenceDefault,
	globals: { ...tablet834Globals, locale: 'de' }
};

// Locale-only variants retain the same production rendering and scoped HTTP fixture.
const localizedAcceptance = (copy: { title: string; text: string }) => ({
	...InitialAcceptanceDefault.args,
	message:
		'[SYSTEM_NOTIFICATION]' +
		JSON.stringify({
			...JSON.parse(
				(InitialAcceptanceDefault.args!.message as string).replace(
					'[SYSTEM_NOTIFICATION]',
					''
				)
			),
			title: copy.title,
			description: copy.text
		})
});
export const InitialAcceptanceDefaultEnglish: Story = {
	...InitialAcceptanceDefaultMobile,
	globals: { ...phone390Globals, locale: 'en' },
	args: localizedAcceptance(
		englishCatalogue.notifications.events.inquiryAccepted
	)
};
export const InitialAcceptanceDefaultLongestTranslation: Story = {
	...InitialAcceptanceDefaultMobile,
	globals: { ...phone390Globals, locale: 'fr' },
	args: localizedAcceptance(
		frenchCatalogue.notifications.events.inquiryAccepted
	)
};
export const GrantedPreferenceDefaultEnglish: Story = {
	...GrantedPreferenceDefaultMobile,
	globals: { ...phone390Globals, locale: 'en' }
};
export const GrantedPreferenceDefaultLongestTranslation: Story = {
	...GrantedPreferenceDefaultMobile,
	globals: { ...phone390Globals, locale: 'fr' }
};
export const CoAccessPreferenceDefaultEnglish: Story = {
	...CoAccessPreferenceDefaultMobile,
	globals: { ...phone390Globals, locale: 'en' }
};
export const CoAccessPreferenceDefaultLongestTranslation: Story = {
	...CoAccessPreferenceDefaultMobile,
	globals: { ...phone390Globals, locale: 'fr' }
};

export const GrantedPreferenceDefaultRussianLabelStress: Story = {
	...GrantedPreferenceDefaultMobile,
	globals: { ...phone390Globals, locale: 'ru' }
};

const SUPERVISION_NOTE =
	'Du hast das gut eingeordnet. Frag beim nächsten Mal direkt nach dem Mietvertrag, dann sparst du dir den Umweg.';

/** Feedback aus der Supervision: ruhige Outline, Supervisions-Icon, Kennzeichnung neben der Zeit. */
export const SupervisorFeedback: Story = {
	name: 'Feedback aus der Supervision',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			message: `${SUPERVISOR_FEEDBACK_PREFIX} ${SUPERVISION_NOTE}`
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const tag = canvasElement.querySelector(
			'.messageItem__feedbackTag'
		) as HTMLElement;
		expect(tag?.textContent).toMatch(/Feedback/);
		// On the time row, not above the text.
		expect(tag.parentElement?.className).toContain('messageItem__timeRail');
		expect(
			canvasElement.querySelector('.messageItem__supervisionAvatar svg')
		).toBeTruthy();
		const avatar = canvasElement.querySelector<HTMLElement>(
			'.messageItem__avatar--supervisor'
		)!;
		expect(avatar).not.toBeNull();
		expect(getComputedStyle(avatar).borderTopWidth).toBe('6px');
		expect(getComputedStyle(avatar, '::after').content).toBe('none');
	}
};

const VoiceNoteMessage = ({
	seconds,
	isMyMessage
}: {
	seconds: number;
	isMyMessage: boolean;
}) => {
	const src = useSilentAudio(seconds);
	const name = 'sprachnachricht.webm';
	return (
		<MessageItemComponent
			{...(mockMessageItemComponentProps({
				isMyMessage,
				userId: MOCK_ASKER_MATRIX_ID,
				askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
				message: ''
			}) as React.ComponentProps<typeof MessageItemComponent>)}
			{...baseHandlers}
			attachments={[
				{
					title: name,
					downloadUrl: src,
					mediaType: 'audio/webm',
					size: 48
				} as never
			]}
			file={{ _id: 'voice', name, type: 'audio/webm' } as never}
		/>
	);
};

/** So sieht eine Sprachnachricht versendet im Chat aus, kurz und lang, ein- und ausgehend. */
export const SentVoiceNotes: Story = {
	name: 'Sprachnachricht, versendet',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	render: () => (
		<>
			<VoiceNoteMessage seconds={6} isMyMessage />
			<VoiceNoteMessage seconds={14} isMyMessage={false} />
			<VoiceNoteMessage seconds={95} isMyMessage />
		</>
	)
};

const captionedFile = (isMyMessage: boolean, message: string) => {
	const props = mockMessageItemComponentProps({
		isMyMessage,
		userId: MOCK_ASKER_MATRIX_ID,
		askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
		message
	}) as React.ComponentProps<typeof MessageItemComponent>;
	return (
		<MessageItemComponent
			{...props}
			{...baseHandlers}
			attachments={[
				{
					title: 'befund.pdf',
					downloadUrl: 'https://media.storybook.test/befund.pdf',
					type: 'file',
					mediaType: 'application/pdf',
					size: 1_250_000,
					hasCaption: message !== 'befund.pdf'
				}
			]}
			file={{ name: 'befund.pdf', type: 'application/pdf' }}
		/>
	);
};

/** Was die Empfängerin sieht: eine Nachricht, erst die Datei, darunter der Text. */
export const FileWithCaption: Story = {
	name: 'Datei mit Beschriftung, und ohne',
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	render: () => (
		<>
			{captionedFile(false, 'Bitte Seite 2 lesen')}
			{captionedFile(true, 'Das ist der **Befund** vom Montag')}
			{captionedFile(false, 'befund.pdf')}
		</>
	),
	play: async ({ canvasElement }) => {
		const captions = canvasElement.querySelectorAll(
			'.messageItem__attachmentCaption'
		);
		expect(captions).toHaveLength(2);
		expect(captions[0].textContent).toBe('Bitte Seite 2 lesen');
		// The same formatting a text message gets.
		expect(captions[1].querySelector('strong')?.textContent).toBe('Befund');
		// Without a caption the name is not repeated as text under the file.
		expect(canvasElement.textContent).not.toContain('befund.pdfbefund.pdf');
	}
};

/**
 * #2135 battle test: everything the composer can format, sent through the real
 * send path (`composerHtmlToTransportMarkup`) and shown as it arrives. The
 * composer and the bubble share `_richTextContent.scss`, so this is also what
 * the sender saw while writing. The table row lines are what a pasted table
 * becomes (`flattenPastedTables`).
 */
const FORMATTED_COMPOSER_HTML = [
	'<p style="text-align: left;">Alles, was das Eingabefeld formatiert:</p>',
	'<h1>Überschrift eins</h1>',
	'<h2>Überschrift zwei</h2>',
	'<h3>Überschrift drei</h3>',
	'<p>Text mit <strong>fett</strong>, <em>kursiv</em>, <u>unterstrichen</u>, <s>durchgestrichen</s> und <code>code</code>.</p>',
	'<p></p>',
	'<ol><li><p>Erster Punkt</p></li><li><p>Zweiter Punkt</p><ol><li><p>Unterpunkt</p></li></ol></li><li><p>Dritter Punkt</p></li></ol>',
	'<ul><li><p>Aufzählung A</p></li><li><p>Aufzählung B</p></li></ul>',
	'<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Erledigte Aufgabe</p></div></li><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Offene Aufgabe</p></div></li></ul>',
	'<p>Link: <a target="_blank" rel="noopener noreferrer nofollow" href="https://oriso.org">https://oriso.org</a></p>',
	'<hr>',
	'<p>Nach der Linie.</p>',
	'<blockquote><p>Ein Zitat aus einer Mail</p></blockquote>',
	'<p>Spalte A | Spalte B</p><p>1 | 2</p>',
	'<p></p>'
].join('');

const verifyFormattedMessage = async ({
	canvasElement
}: {
	canvasElement: HTMLElement;
}) => {
	const canvas = within(canvasElement);
	const showMore = canvas.queryByRole('button', {
		name: /^(Mehr anzeigen|Show more)$/
	});
	if (showMore) {
		await userEvent.click(showMore);
	}
	const bubble = canvasElement.querySelector('.messageItem__message');
	await waitFor(() => expect(bubble?.querySelector('hr')).not.toBeNull());
	for (const tag of ['h1', 'h2', 'h3', 'ol ol', 'blockquote', 'code']) {
		expect(bubble?.querySelector(tag)).not.toBeNull();
	}
	// The blank line between text keeps one line; the trailing one is dropped.
	const emptyParagraphs = Array.from(
		bubble?.querySelectorAll('p:empty') ?? []
	);
	expect(emptyParagraphs).toHaveLength(1);
	expect(emptyParagraphs[0].getBoundingClientRect().height).toBeGreaterThan(
		0
	);
	// A heading reads as a heading, not as a page title.
	const h1Size = parseFloat(
		getComputedStyle(bubble?.querySelector('h1') as Element).fontSize
	);
	expect(h1Size).toBeLessThanOrEqual(21);
};

export const FormattedIncoming: Story = {
	name: 'Formatted message — incoming',
	globals: desktop1440Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_ASKER_MATRIX_ID,
			askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
			message: composerHtmlToTransportMarkup(FORMATTED_COMPOSER_HTML)
		}),
		...baseHandlers
	},
	play: verifyFormattedMessage
};

export const FormattedOutgoing: Story = {
	name: 'Formatted message — outgoing',
	globals: desktop1440Globals,
	parameters: {
		activeSession: mockActiveSession1on1(),
		userData: mockUserData()
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: true,
			userId: MOCK_CONSULTANT_MATRIX_ID,
			displayName: 'Karina P',
			username: 'karina.p@oriso.invalid',
			message: composerHtmlToTransportMarkup(FORMATTED_COMPOSER_HTML)
		}),
		...baseHandlers
	},
	play: verifyFormattedMessage
};

const singleCounsellorMessage =
	'Können wir die Skizze nach dem Gespräch kurz gemeinsam ansehen?';

const circleMockSession = mockActiveSessionGroup();
const circleStorySession = {
	...circleMockSession,
	item: {
		...circleMockSession.item,
		conversationType: Modality.SELF_HELP,
		topic: 'Gesprächskreis',
		moderators: [MOCK_GROUP_MODERATOR_MATRIX_ID]
	}
};

const circleMembers: UserService.Schemas.ChatMemberResponseDTO[] = [
	{
		_id: MOCK_CONSULTANT_MATRIX_ID,
		username: 'karina.p',
		displayName: 'Karina P',
		role: 'CONSULTANT'
	},
	{
		_id: MOCK_GROUP_MODERATOR_MATRIX_ID,
		username: 'angela.k',
		displayName: 'Angela K',
		role: 'CONSULTANT'
	}
];

export const CircleMessageToOneCounsellor: Story = {
	name: 'Gesprächskreis — Empfangen · Dunkel',
	globals: { scheme: 'dark', locale: 'de' },
	parameters: {
		activeSession: circleStorySession,
		avatarMembers: circleMembers,
		userData: mockUserData({ userName: 'karina.p' }),
		docs: {
			description: {
				story: 'Empfängeransicht für eine eigens adressierte Beispielnachricht. Der Absender ist Angela K, der einzige Adressat Karina P. Diese Story prüft die Anzeige im Client.'
			}
		}
	},
	args: {
		...mockMessageItemComponentProps({
			isMyMessage: false,
			userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
			displayName: 'Angela K',
			username: 'angela.k@oriso.invalid',
			message: `${buildVisibleToPrefix([MOCK_CONSULTANT_MATRIX_ID])} ${singleCounsellorMessage}`
		}),
		...baseHandlers
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitForMessageEnterAnimation(canvasElement);
		await expect(canvas.getByText(singleCounsellorMessage)).toBeVisible();
		const chip = canvas.getByRole('button', {
			name: 'Sichtbarkeit anzeigen'
		});
		const kebab = canvas.getByRole('button', { name: 'Weitere Optionen' });
		await expect(chip).toHaveTextContent('+1');
		await expect(
			canvas.getByText('karina.p', { exact: true })
		).toBeVisible();
		await expect(chip).toHaveAttribute('aria-expanded', 'false');
		const { top, left, width, height } = chip.getBoundingClientRect();
		const menuButton = kebab.getBoundingClientRect();
		await expect(top - menuButton.bottom).toBeCloseTo(2, 0);
		await expect(left + width / 2).toBeCloseTo(
			menuButton.left + menuButton.width / 2,
			0
		);
		await expect(height).toBeCloseTo(74, 0);
		await expect(width).toBeGreaterThanOrEqual(50);
		await expect(width).toBeLessThan(height);
		const bubble = canvasElement.querySelector('.messageItem__message')!;
		const frame = canvasElement.querySelector('.messageItem__avatar')!;
		const recipient = canvasElement.querySelector(
			'.messageItem__visibleOnly'
		)!;
		const bite = left + width - bubble.getBoundingClientRect().left;
		await expect(bite).toBeGreaterThan(0);
		await expect(bite).toBeLessThanOrEqual(11);
		const recipientRow = recipient.getBoundingClientRect();
		await expect(top).toBeLessThan(recipientRow.bottom);
		await expect(top + height).toBeGreaterThan(recipientRow.top);
		await expect(getComputedStyle(chip).borderTopWidth).toBe(
			getComputedStyle(frame).borderTopWidth
		);
		// The cutout is painted by the outer background beneath the transparent border.
		await expect(getComputedStyle(chip).backgroundClip).toBe(
			'padding-box, border-box'
		);
		await expect(getComputedStyle(chip).backgroundColor).toBe(
			getComputedStyle(frame).backgroundColor
		);

		kebab.focus();
		await userEvent.tab();
		await expect(chip).toHaveFocus();
		await expect(getComputedStyle(chip).outlineColor).toBe(
			resolveColour('var(--m3-primary)', chip)
		);
		await userEvent.keyboard('{Enter}');
		const body = within(canvasElement.ownerDocument.body);
		const panel = await body.findByRole('dialog', {
			name: /Nachricht sichtbar für/
		});
		await expect(chip).toHaveAttribute('aria-expanded', 'true');
		// The dialog mounts before positioning and its reveal animation finish.
		await waitFor(() =>
			expect(
				within(panel).getByText('karina.p', { exact: true })
			).toBeVisible()
		);
		await expect(
			within(panel).queryByText('angela.k', { exact: true })
		).toBeNull();
		await waitFor(() =>
			expect(
				within(panel).getByRole('button', { name: 'Beratende' })
			).toHaveFocus()
		);
		await expect(getComputedStyle(chip).backgroundColor).toBe(
			getComputedStyle(frame).backgroundColor
		);
		await expect(chip.getBoundingClientRect().height).toBe(height);
		await userEvent.keyboard('{Escape}');
		await expect(panel).not.toBeInTheDocument();
		await expect(chip).toHaveFocus();
		await expect(chip).toHaveAttribute('aria-expanded', 'false');
		chip.blur();
	}
};

export const CircleMessageToOneCounsellorLight: Story = {
	...CircleMessageToOneCounsellor,
	name: 'Gesprächskreis — Empfangen · Hell',
	globals: { ...CircleMessageToOneCounsellor.globals, scheme: 'light' }
};

const circleReply = 'Ja, gerne. Ich bleibe nach dem Gespräch noch kurz da.';

const circleReplyArgs = {
	...mockMessageItemComponentProps({
		_id: 'circle-story-reply',
		messageDate: { str: '', date: null },
		messageTime: String(new Date('2026-07-10T09:19:00').getTime()),
		isMyMessage: true,
		userId: MOCK_CONSULTANT_MATRIX_ID,
		displayName: 'Karina P',
		username: 'karina.p',
		message: `${buildVisibleToPrefix([MOCK_GROUP_MODERATOR_MATRIX_ID])} ${circleReply}`
	}),
	...baseHandlers,
	onEditDirect: fn()
};

export const CircleMessagesReceivedAndSent: Story = {
	...CircleMessageToOneCounsellor,
	name: 'Gesprächskreis — Empfangen und gesendet · Breite & Farben frei',
	globals: { locale: 'de' },
	parameters: {
		...CircleMessageToOneCounsellor.parameters,
		docs: {
			description: {
				story: 'Karinas Ansicht im Gesprächskreis. Links sieht sie die an sie adressierte Nachricht. Rechts sieht sie ihre an Angela adressierte Antwort. Die Story zeigt die Nachrichtenansicht mit Beispieldaten. Breite, Farbschema und Kontrast sind in der Toolbar frei einstellbar.'
			}
		}
	},
	render: (args) => (
		<>
			<MessageItemComponent {...args} />
			<MessageItemComponent {...circleReplyArgs} />
		</>
	),
	play: async ({ canvasElement }) => {
		const incoming = canvasElement.querySelector<HTMLElement>(
			'.messageItem:has(.messageItem__visibilityChip--incoming)'
		)!;
		const outgoing = canvasElement.querySelector<HTMLElement>(
			'.messageItem:has(.messageItem__visibilityChip--outgoing)'
		)!;
		for (const [row, message, recipient] of [
			[incoming, singleCounsellorMessage, 'karina.p'],
			[outgoing, circleReply, 'angela.k']
		] as const) {
			const canvas = within(row);
			await waitFor(() =>
				expect(canvas.getByText(message)).toBeVisible()
			);
			await expect(canvas.getByText('nur sichtbar für:')).toBeVisible();
			await expect(
				canvas.getByText(recipient, { exact: true })
			).toBeVisible();
			const chip = canvas.getByRole('button', {
				name: 'Sichtbarkeit anzeigen'
			});
			await expect(chip).toHaveTextContent('+1');
			const bubble = row
				.querySelector('.messageItem__message')!
				.getBoundingClientRect();
			const badge = chip.getBoundingClientRect();
			await expect(
				row === incoming
					? badge.left < bubble.left
					: badge.right > bubble.right
			).toBe(true);
			await userEvent.click(chip);
			const panel = await within(
				canvasElement.ownerDocument.body
			).findByRole('dialog', {
				name: /Nachricht sichtbar für/
			});
			await waitFor(() => {
				expect(
					panel.getBoundingClientRect().left
				).toBeGreaterThanOrEqual(0);
				expect(
					within(panel).getByText(recipient, { exact: true })
				).toBeVisible();
			});
			await expect(
				within(panel).queryByText(
					row === incoming ? 'angela.k' : 'karina.p',
					{ exact: true }
				)
			).toBeNull();
			await userEvent.keyboard('{Escape}');
			await expect(panel).not.toBeInTheDocument();
			chip.blur();
		}
	}
};

export const CircleMessageVisibilityOpen: Story = {
	...CircleMessageToOneCounsellor,
	name: 'Gesprächskreis — Sichtbarkeit geöffnet · Dunkel',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const chip = await canvas.findByRole('button', {
			name: 'Sichtbarkeit anzeigen'
		});
		await userEvent.click(chip);
		const body = within(canvasElement.ownerDocument.body);
		const panel = await body.findByRole('dialog', {
			name: /Nachricht sichtbar für/
		});
		await expect(chip).toHaveAttribute('aria-expanded', 'true');
		await expect(getComputedStyle(chip).backgroundImage).toContain(
			resolveColour('var(--m3-primary-container)', chip)
		);
		await expect(getComputedStyle(chip).color).toBe(
			resolveColour('var(--m3-on-primary-container)', chip)
		);
		await waitFor(() => {
			const { left, right } = panel.getBoundingClientRect();
			expect(left).toBeGreaterThanOrEqual(0);
			expect(right).toBeLessThanOrEqual(
				canvasElement.ownerDocument.documentElement.clientWidth
			);
		});
	}
};

export const CircleMessageVisibilityOpenLight: Story = {
	...CircleMessageVisibilityOpen,
	name: 'Gesprächskreis — Sichtbarkeit geöffnet · Hell',
	globals: { ...CircleMessageToOneCounsellorLight.globals }
};

export const CircleMessageForOtherCounsellor: Story = {
	...CircleMessageToOneCounsellor,
	name: 'Gesprächskreis — Ansicht ohne Adressierung',
	parameters: {
		activeSession: circleStorySession,
		userData: mockUserData({
			userId: 'other-counsellor-storybook',
			userName: 'sam.test@oriso.invalid',
			displayName: 'Karina P'
		})
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText(singleCounsellorMessage)).toBeNull();
	}
};
