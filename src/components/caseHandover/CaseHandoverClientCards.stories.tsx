import { CaseHandoverConversation } from './CaseHandoverConversation';
import { StandingAccessPreferenceStoryFixture } from './standingAccessPreferenceStoryFixture';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { mockUserData } from '../message/MessageItemComponent.mocks';
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { useTranslation } from 'react-i18next';
import {
	CaseHandoverAcceptedCard,
	CaseHandoverConsentCard as BareConsentCard,
	CaseHandoverSystemMessageCard
} from './CaseHandoverClientCards';
import { MessageSendFailed } from '../message/MessageSendFailed';
import {
	MessageStoryShell,
	phone390Globals,
	tablet834Globals
} from '../message/messageStoryShell';
import {
	CASE_HANDOVER_CLIENT_FIGMA_URL,
	ORISO_M3_FIGMA_URL
} from '../storybookDesignLinks';
import '../message/message.styles.scss';
import './caseHandoverClientCards.styles.scss';

/**
 * The acceptance card is a full-bleed surface, so it keeps the dark stage that
 * makes its white card readable. Everything else is a chat message and belongs
 * on the chat surface, at the width the stream actually gives it.
 */
const stage: React.CSSProperties = {
	backgroundColor: '#4a4a4a',
	padding: 32,
	display: 'flex',
	justifyContent: 'center'
};

/** Renders a notice the way the message list does — white surface, real width. */
const Stream = ({
	children,
	compact = false
}: {
	children: React.ReactNode;
	compact?: boolean;
}) => <MessageStoryShell compact={compact}>{children}</MessageStoryShell>;

/** Standalone stories use the same saved future preference host as the real chat. */
const CaseHandoverConsentCard = (
	props: React.ComponentProps<typeof BareConsentCard>
) => {
	const { t } = useTranslation();
	const account = React.useMemo(
		() =>
			mockUserData({
				userId: 'asker-case-story',
				email: 'review@example.invalid',
				emailNotifications: {
					emailNotificationsEnabled: true,
					settings: {
						newChatMessageNotificationEnabled: true,
						reassignmentNotificationEnabled: true
					}
				}
			}),
		[]
	);
	return (
		<UserDataContext.Provider
			value={{
				userData: account,
				setUserData: () => {},
				reloadUserData: async () => account
			}}
		>
			<StandingAccessPreferenceStoryFixture sessionId={42}>
				<CaseHandoverConversation
					{...props}
					sessionId={42}
					conversationType="AGENCY_COUNSELLING"
					error={
						props.error ? t('caseHandover.error.failed') : undefined
					}
				/>
			</StandingAccessPreferenceStoryFixture>
		</UserDataContext.Provider>
	);
};

const meta: Meta = {
	id: 'organisms-casehandover-clientcards',
	title: 'Chat/System messages/Consent',
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		design: [
			{
				type: 'figma',
				name: 'App.Oriso — Chat Room Desktop (8498-32373)',
				url: 'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=8498-32373&m=dev'
			},
			{
				type: 'figma',
				name: 'App.Oriso — Chatbot system-message ring (336-12244)',
				url: 'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=336-12244&m=dev'
			},
			{
				type: 'figma',
				name: 'App.Oriso — Consent message mobile (9596-35524)',
				url: 'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=9596-35524&m=dev'
			},
			{
				type: 'figma',
				name: 'App.Oriso — Consent message desktop (9596-36168)',
				url: 'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=9596-36168&m=dev'
			},
			{
				type: 'figma',
				name: 'CARX Case Handover — client view (Section 04 / Screen 01)',
				url: CASE_HANDOVER_CLIENT_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'Design System M3 ORISO',
				url: ORISO_M3_FIGMA_URL
			}
		],
		docs: {
			description: {
				component: [
					'Client-facing case-handover surfaces.',
					'',
					'The **acceptance card** ("Your inquiry has been accepted by a consultant." + View conversation) is a standalone surface shown outside the stream.',
					'',
					'Every other state is an **ordinary Carimat system message**, not a card: Carimat avatar and kebab on the left, bold title with a quiet qualifier beside it, and the payload inside the standard grey incoming bubble with the time rail at the bottom right. It shares `.messageItem*` markup, spacing and tokens with `MessageItemComponent` and `MessageSendFailed`, so a handover notice reads as one more message in the conversation rather than an alert box dropped into it (ORISO-Frontend#491).'
				].join('\n')
			}
		}
	}
};

