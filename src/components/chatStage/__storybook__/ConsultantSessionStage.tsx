/**
 * `ConsultantSessionStage` — the wired view as a story composition
 * (inventory §3.4, feedback "Storybook-first = the wired view").
 *
 * Real organisms only: `SessionsListToolbar` + `SessionListItemComponent`
 * rows + `ResizableHandle` (list column and, T2, the panel edge),
 * `SessionHeaderComponent`, `MessageTimeline`, `MessageSubmitInterfaceComponent`
 * (main chat), `SidePanel` (secondary), `ChannelSwitcherFab` and, on the
 * phone, the app's `NavigationBar` (T10). Layout decisions come from
 * `resolveStageLayout` / `clampPanelWidth`; nothing here paints bubbles or
 * composers.
 */
import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SessionsListToolbar } from '../../sessionsList/SessionsListToolbar';
import { ResizableHandle } from '../../sessionsList/ResizableHandle';
import { SessionListItemComponent } from '../../sessionsListItem/SessionListItemComponent';
import { SessionHeaderComponent } from '../../sessionHeader/SessionHeaderComponent';
import { MessageTimeline } from '../../session/MessageTimeline';
import { EncryptionBanner } from '../../session/EncryptionBanner';
import { productionToolbarProps } from '../../sessionsList/__storybook__/productionToolbarProps';
import {
	isComposerBusy,
	BOTTOM_TOLERANCE_PX,
	isTimelineAtBottom,
	shouldFollowNewMessage
} from '../../messageSubmitInterface/timelineFollow';
import { MessageSubmitInterfaceComponent } from '../../messageSubmitInterface/messageSubmitInterfaceComponent';
import { focusSessionChromeOnPointerDown } from '../../session/focusSessionChrome';
import { mockE2eeParams } from '../../message/MessageItemComponent.mocks';
import type { StackParticipant } from '../../message/participantStack';
import { NavigationBar } from '../../app/NavigationBar';
import { RouterConfigConsultant } from '../../app/RouterConfig';
import {
	NavigationStoryProviders,
	storybookSettings
} from '../../app/navigationStoryHelpers';
import { config } from '../../../resources/scripts/config';
import { SidePanel, InfoBanner } from '../SidePanel';
import { teamCopy } from '../teamChannelCopy';
import { TeamPanelBanner } from '../TeamPanelBanner';
import { resolveTeamPanelNotice } from '../teamPanelState';
import { appendTeamArchivedNotice } from '../../session/sessionHelpers';

import { PanelHeader } from '../PanelHeader';
import { PanelCallActions } from '../PanelCallActions';
import { ChannelSwitcherFab } from '../ChannelSwitcherFab';
import {
	resolveChannelLabel,
	type ChannelLabelMode,
	type SecondaryChannel
} from '../channelSwitcherState';
import {
	clampPanelWidth,
	readPanelWidth,
	resolveStageLayout,
	STAGE_LAYOUT,
	writePanelWidth
} from '../stageLayout';
import { useDockedComposerOffset } from '../useDockedComposerOffset';
import { useViewportWidth } from '../useViewportWidth';
import {
	computeThreadSummaries,
	formatThreadEntryPreview
} from '../../../utils/threadSummaries';
import { toMessagePreviewText } from '../../../utils/messagePreviewText';
import { useComposerFocus } from '../useComposerFocus';
import {
	ChatStageProviders,
	ListRowSession,
	seedStageMatrixRegistry
} from './ChatStageProviders';
import {
	CLIENT_MATRIX_ID,
	CLIENT_NAME,
	CLIENT_ROOM_ID,
	COUNSELLOR_MATRIX_ID,
	COUNSELLOR_NAME,
	isCounsellorMessage,
	arrivingClientMessage,
	mainChatMessages,
	SESSION_ID,
	STAGE_AGENCY,
	stageListItems,
	stageSession,
	SUPERVISION_ROOM_ID,
	SUPERVISOR_MATRIX_ID,
	SUPERVISOR_NAME,
	supervisionMessages,
	supervisionSystemNotice,
	TEAM_MATE_A_MATRIX_ID,
	TEAM_MATE_A_NAME,
	TEAM_MATE_B_MATRIX_ID,
	TEAM_MATE_B_NAME,
	TEAM_ROOM_ID,
	teamMessages,
	teamSystemNotice,
	THREAD_ROOT_ID,
	threadMessages,
	YAK_ROOM_ID
} from './chatStageFixtures';
import '../../sessionsList/sessionsList.styles.scss';
import '../../sessionsListItem/sessionsListItem.styles.scss';
import '../../sessionHeader/sessionHeader.styles.scss';
import '../../message/message.styles.scss';
import '../../messageSubmitInterface/messageSubmitInterface.styles.scss';
import '../../session/session.styles.scss';
import '../../app/authenticatedApp.styles.scss';
import '../../app/navigation.styles.scss';
import '../sidePanel.styles.scss';
import '../channelSwitcherFab.styles.scss';
import '../chatStage.styles.scss';

/** The stage's second scroll to the newest message after mount. */
export const MOUNT_SETTLE_MS = 400;

export type StagePanel = 'supervision' | 'team' | 'thread' | null;

