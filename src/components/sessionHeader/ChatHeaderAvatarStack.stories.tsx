/**
 * Frank, 1 Dec 2026: every chat-room header uses the session-list card's
 * stack (`GroupCardParticipants`, PR #2644) — three faces, then a "+N" badge
 * on the last face that opens the folded people. One story per conversation
 * type, in light and dark: the badge stays on the primary-container tokens,
 * which the dark scheme inverts.
 *
 * Rendered in the real header markup (`sessionInfo` title row for the room
 * headers, `PanelHeader` for the side panels), so the type pill overlap and
 * the CSS match the app.
 */
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import {
	HEADER_STACK_PROPS,
	ParticipantAvatarStack
} from '../message/ParticipantAvatarStack';
import type { StackParticipant } from '../message/participantStack';
import {
	ChatroomMainInteractionIcon,
	type ChatroomConversationIconType
} from './ChatroomMainInteractionIcon';
import { MemberAvatarStack } from './MemberAvatarStack';
import { PanelHeader } from '../chatStage/PanelHeader';
import {
	effectiveBackground,
	wcagContrast
} from '../../utils/theme/wcagContrast';
import './sessionHeader.styles.scss';

const NAMES = [
	['Herb', 'Powell'],
	['Marge', 'Simpson'],
	['Homer', 'Simpson'],
	['Lisa', 'Simpson'],
	['Ned', 'Flanders'],
	['Edna', 'Krabappel'],
	['Seymour', 'Skinner'],
	['Moe', 'Szyslak'],
	['Apu', 'Nahasapeemapetilon'],
	['Selma', 'Bouvier'],
	['Patty', 'Bouvier'],
	['Carl', 'Carlson']
];

const counsellors = (count: number): StackParticipant[] =>
	NAMES.slice(0, count).map(([firstName, lastName], i) => ({
		userId: `@${firstName.toLowerCase()}.${i}:oriso.invalid`,
		username: `${firstName.toLowerCase()}.${lastName.toLowerCase()}`,
		displayName: `${firstName} ${lastName.charAt(0)}.`,
		firstName,
		lastName
	}));

const asker: StackParticipant = {
	userId: '@sonnenblume_47:oriso.invalid',
	username: 'sonnenblume_47',
	displayName: 'Sonnenblume_47',
	isAsker: true,
	lastActivity: 10
};

const askers = (count: number): StackParticipant[] =>
	Array.from({ length: count }, (_, i) => ({
		userId: `@ratsuchende_${i}:oriso.invalid`,
		username: `ratsuchende_${i}`,
		displayName: `Ratsuchende_${i + 1}`,
		isAsker: true
	}));

/** 1:1 room header (Mail-Beratung, Live-Chat): `SessionHeaderComponent`. */
const OneToOneHeader = ({
	type,
	participants,
	title
}: {
	type: ChatroomConversationIconType;
	participants: StackParticipant[];
	title: string;
}) => (
	<div className="sessionInfo sessionInfo--conversation">
		<div className="sessionInfo__headerWrapper">
			<div className="sessionInfo__username">
				<div className="sessionInfo__titleRow">
					<div className="sessionInfo__memberStack">
						<ChatroomMainInteractionIcon
							type={type}
							showAddIcon
							addLabel="Supervision oder Übergabe"
							addTooltip={false}
						/>
						<ParticipantAvatarStack
							{...HEADER_STACK_PROPS}
							participants={participants}
							className="sessionInfo__participants"
							data-cy="session-header-participants"
						/>
					</div>
					<h3 style={{ margin: 0 }}>{title}</h3>
				</div>
			</div>
		</div>
	</div>
);

/** Group room header (Interna, Gesprächskreis, agency group): `GroupChatHeader`. */
const GroupHeader = ({
	members,
	title
}: {
	members: StackParticipant[];
	title: string;
}) => (
	<div className="sessionInfo sessionInfo--conversation">
		<div className="sessionInfo__headerWrapper">
			<div className="sessionInfo__username sessionInfo__username--groupChat">
				<div className="sessionInfo__titleRow">
					<div className="sessionInfo__memberStack">
						<ChatroomMainInteractionIcon
							type="internal"
							showAddIcon
							addLabel="Kolleg:innen einladen"
							addTooltip={false}
							onAddClick={() => undefined}
						/>
						<MemberAvatarStack
							members={members.map((m) => ({
								userId: m.userId,
								username: m.username ?? m.displayName,
								displayName: m.displayName
							}))}
							to="/groupChatInfo"
							label="Teilnehmende"
						/>
					</div>
					<h3 style={{ margin: 0 }}>{title}</h3>
				</div>
			</div>
		</div>
	</div>
);

