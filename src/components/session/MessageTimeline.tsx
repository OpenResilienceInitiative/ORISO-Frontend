/**
 * The chat timeline organism — the one place that turns a list of
 * `MessageItem`s into rendered rows.
 *
 * Extracted from `SessionItemComponent`'s main `messages.map(...)` without
 * changing a single prop the real `MessageItemComponent` receives, so the
 * bubbles, avatar rings, time rail and reactions are exactly the chat's.
 * Side panels (supervision, threads) mount the same component; there is no
 * second bubble renderer.
 *
 * Renders a fragment on purpose: callers place it inside their own scroll
 * container (`.session__content`, `.sidePanel__timeline`) next to typing
 * indicators and failed-send cards, and the DOM stays as it was.
 */
import * as React from 'react';
import {
	MessageItem,
	MessageItemComponent
} from '../message/MessageItemComponent';
import { MessageSendFailed } from '../message/MessageSendFailed';
import { MissingKeyPlaceholder } from '../message/MissingKeyPlaceholder';
import { groupMissingKeyMessages } from './missingKeyGroups';
import { useTranslation } from 'react-i18next';
import { parseMessagePrefixes } from '../message/messageConstants';
import type { AggregatedReaction } from '../../utils/messageRelations';
import { M3Checkbox } from '../M3Checkbox';
import { isForwardableMessage } from '../messageForward/forwardableMessage';
import '../messageForward/messageForward.styles.scss';

type MessageItemProps = React.ComponentProps<typeof MessageItemComponent>;

export interface MessageTimelineProps {
	messages: MessageItem[];
	supplement?: React.ReactNode;
	supplementTime?: number;
	renderMode?: MessageItemProps['renderMode'];
	/** Key namespace when several timelines render the same ids (thread panel). */
	keyPrefix?: string;
	clientName: string;
	/** Per message: whose Matrix id counts as the asker for this row. */
	askerMatrixUserIdFor?: (message: MessageItem) => string | undefined;
	isOnlyEnquiry?: boolean;
	showFullContent?: boolean;
	hideSystemMessages?: boolean;
	isMyMessage: (userId: string) => boolean;
	isUserBanned?: (username: string) => boolean;
	handleDecryptionErrors: MessageItemProps['handleDecryptionErrors'];
	handleDecryptionSuccess: MessageItemProps['handleDecryptionSuccess'];
	e2eeParams: MessageItemProps['e2eeParams'];
	/** Message ids this client could not decrypt (UTD). */
	decryptionFailures?: ReadonlySet<string>;
	/** Whether the UTD card is shown under a broken message (default: always). */
	showDecryptionCardFor?: (message: MessageItem) => boolean;
	threadsEnabled?: boolean;
	threadRootId?: string | null;
	forceShow?: boolean;
	threadSummaryFor?: (
		messageId: string
	) => MessageItemProps['threadSummary'] | undefined;
	onOpenThread?: (message: MessageItem, opener?: HTMLElement) => void;
	/** FE#2321: false = threads can be read, not answered. */
	canReplyInThread?: boolean;
	resolveReplyQuote?: (
		replyToEventId?: string | null
	) => MessageItemProps['replyQuote'];
	onReplyDirect?: (message: MessageItem) => void;
	/** Selection reply: jump from a reply's quote back to the quoted passage. */
	onJumpToReplyQuote?: (message: MessageItem) => void;
	/** Selection reply: jump from one answered passage back to it. */
	onJumpToPassage?: MessageItemProps['onJumpToPassage'];
	/** Moderators: blurred passages offer "Remove blur". */
	canRemovePassageBlur?: boolean;
	/** Own messages only — the timeline applies the ownership gate. */
	onEditDirect?: (message: MessageItem) => void;
	/** Own messages only — the timeline applies the ownership gate. */
	onDeleteDirect?: (message: MessageItem) => void;
	reactionsFor?: (messageId: string) => AggregatedReaction[];
	onReact?: (messageId: string, key: string) => void;
	onUnreact?: (reactionEventId: string) => void;
	/** #420 / #1824: rows in the Activity Timeline preview (see MessageItemComponent). */
	previewMode?: MessageItemProps['previewMode'];
	/**
	 * P1 v2.0.21 (FE#2926): only internal group chats pass this. Starts the
	 * forward selection with the message the menu was opened on.
	 */
	onForward?: (message: MessageItem) => void;
	/**
	 * #1315: set where `messages` is only a slice of the room (a thread), so
	 * the acceptance card still knows about the supervision notice.
	 */
	supervisionAnnounced?: boolean;
	/** While messages are picked for forwarding: ticked ids and the toggle. */
	forwardSelection?: {
		active: boolean;
		selected: ReadonlySet<string>;
		toggle: (messageId: string) => void;
	};
}

const never = () => false;

/**
 * #1315: whether a room's messages carry the "a supervisor reads along"
 * notice. An own message is never the platform's.
 */
export const announcesSupervision = (
	messages: ReadonlyArray<{ message?: string | null; userId: string }>,
	isMyMessage: (userId: string) => boolean
) =>
	messages.some(
		(message) =>
			!isMyMessage(message.userId) &&
			Boolean(
				parseMessagePrefixes(message.message)
					.systemNotificationSupervisionActive
			)
	);