export interface ConsultantSessionStageProps {
	/** Which side room occupies the panel (desktop) / the screen (phone). */
	panel?: StagePanel;
	/** Inside the chat card (Frank's choice) or a second card. */
	panelVariant?: 'inside' | 'card';
	/** D10: the list column snaps to the icon rail when a panel opens (default; story (c) shows the expanded list for comparison). */
	snapList?: boolean;
	listWidth?: number;
	panelWidth?: number;
	/** Secondary channels that exist (the FAB offers the ones not on screen). */
	openThreads?: number;
	supervisionUnread?: number;
	threadUnread?: number;
	labelMode?: ChannelLabelMode;
	/** Force the phone layout; `undefined` follows the viewport. */
	phone?: 'main' | 'secondary';
	/** Show the reason banner in the supervision room. */
	withReason?: boolean;
	/**
	 * The Teamberatung room exists for this session (FE#514 / ADR-016).
	 * Off by default so every existing story keeps its exact two channels.
	 */
	withTeam?: boolean;
	/**
	 * The open conversation's counselling centre name (default: the short
	 * fixture name). A long one shows how the line shortens.
	 */
	agencyName?: string;
	teamUnread?: number;
	/** An existing but still empty team room — the "start it" state. */
	teamEmpty?: boolean;
	/**
	 * The team room was archived when the enquiry was accepted (ADR-016):
	 * read-only, "Archiviert" in the header and a notice with the date.
	 */
	teamArchived?: boolean;
	fabDefaultOpen?: boolean;
	/** T1: hide the FAB while a panel is open (its header offers the channels). */
	fabHidden?: boolean;
	/** Calls the tenant allows in the supervision side room. */
	supervisionCalls?: 'both' | 'audio' | 'video' | 'off';
	/** Nobody else in the side room — the call controls grey out (never hide). */
	supervisionAlone?: boolean;
	/**
	 * T41: client messages that drop in one after another while the story is
	 * open, so the follow-vs-arrow rule can be watched instead of described.
	 */
	arrivals?: string[];
	/**
	 * A chat without a composer (read-only, archived). The FAB docks to the
	 * pane's bottom-right corner (Frank 2026-11-30, *10).
	 */
	withoutComposer?: boolean;
}

/** Story archive date of the team room (ADR-016: archived on accept). */
const TEAM_ARCHIVE_DATE = '2026-11-24T07:49:25';
const noop = () => {};
const handlers = {
	handleDecryptionErrors: noop,
	handleDecryptionSuccess: noop,
	e2eeParams: mockE2eeParams()
};

/** The three people on stage, as the avatar stacks see them. */
const clientParticipant: StackParticipant = {
	userId: CLIENT_MATRIX_ID,
	username: 'sonnenblume_47',
	displayName: CLIENT_NAME,
	isAsker: true
};
const counsellorParticipant: StackParticipant = {
	userId: COUNSELLOR_MATRIX_ID,
	isCounsellor: true,
	username: 'mona.s@oriso.invalid',
	displayName: COUNSELLOR_NAME,
	firstName: 'Mona',
	lastName: 'Sommer'
};
const teamMateAParticipant: StackParticipant = {
	userId: TEAM_MATE_A_MATRIX_ID,
	isCounsellor: true,
	username: 'jonas.k',
	displayName: TEAM_MATE_A_NAME
};
const teamMateBParticipant: StackParticipant = {
	userId: TEAM_MATE_B_MATRIX_ID,
	isCounsellor: true,
	username: 'aylin.d',
	displayName: TEAM_MATE_B_NAME
};
const supervisorParticipant: StackParticipant = {
	userId: SUPERVISOR_MATRIX_ID,
	isCounsellor: true,
	username: 'bettina.b@oriso.invalid',
	displayName: SUPERVISOR_NAME,
	firstName: 'Bettina',
	lastName: 'Berg'
};

/** T21: the thread entry's "N replies" + "Author: last reply…" from the real summary code. */
const threadEntrySummary = (threadReplies: number) => {
	const root = mainChatMessages().find((m) => m._id === THREAD_ROOT_ID)!;
	const summary = computeThreadSummaries([
		root,
		...threadMessages().slice(0, threadReplies)
	]).get(THREAD_ROOT_ID)!;
	return {
		replyCount: summary.replyCount,
		lastReplyText: formatThreadEntryPreview(summary)
	};
};

/** T20: the newest message of a channel — orders the menu, feeds the preview. */
const lastMessageOf = (messages: ReturnType<typeof threadMessages>) => {
	const last = messages[messages.length - 1];
	return {
		author: last.displayName,
		text: toMessagePreviewText(last.message),
		ts: Number(last.messageTime)
	};
};

const threadRoot = () =>
	mainChatMessages().find((m) => m._id === THREAD_ROOT_ID)!;

const threadRootExcerpt = () => `${threadRoot().message.slice(0, 28)}…`;

function ListColumn({ width, rail }: { width: number; rail: boolean }) {
	const { t } = useTranslation();
	const [search, setSearch] = useState('');
	const items = stageListItems();
	const activeIndex = items.findIndex(
		(item) => item.session?.id === SESSION_ID
	);
	return (
		<div
			className={`chatStage__list sessionsList__wrapper${
				rail ? ' sessionsList__wrapper--iconOnly' : ''
			}`}
			style={{ width }}
			data-cy="stage-list"
			data-list-mode={rail ? 'rail' : 'expanded'}
		>
			<div className="sessionsList__innerWrapper">
				<SessionsListToolbar
					translate={t}
					searchValue={search}
					onSearchChange={setSearch}
					activeChip={null}
					onChipToggle={noop}
					showConsultantActions
					showCreateGroupChatAction
					showSupervisionChip
					{...productionToolbarProps}
					createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
					archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
					archiveTabActive={false}
					createGroupChatActive={false}
				/>
				<div className="sessionsList__scrollArea">
					<div
						className="sessionsList__scrollContainer sessionsList__scrollContainer--hasToolbar"
						role="list"
						aria-label="Conversations"
					>
						{items.map((item, index) => (
							<ListRowSession key={item.session!.id} item={item}>
								<SessionListItemComponent
									defaultLanguage="de"
									handleKeyDownLisItemContent={noop}
									index={index}
									isBeforeActive={index === activeIndex - 1}
									isAfterActive={index === activeIndex + 1}
									grouped
									isGroupStart={
										index === 0 || index === activeIndex + 1
									}
									isGroupEnd={
										index === items.length - 1 ||
										index === activeIndex - 1
									}
								/>
							</ListRowSession>
						))}
					</div>
				</div>
			</div>
			<ResizableHandle
				currentWidth={width}
				onResize={noop}
				maxWidth={500}
				data-cy="stage-list-handle"
			/>
		</div>
	);
}