const meta = {
	title: 'Components/Session/ChatHeaderAvatarStack',
	tags: ['autodocs'],
	parameters: { layout: 'padded' },
	decorators: [
		(Story) => (
			<div
				style={{
					maxWidth: 720,
					padding: '16px 16px 48px',
					background: 'var(--m3-surface-container-lowest, #fff)'
				}}
			>
				<Story />
			</div>
		)
	]
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const faces = (canvasElement: HTMLElement) =>
	canvasElement.querySelectorAll('[data-cy="participant-avatar"]');
const badgeOf = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLButtonElement>(
		'[data-cy="participant-overflow"]'
	);

/** Three faces, then a "+N" badge (a button) that reads in this scheme. */
const expectCardStack =
	(folded: number) =>
	async ({ canvasElement }: { canvasElement: HTMLElement }) => {
		await expect(faces(canvasElement)).toHaveLength(3);
		const badge = badgeOf(canvasElement);
		await expect(badge?.tagName).toBe('BUTTON');
		await expect(badge?.textContent).toBe(`+${folded}`);
		await expect(
			canvasElement.querySelector('.participantStack--badge')
		).not.toBeNull();
		// The title starts after the last face and its badge, never under them.
		const lastFace = [...faces(canvasElement)].at(-1)!;
		const title = canvasElement.querySelector(
			'.sessionInfo__titleRow h3, .panelHeader__title'
		)!;
		await expect(title.getBoundingClientRect().left).toBeGreaterThanOrEqual(
			Math.max(
				lastFace.getBoundingClientRect().right,
				badge!.getBoundingClientRect().right
			)
		);
		// The badge eases its colour (120 ms) when the scheme switches.
		await waitFor(() =>
			expect(
				wcagContrast(
					getComputedStyle(badge!).color,
					effectiveBackground(badge!)
				)
			).toBeGreaterThanOrEqual(4.5)
		);
		await userEvent.click(badge!);
		await waitFor(() =>
			expect(
				document.querySelector('[data-cy="participant-overflow-list"]')
			).not.toBeNull()
		);
		await userEvent.keyboard('{Escape}');
	};

const dark = { globals: { scheme: 'dark' } } as const;

const mail = {
	render: () => (
		<OneToOneHeader
			type="nearby"
			title="Sonnenblume_47"
			participants={[asker, ...counsellors(4)]}
		/>
	),
	play: expectCardStack(2)
} satisfies Story;
/** Mail-Beratung with counsellor, supervisor and team: 3 faces + "+2". */
export const MailBeratung: Story = { ...mail };
export const MailBeratungDark: Story = { ...mail, ...dark };

const live = {
	render: () => (
		<OneToOneHeader
			type="live"
			title="Sonnenblume_47"
			participants={[asker, ...counsellors(1)]}
		/>
	),
	play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
		await expect(faces(canvasElement)).toHaveLength(2);
		await expect(badgeOf(canvasElement)).toBeNull();
	}
} satisfies Story;
/** Live-Chat: naturally two people, same component, no badge. */
export const LiveChat: Story = { ...live };
export const LiveChatDark: Story = { ...live, ...dark };

const interna = {
	render: () => (
		<GroupHeader title="Fallbesprechung Team" members={counsellors(6)} />
	),
	play: expectCardStack(3)
} satisfies Story;
/** Interna (colleagues only): 3 faces + "+3". */
export const Interna: Story = { ...interna };
export const InternaDark: Story = { ...interna, ...dark };

const circle = {
	render: () => (
		<GroupHeader
			title="Gesprächskreis Trauer"
			members={[...counsellors(1), ...askers(11)]}
		/>
	),
	play: expectCardStack(9)
} satisfies Story;
/** Gesprächskreis (self-help group): 3 faces + "+9". */
export const Gespraechskreis: Story = { ...circle };
export const GespraechskreisDark: Story = { ...circle, ...dark };

const agency = {
	render: () => (
		<GroupHeader
			title="Springfield QA Dev Beratungsstelle"
			members={[...counsellors(2), ...askers(3)]}
		/>
	),
	play: expectCardStack(2)
} satisfies Story;
/** Agency group chat: 3 faces + "+2". */
export const AgencyGroup: Story = { ...agency };
export const AgencyGroupDark: Story = { ...agency, ...dark };

const panel = {
	render: () => (
		<PanelHeader
			kind="team"
			title="Teamberatung"
			participants={counsellors(6)}
		/>
	),
	play: expectCardStack(3)
} satisfies Story;
/** Side panel (team chat / supervision): the same stack, 3 faces + "+3". */
export const SidePanelTeam: Story = { ...panel };
export const SidePanelTeamDark: Story = { ...panel, ...dark };

const small = {
	render: () => <GroupHeader title="Kleine Runde" members={counsellors(3)} />,
	play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
		await expect(faces(canvasElement)).toHaveLength(3);
		await expect(badgeOf(canvasElement)).toBeNull();
	}
} satisfies Story;
/** Up to three people: faces only, no badge. */
export const ThreePeopleNoBadge: Story = { ...small };
