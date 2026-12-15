/**
 * FE#2843 — the side panels follow the newest message like the main chat
 * (`useTimelineFollow`): a reader at the end is carried along, a reader in
 * the history stays there, and the reader's own sent message always comes
 * into view. Real layout, real scrolling: the play functions drive the
 * timeline the way a two-finger swipe does and assert on `scrollTop`.
 *
 * The two buttons above the panel stand in for the network: "Ich sende"
 * appends the reader's own message (what the composer's send does once the
 * server echoes it), "Antwort kommt" appends the supervisor's reply.
 */
import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { useTranslation } from 'react-i18next';
import { SidePanel, type SidePanelVariant } from './SidePanel';
import { PanelHeader } from './PanelHeader';
import { MessageTimeline } from '../session/MessageTimeline';
import { MessageSubmitInterfaceComponent } from '../messageSubmitInterface/messageSubmitInterfaceComponent';
import { mockE2eeParams } from '../message/MessageItemComponent.mocks';
import { phone390Globals } from '../message/messageStoryShell';
import { ChatStageProviders } from './__storybook__/ChatStageProviders';
import type { MessageItem } from '../message/MessageItemComponent';
import {
	CLIENT_MATRIX_ID,
	isCounsellorMessage,
	SUPERVISION_ROOM_ID,
	SUPERVISOR_NAME,
	supervisionMessages
} from './__storybook__/chatStageFixtures';
import '../message/message.styles.scss';
import '../messageSubmitInterface/messageSubmitInterface.styles.scss';
import '../session/session.styles.scss';
import './sidePanel.styles.scss';

const noop = () => {};

const STANDING_REASON = {
	title: 'Grund',
	text: 'Standard-Supervision (von der Beratungsstelle eingerichtet)'
};

const template = () => {
	const base = supervisionMessages();
	return {
		own: base.find((m) => isCounsellorMessage(m.userId))!,
		other: base.find((m) => !isCounsellorMessage(m.userId))!
	};
};

const clone = (from: MessageItem, id: string, text: string): MessageItem => ({
	...from,
	_id: id,
	message: text,
	messageDate: { str: '', date: null } as MessageItem['messageDate']
});

const history = (): MessageItem[] => {
	const { own, other } = template();
	return [
		...supervisionMessages(),
		...Array.from({ length: 10 }, (_, i) =>
			clone(
				i % 2 ? own : other,
				`$history-${i}`,
				`Ältere Nachricht ${i + 1}: wie gehen wir mit den Mahnbescheiden um, wenn sie wieder ausweicht?`
			)
		)
	];
};

function FollowRoom({
	variant,
	width,
	height
}: {
	variant: SidePanelVariant;
	width: number;
	height: number;
}) {
	const { t } = useTranslation();
	const [messages, setMessages] = useState<MessageItem[]>(history);
	const append = (own: boolean) =>
		setMessages((current) => {
			const { own: mine, other } = template();
			const n = current.length + 1;
			return [
				...current,
				clone(
					own ? mine : other,
					`$new-${n}`,
					own
						? `Meine neue Nachricht ${n}`
						: `Antwort von ${SUPERVISOR_NAME} ${n}`
				)
			];
		});
	return (
		<ChatStageProviders>
			<div style={{ display: 'flex', gap: 8, padding: 8 }}>
				<button
					type="button"
					data-cy="story-send-own"
					onClick={() => append(true)}
				>
					Ich sende
				</button>
				<button
					type="button"
					data-cy="story-receive"
					onClick={() => append(false)}
				>
					Antwort kommt
				</button>
			</div>
			<div style={{ width, height, display: 'flex' }}>
				<SidePanel
					variant={variant}
					label="Supervision"
					data-cy="follow-side-panel"
					header={
						<PanelHeader
							kind="supervision"
							title={t('supervision.panel.title')}
							name={SUPERVISOR_NAME}
							kindDetails={STANDING_REASON}
							onClose={noop}
						/>
					}
					timeline={
						<MessageTimeline
							messages={messages}
							renderMode="main"
							threadsEnabled={false}
							clientName={SUPERVISOR_NAME}
							askerMatrixUserIdFor={() => CLIENT_MATRIX_ID}
							isMyMessage={isCounsellorMessage}
							handleDecryptionErrors={noop}
							handleDecryptionSuccess={noop}
							e2eeParams={mockE2eeParams()}
						/>
					}
					composer={
						<MessageSubmitInterfaceComponent
							placeholder={t(
								'supervision.panel.composer.placeholder',
								{ name: SUPERVISOR_NAME }
							)}
							targetRoomId={SUPERVISION_ROOM_ID}
							hideSupervisorAudience
							onSendButton={noop}
							isTyping={noop}
							language="de"
						/>
					}
				/>
			</div>
		</ChatStageProviders>
	);
}