export default meta;
type Story = StoryObj<typeof meta>;

/* ---------------------------------------------------------------- accepted */

export const InquiryAccepted: Story = {
	name: 'Inquiry accepted — desktop',
	render: () => (
		<div style={stage}>
			<CaseHandoverAcceptedCard
				advisorName="Kim G."
				organisationName="Caritas Mainz"
				onViewConversation={() => {}}
			/>
		</div>
	)
};

export const InquiryAcceptedTablet: Story = {
	name: 'Inquiry accepted — tablet 834',
	globals: tablet834Globals,
	render: () => (
		<div style={stage}>
			<CaseHandoverAcceptedCard
				advisorName="Kim G."
				organisationName="Caritas Mainz"
				onViewConversation={() => {}}
			/>
		</div>
	)
};

export const InquiryAcceptedMobile: Story = {
	tags: ['device-regression'],
	name: 'Inquiry accepted — phone 390',
	globals: phone390Globals,
	render: () => (
		<div style={{ ...stage, padding: 16 }}>
			<CaseHandoverAcceptedCard
				advisorName="Kim G."
				organisationName="Caritas Mainz"
				onViewConversation={() => {}}
				compact
			/>
		</div>
	)
};

/* ----------------------------------------------------------------- consent */

export const PendingClientConsent: Story = {
	name: 'Pending client consent — desktop',
	globals: { locale: 'en' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
				timestamp="12:54"
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const avatar = canvasElement.querySelector<HTMLElement>(
			'.carimatMessageFrame__avatar'
		);
		const icon = canvasElement.querySelector<HTMLElement>(
			'.carimatMessageFrame__avatarIcon'
		);
		const glyph = icon?.querySelector<SVGElement>('svg');

		expect(avatar).toBeTruthy();
		expect(icon).toBeTruthy();
		expect(glyph).toBeTruthy();

		const avatarStyle = getComputedStyle(avatar!);
		expect(avatarStyle.width).toBe('60px');
		expect(avatarStyle.height).toBe('60px');
		expect(avatarStyle.borderTopWidth).toBe('6px');
		expect(avatarStyle.borderTopColor).toBe('rgba(0, 0, 0, 0)');
		expect(avatarStyle.backgroundClip).toBe('border-box');
		expect(avatarStyle.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(icon!).width).toBe('32px');
		expect(getComputedStyle(icon!).height).toBe('36px');
		expect(getComputedStyle(glyph!).width).toBe('32px');
		expect(getComputedStyle(glyph!).height).toBe('36px');

		const bubble = canvasElement.querySelector<HTMLElement>(
			'.carimatMessageFrame__bubble'
		);
		const sender = canvas.getByText('Carimat');
		const actions = canvas.getByRole('group', {
			name: 'A counsellor requested access to this conversation'
		});
		const approve = canvas.getByRole('button', { name: 'Approve access' });
		const decline = canvas.getByRole('button', { name: 'Decline access' });

		await waitFor(() => expect(sender).toBeVisible());
		expect(canvas.getByText('Quick Guide')).toBeVisible();

		// `.messageItem` enters at scale(0.98). Measuring during that
		// animation yields 40 × 0.98 → 39 after rounding — the CI failure
		// on "Pending client consent — desktop". Wait until the 100%
		// keyframe (`forwards`) has settled.
		const messageItem = canvasElement.querySelector<HTMLElement>(
			'.carimatMessageFrame'
		);
		await waitFor(() => {
			const style = getComputedStyle(messageItem!);
			expect(style.opacity).toBe('1');
			expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(
				style.transform
			);
		});

		// Figma 9596:35524: the 60px avatar/header layer sits above the chat
		// container. The bubble starts 40px into the rail and 44px below the
		// avatar origin (shared avatar frame, #2462), so its square top-left corner is visibly tucked under
		// the avatar instead of beginning beneath the complete sender block.
		const railBounds = messageItem!.getBoundingClientRect();
		const avatarBounds = avatar!.getBoundingClientRect();
		const bubbleBounds = bubble!.getBoundingClientRect();
		const senderBounds = sender.getBoundingClientRect();
		expect(Math.round(bubbleBounds.left - railBounds.left)).toBe(40);
		expect(Math.round(bubbleBounds.top - avatarBounds.top)).toBe(44);
		expect(
			// 40px content origin + 28px header inset = 68px (60px avatar + 8px clearance).
			Math.abs(senderBounds.left - railBounds.left - 68)
		).toBeLessThanOrEqual(1);
		expect(bubbleBounds.left).toBeLessThan(avatarBounds.right);
		expect(bubbleBounds.top).toBeLessThan(avatarBounds.bottom);
		expect(bubble).toContainElement(
			canvas.getByText(
				'A counsellor requested access to this conversation'
			)
		);
		expect(bubble).toContainElement(
			canvas.getByText(
				'Please approve or decline the request to continue the handover.'
			)
		);
		expect(bubble).toContainElement(actions);
		expect(bubble).toContainElement(canvas.getByText('12:54'));
		expect(actions.querySelector('.buttonGroup__badge')).toBeNull();
		expect(
			actions.querySelectorAll(
				':scope > .buttonGroup__track > .buttonGroup__item > .buttonGroup__icon'
			)
		).toHaveLength(2);
		expect(actions).toHaveAttribute('data-alignment', 'horizontal-flex');
		expect(approve).toHaveClass('buttonGroup__item--primary');
		expect(decline).toHaveClass('buttonGroup__item--tonal');
		expect(getComputedStyle(approve).backgroundColor).not.toBe(
			'rgba(0, 0, 0, 0)'
		);
		expect(getComputedStyle(decline).backgroundColor).not.toBe(
			'rgba(0, 0, 0, 0)'
		);
		expect(getComputedStyle(approve).backgroundColor).not.toBe(
			getComputedStyle(decline).backgroundColor
		);
	}
};