function MainChat({
	fab,
	threadReplies,
	hideFabWhileComposing = false,
	compactComposer = false,
	flushComposer = false,
	arrivals,
	onBack,
	withoutComposer = false
}: {
	fab?: React.ReactNode;
	/** No composer: read-only or archived chat. */
	withoutComposer?: boolean;
	threadReplies: number;
	/**
	 * T41: message bodies that drop into the room one after another while
	 * the story is open. The rule that decides what happens to the view is
	 * the app's own (`shouldFollowNewMessage`): a reader who is only
	 * watching is carried to the newest message, a reader who is writing
	 * keeps their place and the composer's arrow lights up with the count.
	 */
	arrivals?: string[];
	/** T35: dual mode — the composer rests at one line. */
	compactComposer?: boolean;
	/** T40: dual mode inside the card — no outer frame, bottom-left corner = card. */
	flushComposer?: boolean;
	/** Phone: the FAB steps back while the composer has focus (T10). */
	hideFabWhileComposing?: boolean;
	/** Phone: the composer's back arrow leaves the chat (T16). */
	onBack?: () => void;
}) {
	// D7/D8: on the phone the composer carries the back arrow, so the
	// header renders none; the call buttons move into the kebab menu.
	const phoneHeader = onBack !== undefined;
	const { t } = useTranslation();
	const paneRef = useRef<HTMLDivElement | null>(null);
	const [initialScrollReady, setInitialScrollReady] = useState(false);
	const fabOffset = useDockedComposerOffset(paneRef);
	const composing = useComposerFocus(paneRef);
	// The app opens a conversation at its newest message.
	useEffect(() => {
		const toBottom = () => {
			const content =
				paneRef.current?.querySelector<HTMLElement>(
					'.session__content'
				);
			if (content) {
				content.scrollTop = content.scrollHeight;
			}
		};
		toBottom();
		// Rows animate in and the editor mounts late; settle, then scroll again.
		const timer = window.setTimeout(() => {
			toBottom();
			setInitialScrollReady(true);
		}, MOUNT_SETTLE_MS);
		return () => window.clearTimeout(timer);
	}, []);
	// Like the app: a bar appearing in the header (the 1:1 appointment) shrinks
	// the timeline without a scroll event; a reader at the end stays there.
	useEffect(() => {
		const content =
			paneRef.current?.querySelector<HTMLElement>('.session__content');
		if (!content) {
			return undefined;
		}
		let previousHeight = content.clientHeight;
		const observer = new ResizeObserver(() => {
			const shrunkBy = previousHeight - content.clientHeight;
			previousHeight = content.clientHeight;
			const gap =
				content.scrollHeight - content.scrollTop - content.clientHeight;
			if (shrunkBy > 0 && gap - shrunkBy <= BOTTOM_TOLERANCE_PX) {
				content.scrollTop = content.scrollHeight;
			}
		});
		observer.observe(content);
		return () => observer.disconnect();
	}, []);

	const [arrived, setArrived] = useState<ReturnType<typeof mainChatMessages>>(
		[]
	);
	const [unread, setUnread] = useState(0);
	/**
	 * One click = one message from the client. A timer would race the
	 * reader's own typing (and did, in CI); the button makes both stories
	 * deterministic and lets a human try the rule by hand.
	 */
	const deliverNext = useCallback(() => {
		const index = arrived.length;
		const body = arrivals?.[index];
		if (body === undefined) {
			return;
		}
		const content =
			paneRef.current?.querySelector<HTMLElement>('.session__content');
		// Measured BEFORE the row is appended — afterwards every timeline is
		// "scrolled up" by the height of the new message.
		const atBottom = content
			? isTimelineAtBottom({
					scrollTop: content.scrollTop,
					scrollHeight: content.scrollHeight,
					clientHeight: content.clientHeight
				})
			: true;
		const composing = isComposerBusy(
			paneRef.current?.querySelector('.textarea__wrapper-send-message') ??
				null,
			document.activeElement
		);
		const minutes = String(10 + index).padStart(2, '0');
		setArrived((rows) => [
			...rows,
			arrivingClientMessage(index, body, `09:${minutes}`)
		]);
		if (
			shouldFollowNewMessage({
				isOwnMessage: false,
				atBottom,
				isComposing: composing
			})
		) {
			// The row animates in, so its final height arrives after the
			// first frame — settle, then land on the end again (the same
			// two-step the initial scroll above uses).
			const land = () => {
				if (content) {
					content.scrollTop = content.scrollHeight;
				}
			};
			window.requestAnimationFrame(land);
			window.setTimeout(land, 350);
		} else {
			setUnread((count) => count + 1);
		}
	}, [arrivals, arrived.length]);

	const messages = useMemo(
		() => [...mainChatMessages(), ...arrived],
		[arrived]
	);

	return (
		<div
			className="chatStage__mainPane"
			ref={paneRef}
			data-cy="stage-main"
			data-scroll-ready={initialScrollReady}
		>
			{arrivals && arrivals.length > 0 && (
				<button
					type="button"
					data-cy="stage-deliver-next"
					onClick={deliverNext}
					style={{
						position: 'absolute',
						top: 8,
						right: 8,
						zIndex: 20,
						padding: '4px 10px',
						borderRadius: 999,
						border: '1px solid var(--m3-outline-variant, #c4c7c8)',
						background: 'var(--m3-surface-container-low, #f6f3f3)',
						font: 'inherit',
						fontSize: 12,
						cursor: 'pointer'
					}}
				>
					Nachricht eintreffen lassen
				</button>
			)}
			<div>
				<SessionHeaderComponent
					bannedUsers={[]}
					hideBackButton={phoneHeader}
					callsInMenu={phoneHeader}
				/>
			</div>
			<div className="session__content" id="session-scroll-container">
				{/* Same frame as `SessionItemComponent`: E2EE banner first. */}
				<div className="session__gameChromeFadeTarget">
					<EncryptionBanner />
				</div>
				<MessageTimeline
					messages={messages}
					renderMode="main"
					clientName={CLIENT_NAME}
					askerMatrixUserIdFor={() => CLIENT_MATRIX_ID}
					isMyMessage={isCounsellorMessage}
					threadsEnabled
					threadSummaryFor={(id) =>
						id === THREAD_ROOT_ID && threadReplies > 0
							? threadEntrySummary(threadReplies)
							: undefined
					}
					onOpenThread={noop}
					{...handlers}
				/>
			</div>
			{!withoutComposer && (
				<MessageSubmitInterfaceComponent
					placeholder={t(
						'enquiry.write.input.placeholder.consultant'
					)}
					hideSupervisorAudience
					mobileUnreadCount={unread}
					onMobileNavigateBottom={() => {
						const content =
							paneRef.current?.querySelector<HTMLElement>(
								'.session__content'
							);
						if (content) {
							content.scrollTop = content.scrollHeight;
						}
						setUnread(0);
					}}
					compactHeight={compactComposer}
					flushCorner={flushComposer ? 'bottom-left' : undefined}
					onSendButton={noop}
					isTyping={noop}
					language="de"
					onMobileNavigateBack={onBack}
				/>
			)}
			{React.isValidElement(fab)
				? React.cloneElement(fab as React.ReactElement<any>, {
						bottomOffset: fabOffset,
						// Only override the element's own `fabHidden` while
						// composing; the desktop FAB manages it itself (T1).
						...(hideFabWhileComposing && composing
							? { fabHidden: true }
							: {})
					})
				: fab}
		</div>
	);
}

