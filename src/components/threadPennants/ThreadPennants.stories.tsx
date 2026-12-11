import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import '../sessionHeader/sessionHeader.styles';
import '../session/session.styles.scss';
import { SessionTopic } from '../sessionHeader/SessionTopic';
import { TeamChatPennant } from '../teamDiscussion/TeamChatPennant';
import { ThreadPennants, type ThreadPennantItem } from './ThreadPennants';

const PREVIEWS = [
	'Jetzt will ich endlich mal eine Anfrage stellen',
	'Wie lange dauert der Antrag beim Jobcenter?',
	'Danke für den Termin gestern',
	'Ich habe den Brief vom Vermieter fotografiert',
	'Können wir über die Schulden sprechen?',
	'Meine Tochter hat wieder Probleme in der Schule',
	'Kurze Frage zum Wohngeld',
	'Das Formular ist angekommen'
];

const makeThreads = (count: number): ThreadPennantItem[] =>
	PREVIEWS.slice(0, count).map((preview, index) => ({
		number: index + 1,
		unread: index === 1 || index === 6,
		summary: {
			rootId: `root-${index + 1}`,
			replyCount: [2, 5, 1, 3, 12, 4, 1, 2][index],
			lastReplyTs: 1_700_000_000_000 + index,
			rootPreview: preview,
			lastReplyAuthor: 'Vincent',
			lastReplyPreview: 'Und hier ist alles richtig'
		}
	}));

/** A header row as in the chat: topic, team chat, then the threads. */
const HeaderRow = ({
	count,
	initialActive
}: {
	count: number;
	initialActive?: string;
}) => {
	const [active, setActive] = useState<string | undefined>(initialActive);
	return (
		<div style={{ marginBottom: 56 }}>
			<div
				style={{
					font: '500 12px/16px sans-serif',
					color: 'var(--m3-on-surface-variant, #534341)',
					marginBottom: 4
				}}
			>
				{count} {count === 1 ? 'Thread' : 'Threads'}
			</div>
			<div className="sessionInfo">
				<div
					className="sessionInfo__metaInfo"
					style={{
						borderTop:
							'1px solid var(--oriso-outline-rest, #ffb4aa)',
						paddingTop: 0
					}}
				>
					<SessionTopic name="Sozialberatung" />
					<TeamChatPennant onOpen={() => undefined} />
					<ThreadPennants
						threads={makeThreads(count)}
						activeRootId={active}
						onOpen={setActive}
					/>
				</div>
			</div>
		</div>
	);
};

const Overview = () => (
	<div style={{ padding: '16px 12px' }}>
		<HeaderRow count={1} />
		<HeaderRow count={3} initialActive="root-2" />
		<HeaderRow count={8} initialActive="root-7" />
	</div>
);

/**
 * Threads as pennants in the chat header (Frank, 2026-12-04, variant A: the
 * start of the root message and the reply count). With 1, 3 and 8 threads
 * at phone, tablet and desktop width. The pennant of the open thread is
 * pressed and always stays in the row; the rest go into "+n" once the row
 * is full. The phone shows the bubble and count only.
 */
const meta: Meta<typeof Overview> = {
	title: 'Organisms/Chat/ThreadPennants',
	component: Overview,
	parameters: { layout: 'fullscreen' }
};
export default meta;

type Story = StoryObj<typeof meta>;

const phone = { viewport: { value: 'phone390', isRotated: false } };
const tablet = { viewport: { value: 'tablet820', isRotated: false } };
const desktop = { viewport: { value: 'desktop1280', isRotated: false } };

export const Desktop: Story = { globals: desktop };
export const Tablet: Story = { globals: tablet };
export const Phone: Story = { globals: phone };
export const DesktopDark: Story = { globals: { ...desktop, scheme: 'dark' } };
export const PhoneDark: Story = { globals: { ...phone, scheme: 'dark' } };