export const PendingClientConsentMobile: Story = {
	tags: ['device-regression'],
	name: 'Pending client consent — phone 390',
	globals: { ...phone390Globals, locale: 'en' },
	render: () => (
		<Stream compact>
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
				timestamp="12:54"
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const bubble = canvasElement.querySelector<HTMLElement>(
			'.carimatMessageFrame__bubble'
		);
		const actions = canvas.getByRole('group', {
			name: 'A counsellor requested access to this conversation'
		});
		const approve = canvas.getByRole('button', { name: 'Approve access' });
		const decline = canvas.getByRole('button', { name: 'Decline access' });

		expect(bubble).toContainElement(actions);
		await waitFor(() =>
			expect(actions).toHaveAttribute('data-alignment', 'stacked')
		);
		expect(getComputedStyle(approve).backgroundColor).toBe(
			'rgba(0, 0, 0, 0)'
		);
		expect(getComputedStyle(decline).backgroundColor).toBe(
			'rgba(0, 0, 0, 0)'
		);
		expect(getComputedStyle(approve).borderTopColor).toBe(
			'rgb(196, 199, 200)'
		);
		expect(getComputedStyle(decline).borderTopColor).toBe(
			'rgb(196, 199, 200)'
		);
	}
};

export const PendingClientConsentGerman: Story = {
	name: 'Ausstehende Zustimmung — Desktop (Deutsch)',
	globals: { locale: 'de' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
				timestamp="12:54"
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const bubble = canvasElement.querySelector<HTMLElement>(
			'.carimatMessageFrame__bubble'
		);
		const actions = canvas.getByRole('group', {
			name: 'Eine Beratungskraft bittet um Zugriff auf diese Unterhaltung'
		});

		expect(bubble).toContainElement(actions);
		expect(actions).toHaveAttribute('data-alignment', 'horizontal-flex');
		await waitFor(() =>
			expect(
				canvas.getByRole('button', { name: 'Zugriff freigeben' })
			).toBeVisible()
		);
		expect(
			canvas.getByRole('button', { name: 'Zugriff verweigern' })
		).toBeVisible();
	}
};

