import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import '../sessionHeader/sessionHeader.styles';
import '../session/session.styles.scss';
import { SessionTopic } from '../sessionHeader/SessionTopic';
import { TeamChatPennant } from '../teamDiscussion/TeamChatPennant';
import {
	ThreadPennants,
	type ThreadPennantItem,
	type ThreadPennantLabelStyle
} from './ThreadPennants';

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
	labelStyle,
	initialActive
}: {
	count: number;
	labelStyle: ThreadPennantLabelStyle;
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
						borderTop: '1px solid var(--oriso-outline-rest, #ffb4aa)',
						paddingTop: 0
					}}
				>
					<SessionTopic name="Sozialberatung" />
					<TeamChatPennant onOpen={() => undefined} />
					<ThreadPennants
						threads={makeThreads(count)}
						activeRootId={active}
						onOpen={setActive}
						labelStyle={labelStyle}
					/>
				</div>
			</div>
		</div>
	);
};

const Comparison = ({ labelStyle }: { labelStyle: ThreadPennantLabelStyle }) => (
	<div style={{ padding: '16px 12px' }}>
		<HeaderRow count={1} labelStyle={labelStyle} />
		<HeaderRow count={3} labelStyle={labelStyle} initialActive="root-2" />
		<HeaderRow count={8} labelStyle={labelStyle} initialActive="root-7" />
	</div>
);

/**
 * Threads as pennants in the chat header (Frank, 2026-12-04). Three label
 * variants to choose from, each with 1, 3 and 8 threads at phone, tablet and
 * desktop width. The pennant of the open thread is pressed and always stays
 * in the row; the rest go into "+n" once the row is full.
 */
const meta: Meta<typeof Comparison> = {
	title: 'Organisms/Chat/ThreadPennants',
	component: Comparison,
	parameters: { layout: 'fullscreen' },
	args: { labelStyle: 'excerpt' },
	argTypes: {
		labelStyle: {
			control: 'inline-radio',
			options: ['excerpt', 'number', 'compact']
		}
	}
};
export default meta;

type Story = StoryObj<typeof meta>;

const phone = { viewport: { value: 'phone390', isRotated: false } };
const tablet = { viewport: { value: 'tablet820', isRotated: false } };
const desktop = { viewport: { value: 'desktop1280', isRotated: false } };

export const AExcerptDesktop: Story = {
	name: 'A Auszug · Desktop',
	args: { labelStyle: 'excerpt' },
	globals: desktop
};
export const AExcerptTablet: Story = {
	name: 'A Auszug · Tablet',
	args: { labelStyle: 'excerpt' },
	globals: tablet
};
export const AExcerptPhone: Story = {
	name: 'A Auszug · Phone',
	args: { labelStyle: 'excerpt' },
	globals: phone
};
export const BNumberDesktop: Story = {
	name: 'B Nummer · Desktop',
	args: { labelStyle: 'number' },
	globals: desktop
};
export const BNumberTablet: Story = {
	name: 'B Nummer · Tablet',
	args: { labelStyle: 'number' },
	globals: tablet
};
export const BNumberPhone: Story = {
	name: 'B Nummer · Phone',
	args: { labelStyle: 'number' },
	globals: phone
};
export const CCompactDesktop: Story = {
	name: 'C Kompakt · Desktop',
	args: { labelStyle: 'compact' },
	globals: desktop
};
export const CCompactTablet: Story = {
	name: 'C Kompakt · Tablet',
	args: { labelStyle: 'compact' },
	globals: tablet
};
export const CCompactPhone: Story = {
	name: 'C Kompakt · Phone',
	args: { labelStyle: 'compact' },
	globals: phone
};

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
		labelStyle: 'excerpt',
		onOpen: fn()
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const first = await canvas.findByRole('button', { name: /^Thread 1:/ });
		await userEvent.click(first);
		await expect(args.onOpen).toHaveBeenCalledWith(
			'root-1',
			expect.anything()
		);
		const more = canvas.getByRole('button', { name: /weitere Threads/ });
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