/** A press opens that thread; the overflow menu offers the rest. */
export const SwitchAndOverflow: StoryObj<typeof ThreadPennants> = {
	globals: phone,
	render: (args) => (
		<div className="sessionInfo" style={{ padding: 12 }}>
			<div className="sessionInfo__metaInfo">
				<SessionTopic name="Sozialberatung" />
				<ThreadPennants {...args} />
			</div>
		</div>
	),
	args: {
		threads: makeThreads(8),
		onOpen: fn()
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const first = await canvas.findByRole('button', {
			name: /^Jetzt will ich endlich/
		});
		await userEvent.click(first);
		await expect(args.onOpen).toHaveBeenCalledWith(
			'root-1',
			expect.anything()
		);
		const more = canvas.getByRole('button', {
			name: /weitere Threads?|more threads?/
		});
		await userEvent.click(more);
		await expect(more).toHaveAttribute('aria-expanded', 'true');
		const entry = canvas.getByRole('menuitem', { name: /Das Formular/ });
		await userEvent.click(entry);
		await expect(args.onOpen).toHaveBeenLastCalledWith(
			'root-8',
			expect.anything()
		);
	}
};

/**
 * The chat column beside an open side panel (about 320px, QA on Dev 10 Dec,
 * #2848). The open thread's pennant and "+n" do not fit with excerpts, so
 * the row shows the compact pennants and nothing runs past it.
 */
export const NarrowBesideSidePanel: StoryObj<typeof ThreadPennants> = {
	globals: desktop,
	render: (args) => (
		<div style={{ padding: 12 }}>
			<div className="sessionInfo" style={{ width: 320 }}>
				<div className="sessionInfo__metaInfo">
					<SessionTopic name="Sozialberatung" />
					<ThreadPennants {...args} />
				</div>
			</div>
		</div>
	),
	args: {
		threads: makeThreads(8),
		activeRootId: 'root-8',
		onOpen: fn()
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const open = await canvas.findByRole('button', {
			name: /^Das Formular/
		});
		await expect(open).toHaveAttribute('aria-pressed', 'true');
		const row = canvasElement.querySelector(
			'.roomThreadPennants'
		) as HTMLElement;
		await expect(row).toHaveClass('roomThreadPennants--compact');
		// The header box, not the row: the row itself may not grow past it.
		const rowRight = (
			canvasElement.querySelector('.sessionInfo') as HTMLElement
		).getBoundingClientRect().right;
		for (const button of Array.from(
			row.querySelectorAll<HTMLElement>(
				':scope > button, :scope > .roomThreadPennants__moreWrap > button'
			)
		)) {
			await expect(
				button.getBoundingClientRect().right
			).toBeLessThanOrEqual(rowRight + 0.5);
		}
	}
};

/**
 * The "+n" menu inside a clipping chat column far from the viewport's left
 * edge (beside an open side panel, QA on Dev 10 Dec, #2848). The menu must
 * stay inside the column, or the start of every thread title is cut off.
 */
export const MenuInsideClippedColumn: StoryObj<typeof ThreadPennants> = {
	globals: desktop,
	render: (args) => (
		<div style={{ paddingLeft: 500, paddingTop: 12 }}>
			<div
				data-testid="clipping-column"
				style={{ width: 340, height: 520, overflow: 'hidden' }}
			>
				<div className="sessionInfo" style={{ padding: 8 }}>
					<div className="sessionInfo__metaInfo">
						<SessionTopic name="Sozialberatung" />
						<ThreadPennants {...args} />
					</div>
				</div>
			</div>
		</div>
	),
	args: {
		threads: makeThreads(8),
		activeRootId: 'root-8',
		onOpen: fn()
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const more = await canvas.findByRole('button', {
			name: /weitere Threads?|more threads?/
		});
		await userEvent.click(more);
		const column = canvas
			.getByTestId('clipping-column')
			.getBoundingClientRect();
		const menu = canvasElement
			.querySelector('.roomThreadPennants__menu')!
			.getBoundingClientRect();
		await expect(menu.left).toBeGreaterThanOrEqual(column.left);
		await expect(menu.right).toBeLessThanOrEqual(column.right);
	}
};