export const PendingClientConsentGermanMobile: Story = {
	tags: ['device-regression'],
	name: 'Ausstehende Zustimmung — Telefon 390 (Deutsch)',
	globals: { ...phone390Globals, locale: 'de' },
	render: () => (
		<Stream compact>
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
				timestamp="12:54"
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const actions = canvas.getByRole('group', {
			name: 'Eine Beratungskraft bittet um Zugriff auf diese Unterhaltung'
		});

		await waitFor(() =>
			expect(actions).toHaveAttribute('data-alignment', 'stacked')
		);
	}
};

export const ActiveClientOptOut: Story = {
	name: 'Active access — client opt-out — desktop',
	globals: { locale: 'en' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const control = canvas.getByRole('switch', {
			name: 'Allow access for this request'
		});
		const track = control.nextElementSibling as HTMLElement;
		const target = track.firstElementChild as HTMLElement;
		const handle = target.firstElementChild as HTMLElement;

		expect(control).toBeChecked();
		expect(getComputedStyle(track).display).toBe('block');
		expect(getComputedStyle(target).display).toBe('flex');
		expect(getComputedStyle(handle).display).toBe('flex');
		expect(getComputedStyle(handle).width).toBe('24px');

		// Product owner, 2 Dec 2026: a platform notice (round info icon, not
		// the Carimat bubble) with one switch; the standing rule moved into
		// the objection popup.
		expect(
			canvasElement.querySelector('[data-cy="chat-system-message"]')
		).toBeTruthy();
		expect(canvasElement.querySelector('.carimatMessageFrame')).toBeNull();
		expect(canvas.getAllByRole('switch')).toHaveLength(1);
		expect(
			canvas.queryByRole('switch', {
				name: 'Always ask before additional access'
			})
		).toBeNull();
		expect(canvas.getByRole('button', { name: 'Learn more' })).toBeTruthy();
	}
};

/**
 * Regression guard for ORISO-Frontend#1329: the consent switch has to follow
 * the click. It used to be hard-coded to `checked`, so every toggle snapped
 * straight back and the client never saw their withdrawal register.
 */
export const ActiveClientOptOutToggle: Story = {
	name: 'Active access — client opt-out — switch follows the click',
	globals: { locale: 'en' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const control = canvas.getByRole('switch', {
			name: 'Allow access for this request'
		});
		const label = control.closest('label') as HTMLElement;

		// Opt-out starts granted.
		expect(control).toBeChecked();

		// Withdrawing consent asks first, then turns the switch off and keeps
		// it off.
		await userEvent.click(label);
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await page.findByRole('button', { name: 'Yes, object' })
		);
		await waitFor(() => expect(control).not.toBeChecked());
		await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());

		// Granting it again turns the switch back on, without asking.
		await userEvent.click(label);
		await waitFor(() => expect(control).toBeChecked());
		expect(page.queryByRole('dialog')).toBeNull();
	}
};

/**
 * Product owner, 2 Dec 2026: switching the opt-out off means deciding every
 * handover oneself, which can delay the counselling when the counsellor is
 * absent. The house `M3Dialog` asks first; "Cancel" keeps the switch on and
 * decides nothing.
 */