interface RoomProps {
	variant: 'inside' | 'card' | 'fullscreen';
	onBack?: () => void;
	onClose?: () => void;
	switcher?: React.ReactElement<{ bottomOffset?: number }>;
	/** All secondary channels, listed under the header's channel icon (T1/T15). */
	channels: SecondaryChannel[];
	activeChannelId: string;
	onSelectChannel: (channelId: string) => void;
	/** Review v6: the channel was picked from the FAB — the header takes focus. */
	focusChannelButton?: boolean;
	/** T35: desktop dual mode — the room's composer rests at one line. */
	compactComposer?: boolean;
	/** T40: inside the chat card — no outer frame, bottom-right corner = card. */
	flushComposer?: boolean;
	/** The side room's own audio/video call controls. */
	callActions?: React.ReactNode;
}

function SupervisionRoom({
	variant,
	unread,
	withReason,
	onBack,
	onClose,
	switcher,
	channels,
	activeChannelId,
	onSelectChannel,
	focusChannelButton,
	compactComposer = false,
	flushComposer = false,
	callActions
}: RoomProps & { unread: number; withReason: boolean }) {
	const { t } = useTranslation();
	// T7: the system notice opens the side room (frontend-rendered for now).
	const messages = useMemo(
		() => [
			supervisionSystemNotice(
				t('supervision.panel.title'),
				t('supervision.panel.systemNotice', { name: SUPERVISOR_NAME })
			),
			...supervisionMessages()
		],
		[t]
	);
	return (
		<SidePanel
			variant={variant}
			className={`chatStage__panel--${variant}`}
			label={t('chatStage.panel.region', {
				title: t('supervision.panel.title')
			})}
			data-cy="stage-panel"
			header={
				<PanelHeader
					kind="supervision"
					title={t('supervision.panel.title')}
					name={SUPERVISOR_NAME}
					participants={[
						counsellorParticipant,
						supervisorParticipant
					]}
					unreadCount={unread}
					actions={callActions}
					channels={channels}
					activeChannelId={activeChannelId}
					onSelectChannel={onSelectChannel}
					autoFocusChannelButton={focusChannelButton}
					onBack={onBack}
					hideBackButton={onBack !== undefined}
					onClose={onBack ? undefined : onClose}
				/>
			}
			banner={
				withReason ? (
					<InfoBanner
						title="Supervisionsgrund"
						text="Wiederholte Vermeidung beim Thema Mahnbescheide; Fallbesprechung zur Gesprächsführung."
					/>
				) : undefined
			}
			timeline={
				<MessageTimeline
					messages={messages}
					renderMode="main"
					threadsEnabled={false}
					clientName={SUPERVISOR_NAME}
					askerMatrixUserIdFor={() => CLIENT_MATRIX_ID}
					isMyMessage={isCounsellorMessage}
					{...handlers}
				/>
			}
			composer={
				<MessageSubmitInterfaceComponent
					placeholder={t('supervision.panel.composer.placeholder', {
						name: SUPERVISOR_NAME
					})}
					targetRoomId={SUPERVISION_ROOM_ID}
					hideSupervisorAudience
					compactHeight={compactComposer}
					autoFocusEditor={!focusChannelButton}
					flushCorner={flushComposer ? 'bottom-right' : undefined}
					accent="supervision"
					onSendButton={noop}
					isTyping={noop}
					language="de"
					onMobileNavigateBack={onBack}
				/>
			}
			switcher={switcher}
		/>
	);
}