const meta = {
	title: 'Components/Session/SidePanel/Follow newest message',
	component: SidePanel,
	parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const gapOf = (node: HTMLElement) =>
	node.scrollHeight - node.scrollTop - node.clientHeight;

/** A swipe: move the timeline, let the browser fire `scroll`. */
const swipeTo = async (node: HTMLElement, top: number) => {
	node.scrollTop = top;
	await new Promise((resolve) => setTimeout(resolve, 120));
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 700));

const playFollow = async ({
	canvasElement
}: {
	canvasElement: HTMLElement;
}) => {
	const timeline = await waitFor(() => {
		const node = canvasElement.querySelector<HTMLElement>(
			'[data-cy="side-panel-timeline"]'
		);
		expect(node).not.toBeNull();
		expect(node!.scrollHeight).toBeGreaterThan(node!.clientHeight);
		return node!;
	});
	const send = canvasElement.querySelector<HTMLElement>(
		'[data-cy="story-send-own"]'
	)!;
	const receive = canvasElement.querySelector<HTMLElement>(
		'[data-cy="story-receive"]'
	)!;

	// Opens at the newest message.
	await waitFor(() => expect(gapOf(timeline)).toBeLessThanOrEqual(1));

	// No banner between the pennant and the timeline.
	await expect(
		canvasElement.querySelector('[data-cy="side-panel-banner"]')
	).toBeNull();

	// Reader in the history: a reply arrives, the reader stays.
	await swipeTo(timeline, 0);
	await userEvent.click(receive);
	await settle();
	await expect(timeline.scrollTop).toBe(0);

	// The reader sends from the history: their message comes into view.
	await userEvent.click(send);
	await waitFor(() => expect(gapOf(timeline)).toBeLessThanOrEqual(1));
	const last = Array.from(
		timeline.querySelectorAll<HTMLElement>('.messageItem')
	).pop()!;
	await expect(last.classList.contains('messageItem--right')).toBe(true);
	await expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
		timeline.getBoundingClientRect().bottom
	);

	// A small swipe up from the end is respected — no snap back.
	const nearEnd = timeline.scrollTop - 40;
	await swipeTo(timeline, nearEnd);
	await userEvent.click(receive);
	await settle();
	await expect(Math.round(timeline.scrollTop)).toBe(Math.round(nearEnd));

	// Back at the end, the next reply is followed.
	await swipeTo(timeline, timeline.scrollHeight);
	await userEvent.click(receive);
	await waitFor(() => expect(gapOf(timeline)).toBeLessThanOrEqual(1));
};

export const Tablet: Story = {
	name: 'Tablet 820 — follows own message, never pulls out of history',
	args: { header: null, label: 'Supervision' },
	render: () => <FollowRoom variant="card" width={820} height={1000} />,
	play: playFollow
};

export const Phone390: Story = {
	name: 'Phone 390 — follows own message, never pulls out of history',
	globals: phone390Globals,
	args: { header: null, label: 'Supervision' },
	render: () => <FollowRoom variant="fullscreen" width={390} height={760} />,
	play: playFollow
};