export const ActiveClientOptOutConfirmOff: Story = {
	name: 'Active access — client opt-out — switching off asks first',
	globals: { locale: 'en' },
	args: { onApprove: fn(), onDecline: fn() },
	render: (args) => (
		<Stream>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={args.onApprove}
				onDecline={args.onDecline}
			/>
		</Stream>
	),
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const control = canvas.getByRole('switch', {
			name: 'Allow access for this request'
		});
		await userEvent.click(control.closest('label') as HTMLElement);

		const page = within(canvasElement.ownerDocument.body);
		const dialog = await page.findByRole('dialog', {
			name: /Object to this handover\?/
		});
		await waitFor(() =>
			expect(
				within(dialog).getByText(
					'The switch applies to this request. You can object; this does not undo a takeover that has already been completed.'
				)
			).toBeVisible()
		);
		// Focus moves into the dialog; the switch has not moved.
		await waitFor(() =>
			expect(
				dialog
					.closest('.MuiDialog-root')
					?.contains(canvasElement.ownerDocument.activeElement)
			).toBe(true)
		);
		expect(control).toBeChecked();
		expect(args.onDecline).not.toHaveBeenCalled();
		// The case-handover icon on top (house rule for handover popups) and
		// the standing rule as an unticked option.
		expect(
			dialog
				.closest('.MuiDialog-root')
				?.querySelector('.m3Dialog__heroIcon svg')
		).toBeTruthy();
		expect(
			await within(dialog).findByRole('checkbox', {
				name: 'Ask before every access from now on'
			})
		).not.toBeChecked();

		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Cancel' })
		);
		await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
		expect(control).toBeChecked();
		expect(args.onDecline).not.toHaveBeenCalled();
		// Focus returns to the switch.
		await waitFor(() => expect(control).toHaveFocus());
	}
};

/** The confirmation left open in German, for review. */
export const ActiveClientOptOutConfirmOffGerman: Story = {
	name: 'Aktiver Zugriff — Opt-out — Ausschalten fragt nach (Deutsch)',
	globals: { locale: 'de' },
	args: { onApprove: fn(), onDecline: fn() },
	render: (args) => (
		<Stream>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={args.onApprove}
				onDecline={args.onDecline}
			/>
		</Stream>
	),
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const control = canvas.getByRole('switch', {
			name: 'Zugriff für diese Anfrage erlauben'
		});
		await userEvent.click(control.closest('label') as HTMLElement);
		const dialog = await within(
			canvasElement.ownerDocument.body
		).findByRole('dialog', {
			name: /Dieser Übergabe widersprechen\?/
		});
		await waitFor(() =>
			expect(
				within(dialog).getByRole('button', {
					name: 'Ja, widersprechen'
				})
			).toBeVisible()
		);
		expect(
			within(dialog).getByRole('button', { name: 'Abbrechen' })
		).toBeVisible();
		expect(
			await within(dialog).findByRole('checkbox', {
				name: 'Künftig vor jedem Zugriff fragen'
			})
		).not.toBeChecked();
		expect(control).toBeChecked();
		expect(args.onDecline).not.toHaveBeenCalled();
	}
};

/**
 * Product owner, 2 Dec 2026: the standing rule is offered inside the
 * objection popup and saved only when ticked and the objection confirmed.
 * "Learn more" then reads the saved rule back.
 */