/**
 * The Teamberatung room — the SAME `SidePanel` organism as the supervision
 * one, one to one (Frank, 09.09.). What differs: the word, the room, the
 * avatar stack (colleagues, no client) and the accent.
 */
function TeamRoom({
	variant,
	onBack,
	onClose,
	switcher,
	channels,
	activeChannelId,
	onSelectChannel,
	focusChannelButton,
	unread = 0,
	empty = false,
	archived = false,
	compactComposer = false,
	flushComposer = false
}: RoomProps & { unread?: number; empty?: boolean; archived?: boolean }) {
	const { t } = useTranslation();
	const copy = teamCopy(t);
	const title = copy('chatStage.panel.team.title');
	const messages = useMemo(
		() =>
			empty
				? [
						teamSystemNotice(
							title,
							copy('chatStage.panel.team.systemNotice')
						)
					]
				: archived
					? // Same helper as the app: the room ends with the
						// platform info card (Frank, 01.12.).
						appendTeamArchivedNotice(
							[
								teamSystemNotice(
									title,
									copy('chatStage.panel.team.systemNotice')
								),
								...teamMessages()
							],
							{
								roomId: TEAM_ROOM_ID,
								archiveDate: TEAM_ARCHIVE_DATE
							}
						)
					: [
							teamSystemNotice(
								title,
								copy('chatStage.panel.team.systemNotice')
							),
							...teamMessages()
						],
		// `copy` is rebuilt each render from `t` (stable per locale).
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[t, empty, archived, title]
	);
	return (
		<SidePanel
			variant={variant}
			className={`chatStage__panel--${variant}`}
			label={t('chatStage.panel.region', { title })}
			data-cy="stage-panel"
			header={
				<PanelHeader
					kind="team"
					title={title}
					// Same as the app: "Teamberatung" is the heading, the
					// case it is about the second line (Frank, 01.12.).
					name={title}
					subtitle={CLIENT_NAME}
					chip={copy('chatStage.panel.team.onlyMarker')}
					statusChip={
						archived ? t('teamDiscussion.archivedChip') : undefined
					}
					// ADR-002 in reverse: these colleagues are SILENT in the
					// session room and named here. The client is absent.
					participants={[
						counsellorParticipant,
						teamMateAParticipant,
						teamMateBParticipant
					]}
					unreadCount={unread}
					channels={channels}
					activeChannelId={activeChannelId}
					onSelectChannel={onSelectChannel}
					autoFocusChannelButton={focusChannelButton}
					onBack={onBack}
					hideBackButton={onBack !== undefined}
					onClose={onBack ? undefined : onClose}
				/>
			}
			banner={
				<TeamPanelBanner
					notice={resolveTeamPanelNotice({
						status: archived ? 'ARCHIVED' : 'OPEN',
						// The system notice alone does not count as a message.
						hasMessages: !empty
					})}
					archiveDate={archived ? TEAM_ARCHIVE_DATE : undefined}
				/>
			}
			timeline={
				<MessageTimeline
					messages={messages}
					renderMode="main"
					threadsEnabled={false}
					clientName={CLIENT_NAME}
					askerMatrixUserIdFor={() => CLIENT_MATRIX_ID}
					isMyMessage={isCounsellorMessage}
					{...handlers}
				/>
			}
			composer={
				// Archived: read-only like the app — no composer.
				archived ? undefined : (
					<MessageSubmitInterfaceComponent
						placeholder={copy(
							'chatStage.panel.team.composer.placeholder'
						)}
						targetRoomId={TEAM_ROOM_ID}
						targetChannelKind="team"
						teamDiscussion
						hideSupervisorAudience
						compactHeight={compactComposer}
						flushCorner={flushComposer ? 'bottom-right' : undefined}
						accent="team"
						onSendButton={noop}
						isTyping={noop}
						language="de"
						onMobileNavigateBack={onBack}
					/>
				)
			}
			switcher={switcher}
		/>
	);
}