export const MessageTimeline = ({
	messages,
	supplement,
	supplementTime,
	renderMode = 'main',
	keyPrefix = '',
	clientName,
	askerMatrixUserIdFor,
	isOnlyEnquiry = false,
	showFullContent = false,
	hideSystemMessages = false,
	isMyMessage,
	isUserBanned = never,
	handleDecryptionErrors,
	handleDecryptionSuccess,
	e2eeParams,
	decryptionFailures,
	showDecryptionCardFor,
	threadsEnabled = true,
	threadRootId,
	forceShow,
	threadSummaryFor,
	onOpenThread,
	canReplyInThread,
	resolveReplyQuote,
	onReplyDirect,
	onJumpToReplyQuote,
	onJumpToPassage,
	canRemovePassageBlur,
	onEditDirect,
	onDeleteDirect,
	reactionsFor,
	onReact,
	onUnreact,
	previewMode,
	onForward,
	forwardSelection,
	supervisionAnnounced: supervisionAnnouncedElsewhere
}: MessageTimelineProps) => {
	const { t: translate } = useTranslation();
	const supplementIndex =
		supplementTime === undefined
			? -1
			: messages.findIndex(
					(message) => Number(message.messageTime) > supplementTime
				);
	const supervisionAnnounced =
		supervisionAnnouncedElsewhere ||
		announcesSupervision(messages, isMyMessage);
	// #1827: a run of messages without a key on this device becomes ONE notice.
	const entries = groupMissingKeyMessages(messages, supplementIndex);
	return (
		<>
			{entries.map((entry) => {
				if (entry.kind === 'missing-key') {
					const first = entry.messages[0];
					const dateKey =
						first.messageDate?.str || first.messageDate?.date;
					return (
						<React.Fragment key={`${keyPrefix}${first._id}`}>
							{entry.index === supplementIndex && supplement}
							<MissingKeyPlaceholder
								count={entry.messages.length}
								messageIds={entry.messages.map(
									(message) => message._id
								)}
								dateLabel={
									dateKey ? translate(dateKey) : undefined
								}
							/>
						</React.Fragment>
					);
				}
				const { message, index } = entry;
				const own = isMyMessage(message.userId);
				const broke = decryptionFailures?.has(message._id) ?? false;
				// A thread reply is not shown in the main timeline
				// (MessageItemComponent returns null there): no checkbox,
				// nothing unseen can be picked.
				const hiddenThreadReply =
					renderMode === 'main' &&
					threadsEnabled &&
					!forceShow &&
					Boolean(message.threadRootEventId);
				const forwardable =
					Boolean(onForward || forwardSelection) &&
					!broke &&
					!hiddenThreadReply &&
					isForwardableMessage(message);
				const picking = Boolean(forwardSelection?.active);
				const row = (
					<MessageItemComponent
						{...message}
						clientName={clientName}
						supervisionAnnounced={supervisionAnnounced}
						askerMatrixUserId={
							askerMatrixUserIdFor
								? askerMatrixUserIdFor(message)
								: message.askerMatrixUserId
						}
						isOnlyEnquiry={isOnlyEnquiry}
						showFullContent={showFullContent}
						hideSystemMessages={hideSystemMessages}
						isMyMessage={own}
						isUserBanned={isUserBanned(message.username)}
						handleDecryptionErrors={handleDecryptionErrors}
						handleDecryptionSuccess={handleDecryptionSuccess}
						e2eeParams={e2eeParams}
						renderMode={renderMode}
						threadsEnabled={threadsEnabled}
						threadRootId={threadRootId}
						forceShow={forceShow}
						threadSummary={threadSummaryFor?.(message._id)}
						onOpenThread={
							onOpenThread
								? (opener) => onOpenThread(message, opener)
								: undefined
						}
						canReplyInThread={canReplyInThread}
						replyQuote={resolveReplyQuote?.(message.replyToEventId)}
						onReplyDirect={
							onReplyDirect
								? () => onReplyDirect(message)
								: undefined
						}
						onJumpToReplyQuote={
							onJumpToReplyQuote && message.replyToEventId
								? () => onJumpToReplyQuote(message)
								: undefined
						}
						onJumpToPassage={
							message.passageReplies?.length
								? onJumpToPassage
								: undefined
						}
						canRemovePassageBlur={canRemovePassageBlur}
						onEditDirect={
							// A forwarded copy stays as forwarded (FE#2926):
							// its "Weitergeleitet · <author>" label must never
							// stand above words its author did not write.
							own && onEditDirect && !message.forwarded
								? () => onEditDirect(message)
								: undefined
						}
						onDeleteDirect={
							own && onDeleteDirect
								? () => onDeleteDirect(message)
								: undefined
						}
						reactions={reactionsFor?.(message._id)}
						onReact={
							onReact
								? (key: string) => onReact(message._id, key)
								: undefined
						}
						onUnreact={onUnreact}
						encryptionBroke={broke}
						previewMode={previewMode}
						onForward={
							onForward && forwardable
								? () => onForward(message)
								: undefined
						}
						selectionMode={picking}
					/>
				);
				return (
					<React.Fragment key={`${keyPrefix}${message._id}`}>
						{index === supplementIndex && supplement}
						{picking && forwardable ? (
							<div
								className="messageForwardRow"
								data-testid="forward-row"
							>
								<span className="messageForwardRow__check">
									<M3Checkbox
										hideLabel
										label={translate(
											'message.forwarded.selectMessage'
										)}
										checked={
											forwardSelection?.selected.has(
												message._id
											) ?? false
										}
										onChange={() =>
											forwardSelection?.toggle(
												message._id
											)
										}
									/>
								</span>
								<div className="messageForwardRow__message">
									{row}
								</div>
							</div>
						) : (
							row
						)}
						{broke &&
							(showDecryptionCardFor
								? showDecryptionCardFor(message)
								: true) && (
								<MessageSendFailed
									messageTime={message.messageTime}
									isDecryptionFailure
								/>
							)}
					</React.Fragment>
				);
			})}
			{supplementIndex === -1 && supplement}
		</>
	);
};

export default MessageTimeline;