export const ActiveClientOptOutObjectAndAlwaysAsk: Story = {
	name: 'Active access — client opt-out — object and always ask from now on',
	globals: { locale: 'en' },
	args: { onApprove: fn(), onDecline: fn() },
	render: (args) => (
		<Stream>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={args.onApprove}
				onDecline={args.onDecline}
			/>
		</Stream>
	),
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const page = within(canvasElement.ownerDocument.body);
		const control = canvas.getByRole('switch', {
			name: 'Allow access for this request'
		});
		await userEvent.click(control.closest('label') as HTMLElement);
		const dialog = await page.findByRole('dialog', {
			name: /Object to this handover\?/
		});
		await userEvent.click(
			await within(dialog).findByRole('checkbox', {
				name: 'Ask before every access from now on'
			})
		);
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Yes, object' })
		);
		await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
		expect(args.onDecline).toHaveBeenCalledOnce();
		await waitFor(() => expect(control).not.toBeChecked());

		await userEvent.click(
			canvas.getByRole('button', { name: 'Learn more' })
		);
		const info = await page.findByRole('dialog');
		await waitFor(() =>
			expect(
				within(info).getByRole('switch', {
					name: 'Always ask before additional access'
				})
			).toBeChecked()
		);
	}
};

export const ActiveClientOptOutMobile: Story = {
	tags: ['device-regression'],
	name: 'Active access — client opt-out — phone 390',
	globals: { ...phone390Globals, locale: 'en' },
	render: () => (
		<Stream compact>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	)
};

export const ActiveClientOptOutGerman: Story = {
	name: 'Aktiver Zugriff — Opt-out — Desktop (Deutsch)',
	globals: { locale: 'de' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	)
};

export const ActiveClientOptOutGermanMobile: Story = {
	tags: ['device-regression'],
	name: 'Aktiver Zugriff — Opt-out — Telefon 390 (Deutsch)',
	globals: { ...phone390Globals, locale: 'de' },
	render: () => (
		<Stream compact>
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	)
};

export const PendingClientConsentFailed: Story = {
	name: 'Pending client consent — request failed',
	parameters: {
		docs: {
			description: {
				story: 'The decision could not be sent. The error sits under the actions inside the bubble, so the whole notice stays one message.'
			}
		}
	},
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
				error="The access request could not be sent."
			/>
		</Stream>
	)
};

/**
 * The asker approves in the chat: the same message turns from the decision
 * prompt into the confirmed outcome — no approve/decline controls and no stale
 * "could not be sent" error are left behind (ORISO-Frontend#1705).
 */
const ApprovalFlow = () => {
	const [status, setStatus] = React.useState<string | undefined>();
	return (
		<Stream compact>
			<CaseHandoverConsentCard
				status={status}
				onApprove={() => setStatus('GRANTED')}
				onDecline={() => setStatus('CLIENT_CONSENT_DECLINED')}
				timestamp="12:54"
			/>
		</Stream>
	);
};

export const PendingToApprovedMobile: Story = {
	tags: ['device-regression'],
	name: 'Pending client consent → approved — phone 390',
	globals: { ...phone390Globals, locale: 'en' },
	render: () => <ApprovalFlow />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Approve access' })
		);
		await waitFor(() =>
			expect(canvas.getByRole('status')).toHaveTextContent(
				'Access has been confirmed.'
			)
		);
		expect(canvas.queryByRole('button', { name: 'Approve access' })).toBe(
			null
		);
		expect(canvas.queryByRole('button', { name: 'Decline access' })).toBe(
			null
		);
		expect(canvas.queryByRole('alert')).toBe(null);
	}
};

export const PendingToApprovedGermanMobile: Story = {
	tags: ['device-regression'],
	name: 'Ausstehende Zustimmung → freigegeben — Telefon 390 (Deutsch)',
	globals: { ...phone390Globals, locale: 'de' },
	render: () => <ApprovalFlow />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Zugriff freigeben' })
		);
		await waitFor(() =>
			expect(canvas.getByRole('status')).toHaveTextContent(
				'Der Zugriff wurde bestätigt.'
			)
		);
		expect(
			canvas.queryByRole('button', { name: 'Zugriff freigeben' })
		).toBe(null);
		expect(
			canvas.queryByRole('button', { name: 'Zugriff verweigern' })
		).toBe(null);
	}
};