function ThreadRoom({
	variant,
	onBack,
	onClose,
	switcher,
	channels,
	activeChannelId,
	onSelectChannel,
	focusChannelButton,
	compactComposer = false,
	flushComposer = false
}: RoomProps) {
	const { t } = useTranslation();
	const threadId = activeChannelId || THREAD_ROOT_ID;
	const root = {
		...mainChatMessages().find((m) => m._id === THREAD_ROOT_ID)!,
		_id: threadId
	};
	const replies = threadMessages().map((message) => ({
		...message,
		threadRootEventId: threadId
	}));
	return (
		<SidePanel
			variant={variant}
			className={`chatStage__panel--${variant}`}
			label={t('chatStage.panel.region', {
				title: t('chatStage.panel.thread.title')
			})}
			data-cy="stage-panel"
			header={
				<PanelHeader
					kind="thread"
					title={t('chatStage.panel.thread.title')}
					name={CLIENT_NAME}
					participants={[clientParticipant, counsellorParticipant]}
					channels={channels}
					activeChannelId={activeChannelId}
					onSelectChannel={onSelectChannel}
					autoFocusChannelButton={focusChannelButton}
					onBack={onBack}
					hideBackButton={onBack !== undefined}
					onClose={onBack ? undefined : onClose}
				/>
			}
			timeline={
				<MessageTimeline
					messages={[root, ...replies]}
					renderMode="thread"
					threadsEnabled
					threadRootId={threadId}
					forceShow
					clientName={CLIENT_NAME}
					isMyMessage={isCounsellorMessage}
					{...handlers}
				/>
			}
			composer={
				<MessageSubmitInterfaceComponent
					placeholder={t('message.thread.placeholder')}
					threadRootId={threadId}
					compactHeight={compactComposer}
					autoFocusEditor={!focusChannelButton}
					flushCorner={flushComposer ? 'bottom-right' : undefined}
					onSendButton={noop}
					isTyping={noop}
					language="de"
					onMobileNavigateBack={onBack}
				/>
			}
			switcher={switcher}
		/>
	);
}

/** T10: the app's own bottom navigation under the phone stage. */
function PhoneBottomNav() {
	const routerConfig = useMemo(
		() => RouterConfigConsultant({ ...config, ...storybookSettings }),
		[]
	);
	return (
		<NavigationStoryProviders role="consultant">
			<div
				className="app__wrapper chatStage__bottomNav"
				data-cy="stage-bottom-nav"
			>
				<NavigationBar routerConfig={routerConfig} onLogout={noop} />
			</div>
		</NavigationStoryProviders>
	);
}

/** T2: the side panel's width — dragged, clamped, persisted. */
function usePanelWidth(initial: number, cardWidth: number) {
	const [width, setWidth] = useState(() => readPanelWidth(initial));
	const resize = useCallback(
		(requested: number) => {
			const next = clampPanelWidth(requested, cardWidth);
			setWidth(next);
			writePanelWidth(next);
		},
		[cardWidth]
	);
	return { width: clampPanelWidth(width, cardWidth), resize };
}

function DesktopPanelSlot({
	width,
	cardWidth,
	onResize,
	className,
	children
}: {
	width: number;
	cardWidth: number;
	onResize: (width: number) => void;
	className?: string;
	children: React.ReactNode;
}) {
	const { t } = useTranslation();
	return (
		<div
			className={['chatStage__panel', className]
				.filter(Boolean)
				.join(' ')}
			style={{ width }}
			data-cy="stage-panel-slot"
		>
			<ResizableHandle
				anchor="start"
				snapping={false}
				currentWidth={width}
				onResize={onResize}
				minWidth={STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH}
				maxWidth={Math.max(
					STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH,
					cardWidth - STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH
				)}
				ariaLabel={t('supervision.panel.stage.divider')}
				className="chatStage__panelHandle"
				data-cy="stage-panel-handle"
			/>
			{children}
		</div>
	);
}

/** T15: a channel id from the menu → the panel that shows it. */
export const panelForChannel = (channelId: string): StagePanel => {
	switch (channelId) {
		case 'supervision':
			return 'supervision';
		case 'team':
			return 'team';
		default:
			return 'thread';
	}
};