/**
 * The advice seeker's header beside an open side panel (QA on Dev 11 Dec,
 * #2848): the counselling centre with its postcode and the topic come first.
 * The centre's name shortens with an ellipsis; the open thread's pennant and
 * "+n" keep their room inside the column instead of running past it.
 */
export const BesideLongCentreName: StoryObj<typeof ThreadPennants> = {
	globals: desktop,
	render: (args) => (
		<div style={{ padding: 12 }}>
			<div
				className="sessionInfo sessionInfo--conversation"
				style={{ width: 320 }}
			>
				<div className="sessionInfo__metaInfo">
					<div
						className="sessionInfo__metaInfo__content"
						title="10965 Springfield QA Dev Beratungsstelle"
					>
						10965 Springfield QA Dev Beratungsstelle
					</div>
					<SessionTopic name="Schuldnerberatung" />
					<ThreadPennants {...args} />
				</div>
			</div>
		</div>
	),
	args: {
		threads: makeThreads(8),
		activeRootId: 'root-1',
		onOpen: fn()
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const open = await canvas.findByRole('button', {
			name: /^Jetzt will ich/
		});
		const more = await canvas.findByRole('button', {
			name: /weitere Threads?|more threads?/
		});
		await expect(open).toHaveAttribute('aria-pressed', 'true');
		const header = (
			canvasElement.querySelector('.sessionInfo') as HTMLElement
		).getBoundingClientRect();
		for (const button of [open, more]) {
			const box = button.getBoundingClientRect();
			await expect(box.width).toBeGreaterThan(20);
			await expect(box.right).toBeLessThanOrEqual(header.right + 0.5);
		}
		// The +n pennant is the element a pointer reaches at its centre.
		const box = more.getBoundingClientRect();
		const hit = document.elementFromPoint(
			box.left + box.width / 2,
			box.top + box.height / 2
		);
		await expect(more.contains(hit)).toBe(true);
	}
};

/**
 * The phone header with no thread open, as the advice seeker sees it: the
 * counselling centre's name, the topic, then the threads (QA on Dev 11 Dec,
 * #2848). The row keeps room for "+n", the centre's name shortens. Uses the
 * real conversation header rules (`sessionInfo--conversation`).
 */
const phoneNoThreadOpenPlay: StoryObj<typeof ThreadPennants>['play'] = async ({
	canvasElement
}) => {
	const canvas = within(canvasElement);
	const more = await canvas.findByRole('button', {
		name: /weitere Threads?|more threads?/
	});
	const header = canvasElement
		.querySelector('.sessionInfo__metaInfo')!
		.getBoundingClientRect();
	const box = more.getBoundingClientRect();
	await expect(box.right).toBeLessThanOrEqual(header.right + 0.5);
	await expect(box.width).toBeGreaterThan(20);
	const hit = document.elementFromPoint(
		box.left + box.width / 2,
		box.top + box.height / 2
	);
	await expect(more.contains(hit)).toBe(true);
};

export const PhoneNoThreadOpen: StoryObj<typeof ThreadPennants> = {
	globals: phone,
	render: (args) => (
		<div
			className="sessionInfo sessionInfo--conversation"
			style={{ padding: 16 }}
		>
			<div className="sessionInfo__metaInfo">
				<div className="sessionInfo__metaInfo__content">
					10965 Springfield QA Dev Beratungsstelle
				</div>
				<SessionTopic name="Debt" />
				<ThreadPennants {...args} />
			</div>
		</div>
	),
	args: {
		threads: makeThreads(8),
		onOpen: fn()
	},
	play: phoneNoThreadOpenPlay
};

/** The same at 320px, the narrowest phone the QA run checked. */
export const PhoneNoThreadOpen320: StoryObj<typeof ThreadPennants> = {
	...PhoneNoThreadOpen,
	globals: { viewport: { value: 'phone320', isRotated: false } }
};