/**
 * The takeover changed the case owner before the asker answered, so the
 * decision is refused with 409. The message settles on the closed outcome
 * instead of keeping the approve/decline controls next to a failure
 * (ORISO-Frontend#1705).
 */
const OwnerChangedFlow = () => {
	const [status, setStatus] = React.useState<string | undefined>();
	return (
		<Stream compact>
			<CaseHandoverConsentCard
				status={status}
				onApprove={() => setStatus('OWNER_CHANGED')}
				onDecline={() => setStatus('OWNER_CHANGED')}
				timestamp="12:54"
			/>
		</Stream>
	);
};

export const SettledAfterOwnerChange: Story = {
	tags: ['device-regression'],
	name: 'Settled after the case owner changed — phone 390',
	globals: { ...phone390Globals, locale: 'en' },
	render: () => <OwnerChangedFlow />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Approve access' })
		);
		await waitFor(() =>
			expect(canvas.getByRole('status')).toHaveTextContent(
				'This request is complete. No further decision is pending.'
			)
		);
		expect(canvas.queryByRole('button', { name: 'Approve access' })).toBe(
			null
		);
		expect(canvas.queryByRole('button', { name: 'Decline access' })).toBe(
			null
		);
		expect(canvas.queryByRole('alert')).toBe(null);
	}
};

export const PendingClientConsentSubmitting: Story = {
	name: 'Pending client consent — submitting',
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				isSubmitting
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	)
};

/* ---------------------------------------------------------------- takeover */

const TookOverNotice = () => {
	const { t } = useTranslation();
	return (
		<CaseHandoverSystemMessageCard
			title={t('caseHandover.systemMessage.tookOverTitle')}
			subtitle={t('caseHandover.systemMessage.noActionNeeded')}
			reasonLabel="Unplanned absence"
			explanation="The previous counsellor is unexpectedly unavailable, so I will continue this consultation."
			timestamp="12:54"
		/>
	);
};

export const NewCounsellorTookOver: Story = {
	name: 'New counsellor took over — desktop',
	parameters: {
		docs: {
			description: {
				story: 'Reason and explanation are the bubble body. Figma App.Oriso 8498-32373 puts a blank body line between them.'
			}
		}
	},
	render: () => (
		<Stream>
			<TookOverNotice />
		</Stream>
	)
};

export const NewCounsellorTookOverTablet: Story = {
	name: 'New counsellor took over — tablet 834',
	globals: tablet834Globals,
	render: () => (
		<Stream>
			<TookOverNotice />
		</Stream>
	)
};

export const NewCounsellorTookOverMobile: Story = {
	tags: ['device-regression'],
	name: 'New counsellor took over — phone 390',
	globals: phone390Globals,
	render: () => (
		<Stream compact>
			<TookOverNotice />
		</Stream>
	)
};

/* -------------------------------------------------------------- important */

const ImportantNotice = () => {
	const { t } = useTranslation();
	return (
		<CaseHandoverSystemMessageCard
			title={t('caseHandover.systemMessage.importantTitle')}
			subtitle={t('caseHandover.systemMessage.noActionNeeded')}
			reasonLabel="Unplanned absence"
			explanation="Your case was handed over so you don't have to wait."
			timestamp="09:32"
		/>
	);
};

export const ImportantNotification: Story = {
	name: 'Important notification — desktop',
	render: () => (
		<Stream>
			<ImportantNotice />
		</Stream>
	)
};

export const ImportantNotificationMobile: Story = {
	tags: ['device-regression'],
	name: 'Important notification — phone 390',
	globals: phone390Globals,
	render: () => (
		<Stream compact>
			<ImportantNotice />
		</Stream>
	)
};

/* ------------------------------------------------------------ send failure */

export const SendingMessageFailed: Story = {
	name: 'Sending message failed — desktop',
	parameters: {
		docs: {
			description: {
				story: 'The sibling variant from the same Figma frame, rendered here so the two notices can be compared side by side. Both use the same header, bubble and time rail — only the avatar and the delivery glyph differ.'
			}
		}
	},
	render: () => (
		<Stream>
			<MessageSendFailed messageTime="1754990040000" onRetry={() => {}} />
			<TookOverNotice />
		</Stream>
	)
};

