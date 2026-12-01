import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { expectSelectionRing } from '../../../.storybook/outlineAssertions';
import { DeletedAskerListItem } from './DeletedAskerListItem';
import type {
	DeletedAskerPlacement,
	DeletedAskerRow
} from './deletedAskerRows';
import { buildListRows } from './listRows';
import { DraftMetadataListItem } from './DraftMetadataListItem';
import type { IUserDraftItem } from '../../api/apiUserDrafts';
import type { ListItemInterface } from '../../globalState/interfaces';
import {
	RuntimeSessionCard,
	RuntimeSessionProviders,
	runtimeSession
} from '../sessionsListItem/__storybook__/runtimeSessionCard';
import './sessionsList.styles.scss';

/**
 * ORISO-Frontend#1159: the card of a deleted advice-seeker chat. Same card
 * family as every conversation — chip row with date, avatar slot (neutral),
 * title, one muted line — replacing the dashed box that broke the list.
 */
const meta = {
	title: 'Components/Session/List/DeletedAskerCard',
	component: DeletedAskerListItem,
	tags: ['autodocs'],
	parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof DeletedAskerListItem>;
export default meta;

type Story = StoryObj<typeof meta>;

const row = (
	formerSessionId: number,
	day: string,
	archived = false
): DeletedAskerRow => ({
	key: `deleted-asker:${formerSessionId}`,
	formerSessionId,
	timestamp: Date.parse(`${day}T09:30:00Z`),
	archived
});

const Card = ({
	value,
	isActive,
	onOpen
}: {
	value: DeletedAskerRow;
	isActive?: boolean;
	onOpen?: (row: DeletedAskerRow) => void;
}) => {
	const { t, i18n } = useTranslation();
	return (
		<DeletedAskerListItem
			row={value}
			locale={i18n.language || 'de'}
			translate={t}
			isActive={isActive}
			onOpen={onOpen ?? (() => undefined)}
		/>
	);
};

/**
 * The real scroller of the conversation list (`SessionsList`): cards sit in
 * `sessionsList__scrollContainer` with the list's grouping, so they form one
 * outline with corners only at the ends — no story-only container or gaps.
 */
type ListEntry =
	| {
			kind: 'deleted';
			row: DeletedAskerRow;
			active?: boolean;
	  }
	| { kind: 'session' }
	/** A session without a consulting type: the simplified fallback card. */
	| { kind: 'fallback' }
	/** Drafts follow every other row, as in the "Entwürfe" filter. */
	| { kind: 'draft'; draft: IUserDraftItem };

/** Same chat, but its consulting type is unknown to the list. */
const fallbackSession: ListItemInterface = {
	...runtimeSession,
	user: {
		username: 'stilles-reh-lou@example.invalid',
		displayName: 'stilles Reh Lou',
		sessionData: {}
	},
	session: {
		...runtimeSession.session,
		id: 4402,
		askerMatrixUserId: 'asker-4402',
		matrixRoomId: 'storybook-runtime-room-4402',
		consultingType: null,
		messageDate: 1773909300
	}
};

const GroupedList = ({ entries }: { entries: ListEntry[] }) => {
	const { t, i18n } = useTranslation();
	const before: DeletedAskerRow[][] = [];
	const sessions: ListItemInterface[] = [];
	const drafts: IUserDraftItem[] = [];
	let pending: DeletedAskerRow[] = [];
	const activeRows = new Set<string>();
	entries.forEach((entry) => {
		if (entry.kind === 'session' || entry.kind === 'fallback') {
			before.push(pending);
			pending = [];
			sessions.push(
				entry.kind === 'fallback' ? fallbackSession : runtimeSession
			);
		} else if (entry.kind === 'draft') {
			drafts.push(entry.draft);
		} else {
			pending.push(entry.row);
			if (entry.active) activeRows.add(entry.row.key);
		}
	});
	const placement: DeletedAskerPlacement = { before, trailing: pending };
	const rows = buildListRows({
		sessions,
		sessionKey: (_, index) => `session-${index}`,
		isSessionActive: () => false,
		placement,
		isDeletedActive: (row) => activeRows.has(row.key),
		drafts,
		draftKey: (draft) => draft.scopeKey
	});
	return (
		<RuntimeSessionProviders sessions={[runtimeSession]}>
			<div
				className="sessionsList__wrapper"
				style={{ maxWidth: 420, margin: '0 auto' }}
			>
				<div className="sessionsList__scrollArea">
					<div
						className="sessionsList__scrollContainer sessionsList__scrollContainer--hasToolbar"
						role="list"
						aria-label="Conversations"
					>
						{rows.map((listRow) => {
							if (listRow.kind === 'deletedAsker') {
								return (
									<DeletedAskerListItem
										key={listRow.key}
										row={listRow.row}
										locale={i18n.language || 'de'}
										translate={t}
										isActive={listRow.active}
										grouped
										edges={listRow.edges}
										onOpen={() => undefined}
									/>
								);
							}
							if (listRow.kind === 'draft') {
								return (
									<DraftMetadataListItem
										key={listRow.key}
										draft={listRow.draft}
										onOpen={() => undefined}
										translate={t}
										grouped
										edges={listRow.edges}
									/>
								);
							}
							return (
								<RuntimeSessionCard
									key={listRow.key}
									session={listRow.session}
									index={listRow.index}
									grouped
									{...listRow.edges}
								/>
							);
						})}
					</div>
				</div>
			</div>
		</RuntimeSessionProviders>
	);
};

/** Bottom of one card touches the top of the next: one continuous outline. */
const expectOneOutline = async (canvasElement: HTMLElement) => {
	const cards = [
		...canvasElement.querySelectorAll('.sessionsListItem')
	] as HTMLElement[];
	for (let i = 1; i < cards.length; i += 1) {
		const above = cards[i - 1].getBoundingClientRect();
		const below = cards[i].getBoundingClientRect();
		await expect(Math.round(below.top - above.bottom)).toBe(0);
	}
	// Every corner of every card: only the outline's two outer ends are
	// round; both sides of every inner seam are square (CodeRabbit on #2616).
	const corners = (card: HTMLElement) => {
		const style = getComputedStyle(
			card.querySelector('.sessionsListItem__content') as Element
		);
		return {
			top: [style.borderTopLeftRadius, style.borderTopRightRadius],
			bottom: [
				style.borderBottomLeftRadius,
				style.borderBottomRightRadius
			]
		};
	};
	const last = cards.length - 1;
	for (const [i, card] of cards.entries()) {
		const { top, bottom } = corners(card);
		for (const value of top) {
			if (i === 0) await expect(value, `card ${i} top`).not.toBe('0px');
			else await expect(value, `card ${i} top`).toBe('0px');
		}
		for (const value of bottom) {
			if (i === last)
				await expect(value, `card ${i} bottom`).not.toBe('0px');
			else await expect(value, `card ${i} bottom`).toBe('0px');
		}
	}
};

/** The conversation list: two deleted chats between real conversations. */
export const InTheList: Story = {
	args: { row: row(77, '2026-11-16'), locale: 'de', translate: (k) => k },
	render: () => (
		<GroupedList
			entries={[
				{ kind: 'deleted', row: row(77, '2026-11-16') },
				{ kind: 'session' },
				{ kind: 'deleted', row: row(78, '2026-11-12') }
			]}
		/>
	),
	play: async ({ canvasElement }) => {
		const cards = canvasElement.querySelectorAll(
			'[data-cy="sessions-list-deleted-asker-item"]'
		);
		await expect(cards).toHaveLength(2);
		const real = canvasElement.querySelector(
			'[data-cy="session-list-item"] .sessionsListItem__content'
		) as HTMLElement;
		const deleted = cards[0].querySelector(
			'.sessionsListItem__content'
		) as HTMLElement;
		// Same card: same width as a real conversation, never dashed.
		await expect(deleted.getBoundingClientRect().width).toBeCloseTo(
			real.getBoundingClientRect().width,
			0
		);
		await expect(getComputedStyle(deleted).borderStyle).not.toBe('dashed');
		await expectOneOutline(canvasElement);
	}
};

/** Opened: the card is the selected one, like an open conversation. */
export const Active: Story = {
	args: { row: row(77, '2026-11-16'), locale: 'de', translate: (k) => k },
	render: () => (
		<GroupedList
			entries={[
				{ kind: 'session' },
				{ kind: 'deleted', row: row(77, '2026-11-16'), active: true },
				{ kind: 'session' }
			]}
		/>
	),
	// The selected deleted card wears the same ring as an open conversation:
	// 1 px at rest, 2 px with keyboard focus, and the card keeps its size.
	play: async ({ canvasElement }) => {
		const card = canvasElement.querySelector(
			'[data-cy="sessions-list-deleted-asker-item"] .sessionsListItem__content'
		) as HTMLElement;
		// Rows scale in (0.98 → 1); read geometry on the settled card.
		canvasElement
			.querySelectorAll<HTMLElement>('.sessionsListItem')
			.forEach((row) =>
				row.getAnimations().forEach((animation) => animation.finish())
			);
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

/** In the archive tab, after the counsellor moved it there. */
export const Archived: Story = {
	args: { row: row(77, '2026-11-16'), locale: 'de', translate: (k) => k },
	render: () => (
		<GroupedList
			entries={[{ kind: 'deleted', row: row(77, '2026-11-16', true) }]}
		/>
	)
};

/** Clicking or pressing Enter opens the deletion notice. */
export const OpensTheNotice: Story = {
	args: {
		row: row(77, '2026-11-16'),
		locale: 'de',
		translate: (k) => k,
		onOpen: fn()
	},
	render: (args) => (
		<div
			className="sessionsList__scrollContainer"
			role="list"
			aria-label="Conversations"
			style={{ maxWidth: 420, margin: '0 auto' }}
		>
			<Card value={args.row} onOpen={args.onOpen} />
		</div>
	),
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const card = canvas.getByRole('listitem', {
			name: /Gelöschte:r Ratsuchende:r|Deleted advice seeker/
		});
		await userEvent.click(card);
		card.focus();
		await userEvent.keyboard('{Enter}');
		await expect(args.onOpen).toHaveBeenCalledTimes(2);
		await expect(args.onOpen).toHaveBeenCalledWith(args.row);
	}
};

/**
 * Frank, 2026-11-25: the deleted chat is the normal card with other words,
 * inside the same outline. The topic chip stays where it is
 * known; only an unknown topic reads "gelöscht". Top: topic known (chat
 * marked for deletion). Middle: a real conversation. Bottom: placeholder
 * after the hard deletion, topic gone.
 */
export const TopicKnownAndUnknown: Story = {
	args: { row: row(77, '2026-11-23'), locale: 'de', translate: (k) => k },
	render: () => (
		<GroupedList
			entries={[
				{
					kind: 'deleted',
					row: {
						...row(77, '2026-11-23'),
						topic: 'Allgemeine Sozialberatung'
					}
				},
				{ kind: 'session' },
				{ kind: 'session' },
				{ kind: 'deleted', row: row(78, '2026-11-12') }
			]}
		/>
	),
	play: async ({ canvasElement }) => {
		const chips = canvasElement.querySelectorAll(
			'[data-cy="sessions-list-deleted-asker-item"] .topicTag'
		);
		await expect(chips).toHaveLength(2);
		await expect(chips[0]).toHaveTextContent('Allgemeine Sozialberatung');
		await expectOneOutline(canvasElement);
	}
};

/**
 * FE#2598 (*6): every kind of row joins the one outline — deleted chats, a
 * chat without a consulting type (fallback card) and a draft. Before, the
 * fallback card and the draft stood apart with their own gap and border.
 */
export const EveryRowKindJoinsTheOutline: Story = {
	args: { row: row(77, '2026-11-16'), locale: 'de', translate: (k) => k },
	render: () => (
		<GroupedList
			entries={[
				{ kind: 'deleted', row: row(77, '2026-11-16') },
				{ kind: 'session' },
				{ kind: 'fallback' },
				{ kind: 'deleted', row: row(78, '2026-11-12') },
				{
					kind: 'draft',
					draft: {
						scopeKey: 'draft:story',
						text: '',
						title: 'Rückfrage zur Wohnungssuche',
						actionPath: '/sessions/consultant/sessionView/4403',
						updatedAt: '2026-11-30T08:00:00Z'
					}
				}
			]}
		/>
	),
	play: async ({ canvasElement }) => {
		const fallback = canvasElement.querySelector(
			'[data-cy="session-list-item-fallback"]'
		) as HTMLElement;
		// The reduced card reads like every other card: avatar, name, German
		// line, no raw ids or English status (Frank, 2026-11-30).
		await expect(fallback.querySelector('.sessionCard')).not.toBeNull();
		const circle = fallback.querySelector(
			'[data-testid="session-fallback-avatar"]'
		) as HTMLElement;
		await expect(circle.querySelector('svg')).not.toBeNull();
		await expect(getComputedStyle(circle).borderRadius).toBe('50%');
		await expect(circle.getBoundingClientRect().width).toBe(48);
		await expect(fallback).not.toHaveTextContent(/Session ID|Status: NEW/);
		// The draft is a card too: chip in the topic colours, the same 48px
		// circle (draft icon), the same height as its neighbours.
		const draft = canvasElement.querySelector(
			'[data-cy="sessions-list-draft-item"]'
		) as HTMLElement;
		await expect(draft.querySelector('.sessionCard')).not.toBeNull();
		await expect(draft.querySelector('.topicTag')).toHaveTextContent(
			/Entwurf|Draft|sessionList\.draft\.tag/
		);
		const draftCircle = draft.querySelector(
			'[data-testid="draft-avatar"]'
		) as HTMLElement;
		await expect(draftCircle.querySelector('svg')).not.toBeNull();
		await expect(getComputedStyle(draftCircle).borderRadius).toBe('50%');
		await expect(draftCircle.getBoundingClientRect().width).toBe(48);
		const contentOf = (node: HTMLElement) =>
			(node.closest('.sessionsListItem') as HTMLElement).querySelector(
				'.sessionsListItem__content'
			) as HTMLElement;
		await expect(draft.getBoundingClientRect().height).toBe(
			contentOf(fallback).getBoundingClientRect().height
		);
		await expect(
			canvasElement.querySelectorAll('.sessionsListItem')
		).toHaveLength(5);
		await expectOneOutline(canvasElement);
	}
};

/**
 * Frank, 2026-12-01: the card's ⋮ menu archives the deleted chat straight from
 * the list, so it leaves the conversations and shows under "Archiviert".
 */
export const ArchiveFromTheMenu: Story = {
	args: {
		row: row(77, '2026-11-16'),
		locale: 'de',
		translate: (k) => k,
		onOpen: fn(),
		onArchive: fn(() => Promise.resolve())
	},
	render: (args) => {
		const ArchiveCard = () => {
			const { t, i18n } = useTranslation();
			return (
				<div
					className="sessionsList__scrollContainer"
					role="list"
					aria-label="Conversations"
					style={{ maxWidth: 420, margin: '0 auto' }}
				>
					<DeletedAskerListItem
						row={args.row}
						locale={i18n.language || 'de'}
						translate={t}
						onOpen={args.onOpen}
						onArchive={args.onArchive}
					/>
				</div>
			);
		};
		return <ArchiveCard />;
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const menuLabel = i18n.t('groupChat.info.settings.headline');
		await userEvent.click(
			await canvas.findByRole('button', { name: menuLabel })
		);
		const menu = await within(canvasElement.ownerDocument.body).findByRole(
			'dialog',
			{ name: menuLabel }
		);
		await userEvent.click(
			await within(menu).findByText(i18n.t('chatFlyout.archive'))
		);
		await expect(args.onArchive).toHaveBeenCalledWith(args.row);
		await expect(args.onOpen).not.toHaveBeenCalled();
	}
};