export function ConsultantSessionStage({
	panel: initialPanel = 'supervision',
	panelVariant = 'inside',
	snapList = true,
	listWidth = 420,
	panelWidth = 400,
	openThreads = 0,
	supervisionUnread = 0,
	threadUnread = 0,
	labelMode = 'person',
	phone: initialPhone,
	withReason = false,
	withTeam = false,
	teamUnread = 0,
	teamEmpty = false,
	teamArchived = false,
	fabDefaultOpen = false,
	fabHidden = true,
	supervisionCalls = 'both',
	supervisionAlone = false,
	arrivals,
	withoutComposer = false,
	agencyName
}: ConsultantSessionStageProps) {
	const { t } = useTranslation();
	const viewportWidth = useViewportWidth();
	const stageAgency = useMemo(
		() =>
			agencyName ? { ...STAGE_AGENCY, name: agencyName } : STAGE_AGENCY,
		[agencyName]
	);
	const providerData = useMemo(
		() => ({
			activeSession: stageSession(stageAgency),
			sessions: stageListItems(stageAgency)
		}),
		[stageAgency]
	);
	// T15: the stage switches its side room when a channel is picked — from
	// the panel header's menu, the FAB or the phone's back switcher.
	const [panel, setPanel] = useState<StagePanel>(initialPanel);
	const [selectedThreadId, setSelectedThreadId] = useState(THREAD_ROOT_ID);
	const [phone, setPhone] = useState(initialPhone);
	// Review v6: a pick from the FAB hands focus to the panel header's
	// channel button (the FAB is gone once the panel is open).
	const [focusHeader, setFocusHeader] = useState(false);
	useEffect(() => setPanel(initialPanel), [initialPanel]);
	useEffect(() => setPhone(initialPhone), [initialPhone]);
	const selectChannel = useCallback(
		(channelId: string, source: 'fab' | 'header' = 'header') => {
			setFocusHeader(source === 'fab');
			if (channelId !== 'supervision') {
				setSelectedThreadId(channelId);
			}
			setPanel(panelForChannel(channelId));
			setPhone((view) => (view === undefined ? view : 'secondary'));
		},
		[]
	);
	const selectFromHeader = useCallback(
		(channelId: string) => selectChannel(channelId, 'header'),
		[selectChannel]
	);
	const selectFromFab = useCallback(
		(channelId: string) => selectChannel(channelId, 'fab'),
		[selectChannel]
	);
	const backToMain = useCallback(
		() => setPhone((view) => (view === undefined ? view : 'main')),
		[]
	);
	const closePanel = useCallback(() => {
		setFocusHeader(false);
		setPanel(null);
	}, []);
	useEffect(() => {
		seedStageMatrixRegistry({
			[CLIENT_ROOM_ID]: 0,
			[YAK_ROOM_ID]: 2
		});
	}, []);

	const layout = resolveStageLayout({
		viewportWidth: phone ? 390 : viewportWidth,
		listWidth,
		panelWidth,
		panelOpen: panel !== null
	});
	const single = phone !== undefined || layout.mode === 'single';
	const rail = snapList
		? layout.listMode === 'rail'
		: listWidth <= STAGE_LAYOUT.RAIL_WIDTH;
	const effectiveListWidth = snapList ? layout.listWidth : listWidth;
	const cardWidth = Math.max(
		0,
		viewportWidth - effectiveListWidth - 2 * STAGE_LAYOUT.CARD_MARGIN
	);
	const dragged = usePanelWidth(
		snapList ? layout.panelWidth : Math.max(panelWidth, 0),
		cardWidth
	);

	// The side room uses the same `PanelCallActions` component as the app,
	// fed from the stage's own widths so
	// the story shows the row/kebab switch as the divider moves.
	const supervisionCallActions = (
		<PanelCallActions
			onStartCall={noop}
			audioEnabled={
				supervisionCalls === 'both' || supervisionCalls === 'audio'
			}
			videoEnabled={
				supervisionCalls === 'both' || supervisionCalls === 'video'
			}
			participantCount={supervisionAlone ? 1 : 2}
			width={single ? null : dragged.width}
			phone={single}
			copy={{
				video: t('videoCall.button.startVideoCall'),
				audio: t('videoCall.button.startCall'),
				menu: t('app.menu'),
				participants: t('chatStage.panel.participantCount', {
					count: supervisionAlone ? 1 : 2
				})
			}}
		/>
	);

	// Secondary channels: supervision always, threads as configured.
	const supervisionChannel: SecondaryChannel = {
		id: 'supervision',
		kind: 'supervision',
		label: resolveChannelLabel(
			{
				kind: 'supervision',
				topic: t('supervision.panel.title'),
				person: SUPERVISOR_NAME
			},
			labelMode
		),
		unread: supervisionUnread,
		lastMessage: lastMessageOf(supervisionMessages())
	};
	const threadChannels: SecondaryChannel[] = Array.from(
		{ length: openThreads },
		(_, index) => ({
			id: index === 0 ? THREAD_ROOT_ID : `$thread-${index + 1}`,
			kind: 'thread' as const,
			label: resolveChannelLabel(
				{
					kind: 'thread',
					topic:
						index === 0
							? threadRootExcerpt()
							: `Thread #${index + 1}`,
					person: CLIENT_NAME
				},
				labelMode
			),
			unread: index === 0 ? threadUnread : 0,
			// The first thread is the real one — started first, so it is
			// "Thread #1" for good (review v6); every further one was started
			// a minute later (#2, #3 …).
			createdTs: Number(threadRoot().messageTime) + index * 60_000,
			// … but each further one has a NEWER last message, so it ranks
			// above the real one in the menu.
			lastMessage:
				index === 0
					? lastMessageOf(threadMessages())
					: {
							author: COUNSELLOR_NAME,
							text: 'Ich schicke Ihnen die Checkliste für das Gespräch mit der Personalabteilung.',
							ts:
								lastMessageOf(threadMessages()).ts +
								index * 5 * 60_000
						}
		})
	);
	// The Teamberatung of this enquiry — labelled by its topic, since there
	// is no single counterpart: the channel IS the team.
	const teamChannel: SecondaryChannel = {
		id: 'team',
		kind: 'team',
		label: teamCopy(t)('chatStage.panel.team.title'),
		unread: teamUnread,
		lastMessage: teamEmpty ? undefined : lastMessageOf(teamMessages())
	};
	// Newest thread on top, then the side rooms right above the FAB
	// (`buildChannelMenu` puts them first in the card either way).
	const channels: SecondaryChannel[] = [
		...[...threadChannels].reverse(),
		supervisionChannel,
		...(withTeam ? [teamChannel] : [])
	];

	const shownChannelId =
		panel === 'supervision'
			? 'supervision'
			: panel === 'team'
				? 'team'
				: panel === 'thread'
					? selectedThreadId
					: undefined;

	// Channels not on screen — the FAB (desktop, while no panel is open)
	// offers these; the panel header's menu lists all of them (T15).
	const otherChannels = channels.filter(
		(channel) => channel.id !== shownChannelId
	);
	const activeChannelId = shownChannelId ?? '';

	// Phone, inside a side room: the FAB switches back (and offers the rest).
	const backFab = (
		<ChannelSwitcherFab
			channels={channels}
			activeChannelId={shownChannelId}
			onSelect={selectFromFab}
			onBack={backToMain}
			defaultOpen={fabDefaultOpen}
		/>
	);

	const desktopFab =
		otherChannels.length > 0 ? (
			<ChannelSwitcherFab
				channels={channels}
				activeChannelId={shownChannelId}
				onSelect={selectFromFab}
				defaultOpen={fabDefaultOpen}
				fabHidden={fabHidden && panel !== null}
			/>
		) : undefined;

	if (single) {
		const showSecondary = phone === 'secondary' && panel !== null;
		return (
			<ChatStageProviders {...providerData}>
				<div
					className="chatStage chatStage--single"
					data-cy="chat-stage"
					data-mode="single"
				>
					<div className="chatStage__detail session__wrapper">
						{showSecondary ? (
							panel === 'thread' ? (
								<ThreadRoom
									variant="fullscreen"
									onBack={backToMain}
									switcher={backFab}
									channels={channels}
									activeChannelId={activeChannelId}
									onSelectChannel={selectFromHeader}
									focusChannelButton={focusHeader}
								/>
							) : panel === 'team' ? (
								<TeamRoom
									variant="fullscreen"
									unread={teamUnread}
									empty={teamEmpty}
									archived={teamArchived}
									onBack={backToMain}
									switcher={backFab}
									channels={channels}
									activeChannelId={activeChannelId}
									onSelectChannel={selectFromHeader}
									focusChannelButton={focusHeader}
								/>
							) : (
								<SupervisionRoom
									variant="fullscreen"
									unread={supervisionUnread}
									withReason={withReason}
									callActions={supervisionCallActions}
									onBack={backToMain}
									switcher={backFab}
									channels={channels}
									activeChannelId={activeChannelId}
									onSelectChannel={selectFromHeader}
									focusChannelButton={focusHeader}
								/>
							)
						) : (
							<div
								className="session chatStage__card"
								tabIndex={-1}
								onMouseDown={focusSessionChromeOnPointerDown}
							>
								<MainChat
									hideFabWhileComposing
									arrivals={arrivals}
									withoutComposer={withoutComposer}
									onBack={noop}
									fab={
										<ChannelSwitcherFab
											channels={channels}
											onSelect={selectFromFab}
											defaultOpen={fabDefaultOpen}
										/>
									}
									threadReplies={
										openThreads > 0
											? threadMessages().length
											: 0
									}
								/>
							</div>
						)}
					</div>
					<PhoneBottomNav />
				</div>
			</ChatStageProviders>
		);
	}

	// T35: with a side room open both desktop composers rest at one line;
	// T40: inside the card they lose their outer frame (flush).
	const flush = panelVariant === 'inside';
	const secondary =
		panel === 'thread' ? (
			<ThreadRoom
				variant={panelVariant}
				channels={channels}
				activeChannelId={activeChannelId}
				onSelectChannel={selectFromHeader}
				focusChannelButton={focusHeader}
				compactComposer
				flushComposer={flush}
				onClose={closePanel}
			/>
		) : panel === 'supervision' ? (
			<SupervisionRoom
				variant={panelVariant}
				unread={supervisionUnread}
				withReason={withReason}
				callActions={supervisionCallActions}
				channels={channels}
				activeChannelId={activeChannelId}
				onSelectChannel={selectFromHeader}
				focusChannelButton={focusHeader}
				compactComposer
				flushComposer={flush}
				onClose={closePanel}
			/>
		) : panel === 'team' ? (
			<TeamRoom
				variant={panelVariant}
				unread={teamUnread}
				empty={teamEmpty}
				archived={teamArchived}
				channels={channels}
				activeChannelId={activeChannelId}
				onSelectChannel={selectFromHeader}
				focusChannelButton={focusHeader}
				compactComposer
				flushComposer={flush}
				onClose={closePanel}
			/>
		) : null;
	const dual = secondary !== null;

	return (
		<ChatStageProviders {...providerData}>
			<div
				className="chatStage"
				data-cy="chat-stage"
				data-mode="split"
				data-panel-variant={panelVariant}
			>
				<ListColumn width={effectiveListWidth} rail={rail} />
				<div className="chatStage__detail session__wrapper">
					{panelVariant === 'inside' ? (
						<div
							className={`session chatStage__card${
								secondary ? ' chatStage__card--split' : ''
							}`}
							tabIndex={-1}
							onMouseDown={focusSessionChromeOnPointerDown}
						>
							<MainChat
								fab={desktopFab}
								arrivals={arrivals}
								withoutComposer={withoutComposer}
								compactComposer={dual}
								flushComposer={dual && flush}
								threadReplies={
									openThreads > 0
										? threadMessages().length
										: 0
								}
							/>
							{secondary && (
								<DesktopPanelSlot
									width={dragged.width}
									cardWidth={cardWidth}
									onResize={dragged.resize}
								>
									{secondary}
								</DesktopPanelSlot>
							)}
						</div>
					) : (
						<>
							<div
								className="session"
								tabIndex={-1}
								onMouseDown={focusSessionChromeOnPointerDown}
							>
								<MainChat
									fab={desktopFab}
									arrivals={arrivals}
									withoutComposer={withoutComposer}
									compactComposer={dual}
									threadReplies={
										openThreads > 0
											? threadMessages().length
											: 0
									}
								/>
							</div>
							{secondary && (
								<DesktopPanelSlot
									width={dragged.width}
									cardWidth={cardWidth}
									onResize={dragged.resize}
									className="chatStage__panel--card"
								>
									{secondary}
								</DesktopPanelSlot>
							)}
						</>
					)}
				</div>
			</div>
		</ChatStageProviders>
	);
}

export { STAGE_LAYOUT };