export const SendingMessageFailedMobile: Story = {
	tags: ['device-regression'],
	name: 'Sending message failed — phone 390',
	globals: phone390Globals,
	render: () => (
		<Stream compact>
			<MessageSendFailed messageTime="1754990040000" onRetry={() => {}} />
			<TookOverNotice />
		</Stream>
	)
};

export const Informational: Story = {
	name: 'Information only — no consent control',
	globals: { locale: 'de' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				mode="NONE"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		expect(canvas.queryByRole('switch')).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Mehr erfahren' })
		);
		const dialog = within(canvasElement.ownerDocument.body).getByRole(
			'dialog'
		);
		expect(
			within(dialog).queryByRole('switch', {
				name: 'Zugriff für diese Anfrage erlauben'
			})
		).toBeNull();
		await userEvent.click(within(dialog).getByTestId('m3-dialog-close'));
	}
};

export const OptionalConsentDialog: Story = {
	name: 'Consent — optional M3 overview',
	globals: { locale: 'de' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Mehr erfahren' })
		);
		const dialog = within(canvasElement.ownerDocument.body).getByRole(
			'dialog'
		);
		await waitFor(() =>
			expect(within(dialog).getByText('Wann hilfreich')).toBeVisible()
		);
		expect(within(dialog).getByText('Ihre Einwilligung')).toBeVisible();
		expect(within(dialog).getByText('Geschützter Zugriff')).toBeVisible();
		await userEvent.click(within(dialog).getByTestId('m3-dialog-close'));
		await waitFor(() =>
			expect(
				canvas.getByRole('button', { name: 'Mehr erfahren' })
			).toHaveFocus()
		);
	}
};

const resolvedConsent = (status: string): Story => ({
	globals: { locale: 'de' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				status={status}
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() => expect(canvas.getByRole('status')).toBeVisible());
		expect(
			canvas.queryByRole('button', { name: 'Zugriff erlauben' })
		).toBeNull();
		expect(
			canvas.queryByRole('button', { name: 'Zugriff verweigern' })
		).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Mehr erfahren' })
		);
		const dialog = within(canvasElement.ownerDocument.body).getByRole(
			'dialog'
		);
		expect(
			within(dialog).queryByRole('switch', {
				name: 'Zugriff für diese Anfrage erlauben'
			})
		).toBeNull();
		await userEvent.click(within(dialog).getByTestId('m3-dialog-close'));
	}
});

export const ConsentSaved: Story = {
	...resolvedConsent('GRANTED'),
	name: 'Consent — server-confirmed approval'
};

export const ConsentDenied: Story = {
	...resolvedConsent('DENIED'),
	name: 'Consent — server-confirmed refusal'
};

export const ConsentExpired: Story = {
	...resolvedConsent('EXPIRED'),
	name: 'Consent — expired request'
};

/**
 * The counsellor took back their own access request while consent was
 * pending (UserService: WITHDRAWN, ACCESS_REQUEST_WITHDRAWN). The advice
 * seeker reads that nothing changes, not the generic "request complete".
 */
export const ConsentRequestWithdrawn: Story = {
	name: 'Consent — access request withdrawn',
	globals: { locale: 'de' },
	render: () => (
		<Stream>
			<CaseHandoverConsentCard
				status="WITHDRAWN"
				auditOutcome="ACCESS_REQUEST_WITHDRAWN"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		</Stream>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvas.getByRole('status')).toHaveTextContent(
				'Die Anfrage wurde zurückgezogen. Es ändert sich nichts an Ihrer Beratung.'
			)
		);
		expect(
			canvas.queryByRole('button', { name: 'Zugriff erlauben' })
		).toBeNull();
	}
};
