import { resolveConversationAgencyId } from '../../utils/conversationFeatureSettings';
import { useSessionAgencyPolicy } from '../../hooks/useSessionAgencyPolicy';
import * as React from 'react';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
	useState
} from 'react';
import { useTranslation } from 'react-i18next';
import { chatTransportService } from '../../services/chatTransportService';
import { getMatrixClientService } from '../../services/matrixClientRegistry';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { useMatrixRoomVersion } from '../../hooks/useMatrixRoomVersion';
import { extractReactionEvents } from '../../utils/matrixTimelineEventFormatter';
import {
	aggregateReactions,
	getReactionTarget,
	type ReactionEvent
} from '../../utils/messageRelations';
import {
	computeThreadSummaries,
	formatThreadEntryPreview
} from '../../utils/threadSummaries';
import { ActiveSessionContext } from '../../globalState/provider/ActiveSessionProvider';
import { SessionsDataContext } from '../../globalState/provider/SessionsDataProvider';
import {
	getContact,
	getExtendedSession,
	type ExtendedSessionInterface
} from '../../globalState/helpers/stateHelpers';
import type { MessageItem } from '../message/MessageItemComponent';
import { MessageTimeline } from '../session/MessageTimeline';
import {
	extractPassageBlurEvents,
	groupPassageBlurs,
	withPassageBlurs
} from '../selectionReply/passageBlurEvents';
import { buildRoomTimeline } from '../session/roomTimeline';
import { counterpartReaders } from '../../utils/matrixReadReceipts';
import { buildReplyQuotePreview } from '../session/replyQuote';
import {
	CHAT_TYPE_SINGLE_CHAT,
	SESSION_LIST_TYPES
} from '../session/sessionHelpers';
import {
	usePreviewHistoryPaging,
	type PreviewHistoryStatus
} from './usePreviewHistoryPaging';
import {
	HEADER_STACK_PROPS,
	ParticipantAvatarStack
} from '../message/ParticipantAvatarStack';
import type { StackParticipant } from '../message/participantStack';
import { isTechnicalMatrixUser } from '../../utils/systemMatrixUsers';
import { resolveRoomHeaderDensity } from '../sessionHeader/roomHeaderDensity';
import useMeasure from 'react-use-measure';
import { ResizeObserverImpl as ResizeObserver } from '../../utils/resizeObserver';
import type { CaseHandoverStatus } from '../../api/apiCaseHandover';
import { SessionTypeProvider } from '../../globalState/provider/SessionTypeProvider';
import { MessageSubmitInterfaceComponent } from '../messageSubmitInterface/messageSubmitInterfaceComponent';
import { CaseHandoverReadOnlyNotice } from '../session/CaseHandoverReadOnlyNotice';
import { useConversationActions } from '../session/useConversationActions';
import { useMatrixTyping } from '../session/useMatrixTyping';
import type {
	PreviewCapabilities,
	PreviewRoomKind
} from './previewCapabilities';
import type { PreviewComposerTarget } from './useConversationPreview';
import './conversationPreview.styles';
import { useSettledPreviewAccess } from './useSettledPreviewAccess';
import { Loading } from '../app/Loading';

const EMPTY_TIMELINE: PreviewTimeline = {
	messages: [],
	reactionEvents: [],
	activityByEvent: new Map()
};

/* The preview never decrypts with legacy room keys and never reports
   decryption errors: it shows what the app's Matrix client already holds. */
const PREVIEW_E2EE_PARAMS = {
	key: null,
	keyID: null,
	encrypted: false,
	subscriptionKeyLost: false
} as any;
const ignore = () => undefined;

/** One row per event id, even where a page overlaps the cached window. */
const uniqueEvents = (events: any[]) => {
	const seen = new Set<string>();
	return events.filter((event) => {
		const id = event?.getId?.();
		if (!id) return true;
		if (seen.has(id)) return false;
		seen.add(id);
		return true;
	});
};

/** #929: the explicit control at the top of the preview. */
const PreviewHistoryControl = ({
	status,
	onLoadOlder,
	translate
}: {
	status: PreviewHistoryStatus;
	onLoadOlder: () => void;
	translate: (key: string) => string;
}) => {
	if (status === 'end') {
		return (
			<p className="conversationPreview__historyStart">
				{translate('notifications.center.preview.historyStart')}
			</p>
		);
	}
	const loading = status === 'loading';
	return (
		<div className="conversationPreview__history">
			{status === 'error' && (
				<p className="conversationPreview__historyError" role="alert">
					{translate('notifications.center.preview.loadOlderFailed')}
				</p>
			)}
			<button
				type="button"
				className="conversationPreview__loadOlder"
				onClick={onLoadOlder}
				disabled={loading}
				aria-busy={loading}
			>
				{translate(
					loading
						? 'notifications.center.preview.loadingOlder'
						: status === 'error'
							? 'notifications.center.preview.retryLoadOlder'
							: 'notifications.center.preview.loadOlder'
				)}
			</button>
		</div>
	);
};

interface PreviewTimeline {
	messages: MessageItem[];
	reactionEvents: ReactionEvent[];
	activityByEvent: Map<string, number>;
	/** The room and window size these rows were read with. */
	roomId?: string;
	limit?: number;
}

/** A room the session list has not loaded yet still renders its rows. */
const fallbackSession = (roomId: string): ExtendedSessionInterface =>
	({
		rid: roomId,
		type: CHAT_TYPE_SINGLE_CHAT,
		item: { matrixRoomId: roomId, topic: '' }
	}) as ExtendedSessionInterface;

/**
 * #2365: older pages the preview loads on its own while it shows too little
 * of the conversation, as the chat does. Bounded, so a room that is mostly
 * state events cannot page to its beginning; the control stays for the rest.
 */
export const MAX_AUTO_HISTORY_PAGES = 3;

/**
 * #2924: how long a room the Matrix client's first sync has not stored yet
 * shows the loading state before "not available yet". Dev measured a first
 * sync of up to about 20 s after a page load.
 */
export const MATRIX_ROOM_LOADING_MS = 30000;

/** #1824: what the preview may do in its room, from `useConversationPreview`. */
export interface ConversationPreviewAccess {
	capabilities: PreviewCapabilities;
	composerTarget?: PreviewComposerTarget;
	/** The conversation the room belongs to (the main session for side rooms). */
	session?: ExtendedSessionInterface | null;
	caseHandoverStatus?: CaseHandoverStatus | null;
	/** Which room of the case this is; the AI image check follows it (#2976). */
	roomKind?: PreviewRoomKind | null;
	/**
	 * #2924: `false` while the lookups behind `capabilities` are pending.
	 * Omitted means settled (callers without a lookup model).
	 */
	settled?: boolean;
}

/** Read-only reasons that also rule out a read receipt. */
const NO_RECEIPT = new Set([
	'sessionUnknown',
	'curtained',
	'coAccess',
	'notJoined',
	'rejected'
]);

/** Read-only reasons the conversation itself can resolve (accept, consent,
 * re-open): only these offer "Open the conversation to reply". */
const OPENS_TO_REPLY = new Set(['archived', 'enquiry', 'consentGate']);

const READ_ONLY_TEXT: Partial<Record<string, string>> = {
	archived: 'notifications.center.preview.archivedOpenToReply',
	liveChatEnded: 'archive.submitInfo.liveChatMessage',
	guestExpired: 'temporaryAccount.expiredNotice',
	pendingDeletion: 'sessionDeletion.counsellor.readOnly',
	supervisor: 'notifications.center.preview.supervisorNoComposer',
	notJoined: 'notifications.center.preview.notJoined',
	teamClosed: 'notifications.center.preview.teamClosed',
	threadsDisabled: 'notifications.center.preview.threadsDisabled',
	curtained: 'notifications.center.preview.curtained',
	enquiry: 'notifications.center.preview.enquiryOpenToAccept',
	rejected: 'enquiry.rejection.closed',
	consentGate: 'notifications.center.preview.consentOpenToContinue'
};

/**
 * #420 / #847 / #1824: the conversation preview in the Activity Timeline
 * detail pane.
 *
 * Renders the room through the chat's own pipeline (`buildRoomTimeline`) and
 * rows (`MessageTimeline` → `MessageItemComponent`), so bubbles, formatting
 * (incl. `[[align:…]]`), avatars, reactions, replies and thread entries look
 * exactly as in the chat. Without `access` it is read-only (#420). With it
 * (#1824) it offers exactly what the room allows: the chat's own row actions
 * (`useConversationActions`), the chat's own composer, threads opened in
 * place — and still nothing that leaves the Timeline (`previewMode`).
 *
 * Events come from the app's OWN Matrix client (already synced and
 * decrypting — ADR-AT-01: previews are hydrated client-side). This component
 * NEVER registers an active view: opening the real chat does, and the server
 * then stops sending exactly the timeline entries this view exists to show.
 * It sends a read receipt only when the person acts (write, react, edit,
 * delete) or presses "Mark conversation as read" — never on opening. So it
 * provides its own `ActiveSessionContext` WITHOUT `readActiveSession`, and
 * uses `ActiveSessionContext.Provider` directly rather than
 * `ActiveSessionProvider`, which would publish itself as the call manager's
 * active session.
 */
export const ConversationPreview = ({
	roomId,
	threadRootId,
	access: lookedUpAccess,
	conversationPath,
	onConversationRead,
	onOpenConversation,
	openedThreadRootId = null,
	onShownThreadChange,
	pendingFallbackMs,
	latchKey
}: {
	roomId: string | null;
	threadRootId?: string | null;
	access?: ConversationPreviewAccess;
	/** The conversation's own route: where its drafts resume. */
	conversationPath?: string | null;
	/** The conversation in `roomId` was read through the preview (a receipt
	 * went out) — the room the write happened in, even if the view moved on. */
	onConversationRead?: (roomId: string) => void;
	onOpenConversation?: () => void;
	openedThreadRootId?: string | null;
	/** The thread opened locally, so Timeline seen tracking follows the view. */
	onShownThreadChange?: (threadRootId: string | null) => void;
	/** #2924: bound for pending lookups; `null` only to pin a story. */
	pendingFallbackMs?: number | null;
	/** #2924: names the card; defaults to the room. */
	latchKey?: string | null;
}) => {
	const { t: translate } = useTranslation();
	// #2924: a re-run lookup keeps the last decision; a hung one ends in 2 s.
	const access = useSettledPreviewAccess(
		latchKey === undefined ? roomId : latchKey,
		lookedUpAccess,
		pendingFallbackMs
	);
	const sessionsContext = useContext(SessionsDataContext);
	const [timeline, setTimeline] = useState<PreviewTimeline>(EMPTY_TIMELINE);
	const [roomAvailable, setRoomAvailable] = useState<boolean>(false);
	const [previewRef, previewBounds] = useMeasure({
		polyfill: ResizeObserver
	});
	const density = resolveRoomHeaderDensity({ width: previewBounds.width });
	const listRef = useRef<HTMLDivElement | null>(null);
	// Deliberately a ref: loadMessages must stay identity-stable across
	// renders (its identity drives the subscription effect), and translate's
	// identity is not guaranteed by i18next.
	const translateRef = useRef(translate);
	translateRef.current = translate;
	const ownUserId =
		getMatrixClientService()?.getClient?.()?.getUserId?.() || '';
	// #929: the oldest row shown and the reading position, as the distance
	// from the bottom, which older rows above do not change.
	const oldestMessageId = useRef<string | undefined>(undefined);
	const lastMessageId = useRef<string | undefined>(undefined);
	const fromBottom = useRef(0);
	const rememberPosition = useCallback(() => {
		const list = listRef.current;
		if (list) fromBottom.current = list.scrollHeight - list.scrollTop;
	}, []);
	const capabilities = access?.capabilities;
	const readableRoomId = capabilities?.contentHidden ? null : roomId;
	// A replaced Matrix client has the room only after its first sync:
	// reload and re-subscribe then instead of staying on the old client.
	const matrixRoomVersion = useMatrixRoomVersion(readableRoomId);
	const { limit, status, loadOlder, refreshStatus } =
		usePreviewHistoryPaging(readableRoomId);

	// #1824: a thread opened from a main-room message stays inside the preview.
	const shownThreadRootId = threadRootId || openedThreadRootId;

	const canActOnShownThread =
		!openedThreadRootId ||
		Boolean(threadRootId) ||
		Boolean(capabilities?.threadReply);
	const canCompose = canActOnShownThread && capabilities?.composer;
	const scope = useMemo(
		() => Symbol(`${roomId}|${shownThreadRootId}`),
		[roomId, shownThreadRootId]
	);

	// D2: reading is explicit. Keep the receipt bound to the room where the
	// write happened, and keep the visible feedback bound to that preview.
	const onConversationReadRef = useRef(onConversationRead);
	onConversationReadRef.current = onConversationRead;
	const shownScopeRef = useRef<symbol | null>(null);
	const [failure, setFailure] = useState<'send' | 'action' | null>(null);
	const [markedRead, setMarkedRead] = useState(false);
	useLayoutEffect(() => {
		shownScopeRef.current = scope;
		setFailure(null);
		setMarkedRead(false);
		return () => {
			shownScopeRef.current = null;
		};
	}, [scope]);
	const markConversationRead = useCallback(
		async (readRoomId: string, readScope: symbol, explicit = false) => {
			const sent = await chatTransportService.markRoomAsRead(readRoomId);
			if (shownScopeRef.current === readScope) {
				if (sent) {
					setMarkedRead(true);
				} else if (explicit) {
					// The button promised a read: say that it did not happen.
					setFailure('action');
				}
			}
			if (sent) {
				onConversationReadRef.current?.(readRoomId);
			}
		},
		[]
	);
	const conversationActions = useConversationActions({
		roomId,
		resetKey: scope,
		onWrite: (writtenRoomId) => {
			if (shownScopeRef.current === scope) {
				setFailure(null);
			}
			void markConversationRead(writtenRoomId, scope);
		},
		onWriteFailed: () => {
			if (shownScopeRef.current === scope) {
				setFailure('action');
			}
		}
	});
	const typing = useMatrixTyping(canCompose ? roomId : null);

	const activeSession = useMemo(
		() =>
			access?.session ||
			(roomId
				? getExtendedSession(roomId, sessionsContext?.sessions) ||
					fallbackSession(roomId)
				: null),
		[access?.session, roomId, sessionsContext?.sessions]
	);

	const loadMessages = useCallback(() => {
		const room = readableRoomId
			? chatTransportService.getMatrixRoom(readableRoomId)
			: null;
		if (!readableRoomId || !room) {
			setRoomAvailable(false);
			setTimeline(EMPTY_TIMELINE);
			return;
		}
		setRoomAvailable(true);
		const events = uniqueEvents(
			chatTransportService.getMatrixRoomMessages(readableRoomId, limit)
		);
		setTimeline({
			roomId: readableRoomId,
			limit,
			// A moderator's blur (#2229) hides the passage here as well.
			messages: withPassageBlurs(
				buildRoomTimeline(
					events,
					readableRoomId,
					room,
					translateRef.current('e2ee.message.encryption.text'),
					readableRoomId === activeSession?.rid ||
						readableRoomId === activeSession?.item?.matrixRoomId
						? counterpartReaders(
								activeSession,
								(room as any)?.myUserId
							)
						: undefined
				),
				groupPassageBlurs(extractPassageBlurEvents(events))
			),
			reactionEvents: extractReactionEvents(events),
			activityByEvent: new Map(
				events.map((event) => [event.getId?.(), event.getTs?.() ?? 0])
			)
		});
		refreshStatus();
		// matrixRoomVersion: re-read (and re-subscribe) on the current client.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		readableRoomId,
		limit,
		refreshStatus,
		activeSession,
		matrixRoomVersion
	]);

	// #2924: the room can reach the client (or leave it, with a replaced
	// client) without an event this preview follows; the load below re-runs
	// when a render finds that changed, so the loading state never stays.
	const roomHeld = Boolean(
		readableRoomId && chatTransportService.getMatrixRoom(readableRoomId)
	);
	// #2924: a message card shows the loader, not "not available yet", while
	// the Matrix client has not started yet on a young page (it starts slowly
	// after a reload, e.g. its crypto set-up; at most MATRIX_ROOM_LOADING_MS
	// after page load) and then while its first sync has not stored the room
	// (FE#2694's `isMatrixRoomPending`; MATRIX_ROOM_LOADING_MS per room and
	// client). Worst case: the start window plus one sync wait. Without a
	// client on an older page (none configured, start failed or stopped),
	// the notice shows at once, as before.
	// The same service useMatrixRoomVersion follows: the context's (its
	// change re-renders this pane), else the registry's.
	const matrixClientService =
		useContext(MatrixClientContext)?.matrixClientService ??
		getMatrixClientService();
	const [clientStartWindowOpen, setClientStartWindowOpen] = useState(
		() => performance.now() < MATRIX_ROOM_LOADING_MS
	);
	useEffect(() => {
		if (!clientStartWindowOpen) return undefined;
		const timer = setTimeout(
			() => setClientStartWindowOpen(false),
			Math.max(0, MATRIX_ROOM_LOADING_MS - performance.now())
		);
		return () => clearTimeout(timer);
	}, [clientStartWindowOpen]);
	const matrixClientStarting =
		clientStartWindowOpen && !matrixClientService?.getClient?.();
	const roomLoading = Boolean(
		readableRoomId &&
			!roomHeld &&
			(matrixClientStarting ||
				chatTransportService.isMatrixRoomPending(readableRoomId))
	);
	// A client announced after this render (the service had none yet) is
	// not always a new room version: render again to read it.
	const [, renderAnnouncedClient] = useReducer(
		(announcements: number) => announcements + 1,
		0
	);
	useEffect(() => {
		if (!matrixClientStarting) return undefined;
		const unsubscribe = matrixClientService?.onClientChange?.(() =>
			renderAnnouncedClient()
		);
		// A client announced between render and this subscription.
		if (matrixClientService?.getClient?.()) renderAnnouncedClient();
		return unsubscribe;
	}, [matrixClientService, matrixClientStarting]);
	// One wait per room and Matrix client, started once the lookups have
	// answered (their own quiet wait does not use it up). Another room, a
	// replaced client (`matrixRoomVersion`) or the client appearing after
	// its start starts a fresh wait.
	const loadingWait =
		roomLoading && access?.settled !== false
			? `${readableRoomId}|${matrixRoomVersion}|${
					matrixClientStarting ? 'starting' : 'syncing'
				}`
			: null;
	const [gaveUpWait, setGaveUpWait] = useState<string | null>(null);
	if (gaveUpWait !== null && gaveUpWait !== loadingWait) {
		setGaveUpWait(null);
	}
	useEffect(() => {
		if (!loadingWait) return undefined;
		const timer = setTimeout(
			() => setGaveUpWait(loadingWait),
			MATRIX_ROOM_LOADING_MS
		);
		return () => clearTimeout(timer);
	}, [loadingWait]);

	useEffect(() => {
		loadMessages();
		if (!readableRoomId) {
			return;
		}
		// Live updates straight from the client's sync (decryption included);
		// deliberately NO active-view registration and NO read receipts.
		const detach = chatTransportService.onMatrixTimeline(
			readableRoomId,
			() => loadMessages()
		);
		return () => {
			detach?.();
		};
		// roomHeld: read again when the room reaches or leaves the client.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [readableRoomId, loadMessages, roomHeld]);

	const agencyFeatures = useSessionAgencyPolicy(
		roomId ?? undefined,
		resolveConversationAgencyId(activeSession?.item)
	);
	const sessionContextValue = useMemo(
		() => ({
			activeSession,
			avatarMembers: [],
			// The composer reloads the session after a send; the preview's
			// session comes from its own loader and needs no reload here.
			reloadActiveSession: () => undefined,
			agencyFeaturePolicy: agencyFeatures.policy
		}),
		[activeSession, agencyFeatures.policy]
	);

	const { messages, reactionEvents } = timeline;
	const visibleMessages = useMemo(() => {
		if (!shownThreadRootId) {
			return messages;
		}
		// Same rows as the chat's thread panel: the root, then its replies.
		const root = messages.find(
			(message) => message._id === shownThreadRootId
		);
		const replies = messages.filter(
			(message) => message.threadRootEventId === shownThreadRootId
		);
		return root ? [root, ...replies] : replies;
	}, [messages, shownThreadRootId]);

	const threadSummaries = useMemo(() => {
		const map = new Map<
			string,
			{ replyCount: number; lastReplyText: string }
		>();
		computeThreadSummaries(messages).forEach((summary, rootId) => {
			map.set(rootId, {
				replyCount: summary.replyCount,
				lastReplyText: formatThreadEntryPreview(summary)
			});
		});
		return map;
	}, [messages]);

	const reactionsByTarget = useMemo(() => {
		const map = new Map<string, ReactionEvent[]>();
		reactionEvents.forEach((reaction) => {
			const target = getReactionTarget(reaction.content);
			if (!target) return;
			const group = map.get(target.eventId);
			if (group) {
				group.push(reaction);
			} else {
				map.set(target.eventId, [reaction]);
			}
		});
		return map;
	}, [reactionEvents]);

	const reactionsFor = useCallback(
		(messageId: string) =>
			aggregateReactions(
				reactionsByTarget.get(messageId) ?? [],
				messageId,
				ownUserId
			),
		[reactionsByTarget, ownUserId]
	);
	const resolveReplyQuote = useCallback(
		(replyToEventId?: string | null) => {
			const target = replyToEventId
				? messages.find((message) => message._id === replyToEventId)
				: null;
			return target ? buildReplyQuotePreview(target) : null;
		},
		[messages]
	);
	const isMyMessage = useCallback(
		(userId: string) => Boolean(ownUserId) && userId === ownUserId,
		[ownUserId]
	);
	const openThread = useCallback(
		(message: MessageItem) => {
			onShownThreadChange?.(message._id);
		},
		[onShownThreadChange]
	);

	const scrollToNewest = useCallback(() => {
		const list = listRef.current;
		if (list) list.scrollTop = list.scrollHeight;
	}, []);

	// Open at the newest message and follow new ones; when an older page is
	// prepended, keep the rows the reader is looking at in place (#929).
	useLayoutEffect(() => {
		const list = listRef.current;
		const oldestId = visibleMessages[0]?._id;
		const newestId = visibleMessages[visibleMessages.length - 1]?._id;
		const appended = newestId !== lastMessageId.current;
		// Older rows can arrive in several commits (the client announces
		// each event before the page is complete).
		const prepended = oldestId !== oldestMessageId.current;
		lastMessageId.current = newestId;
		oldestMessageId.current = oldestId;
		if (!list) return;
		if (appended) {
			scrollToNewest();
		} else if (prepended) {
			list.scrollTop = list.scrollHeight - fromBottom.current;
		}
		rememberPosition();
	}, [visibleMessages, scrollToNewest, rememberPosition]);

	// #2365: an Activity card opens on the client's sync window only, which
	// can hold a few rows or none although the chat shows many. Ask for older
	// pages as the chat does when it opens (useChatHistoryPagination).
	const autoHistory = useRef({ scope, pages: 0, windowAsked: false });
	const threadRootShown = Boolean(
		shownThreadRootId &&
			visibleMessages.some((message) => message._id === shownThreadRootId)
	);
	useLayoutEffect(() => {
		// A page budget per room and thread.
		if (autoHistory.current.scope !== scope) {
			autoHistory.current = { scope, pages: 0, windowAsked: false };
		}
		const auto = autoHistory.current;
		if (
			!readableRoomId ||
			access?.settled === false ||
			status !== 'more' ||
			auto.pages >= MAX_AUTO_HISTORY_PAGES ||
			// Judge only rows read with the current window.
			timeline.roomId !== readableRoomId ||
			timeline.limit !== limit ||
			// A thread is complete once its root is there.
			threadRootShown
		) {
			return;
		}
		const list = listRef.current;
		const underfilled =
			Boolean(list?.clientHeight) &&
			list!.scrollHeight <= list!.clientHeight;
		let endsShort = false;
		if (!auto.windowAsked) {
			auto.windowAsked = true;
			endsShort =
				chatTransportService.matrixRoomWindowHoldsStateBeforeMoreHistory(
					readableRoomId
				);
		}
		if (visibleMessages.length === 0 || underfilled || endsShort) {
			auto.pages += 1;
			void loadOlder();
		}
	}, [
		scope,
		access?.settled,
		readableRoomId,
		status,
		limit,
		timeline,
		visibleMessages,
		threadRootShown,
		previewBounds.height,
		loadOlder
	]);

	// The preview knows visible messages, not the session's privacy allow-list.
	// Derive authors from that exact slice; joined room members can include
	// silent agency counsellors and must never be exposed here (ADR-002).
	const participants = useMemo<StackParticipant[]>(() => {
		const authors = new Map<string, StackParticipant>();
		visibleMessages.forEach((message) => {
			if (!message.userId || isTechnicalMatrixUser(message.userId))
				return;
			const previous = authors.get(message.userId);
			const lastActivity = timeline.activityByEvent.get(message._id) ?? 0;
			if (!previous || lastActivity > (previous.lastActivity ?? 0)) {
				authors.set(message.userId, {
					userId: message.userId,
					username: message.userId,
					displayName: message.displayName,
					lastActivity
				});
			}
		});
		return [...authors.values()];
	}, [visibleMessages, timeline.activityByEvent]);

	const historyControl = (
		<PreviewHistoryControl
			status={status}
			onLoadOlder={() => void loadOlder()}
			translate={translate}
		/>
	);

	const readOnlyReason =
		capabilities?.readOnlyReason ??
		(canActOnShownThread ? null : 'threadsDisabled');
	const openButton = onOpenConversation &&
		OPENS_TO_REPLY.has(readOnlyReason ?? '') && (
			<button
				type="button"
				className="conversationPreview__button"
				onClick={onOpenConversation}
			>
				{translate('notifications.center.preview.openToReply')}
			</button>
		);

	// #2924: pending lookups fail closed as "not yours". Showing that as a
	// notice made the pane flip notice → chat on every click; a quiet busy
	// pane changes once, to the settled result.
	// One pending pane with exactly one status: quiet for the short lookup
	// wait, the shared loader (shown at once) while the room loads.
	const pendingPane = (visibleLoader: boolean) => (
		<div className="conversationPreview conversationPreview--empty conversationPreview--pending">
			{visibleLoader ? (
				<Loading
					layout="section"
					size="medium"
					delayMs={0}
					label={translate('notifications.center.preview.loading')}
				/>
			) : (
				<output className="conversationPreview__notice sr-only">
					{translate('notifications.center.preview.loading')}
				</output>
			)}
		</div>
	);
	if (access?.settled === false) {
		return pendingPane(false);
	}

	// #924: a curtained case shows nothing of the conversation.
	if (capabilities?.contentHidden) {
		return (
			<div className="conversationPreview conversationPreview--empty">
				<p className="conversationPreview__notice">
					{translate(
						READ_ONLY_TEXT[readOnlyReason ?? ''] ??
							'notifications.center.preview.unavailable'
					)}
				</p>
				{openButton}
			</div>
		);
	}

	// #2924: the client holds the room, but its messages are read after this
	// render; or its first sync has not stored the room yet. Saying "not
	// available yet" then made the pane flip notice → chat. The shared loader
	// shows instead; the lookups' own short wait above stays quiet.
	if (
		!roomAvailable &&
		activeSession &&
		(roomHeld || (roomLoading && gaveUpWait !== loadingWait))
	) {
		return pendingPane(true);
	}

	if (!roomId || !roomAvailable || !activeSession) {
		return (
			<div className="conversationPreview conversationPreview--empty">
				<p className="conversationPreview__notice">
					{translate('notifications.center.preview.unavailable')}
				</p>
			</div>
		);
	}

	if (visibleMessages.length === 0 && !canCompose) {
		return (
			<div className="conversationPreview conversationPreview--empty">
				<p className="conversationPreview__notice">
					{translate(
						status === 'loading'
							? 'notifications.center.preview.loading'
							: 'notifications.center.preview.empty'
					)}
				</p>
				{/* A thread root can sit further back than the cached window. */}
				{status !== 'end' && historyControl}
			</div>
		);
	}

	const canAct = Boolean(
		canActOnShownThread &&
			capabilities &&
			(capabilities.composer ||
				capabilities.react ||
				capabilities.manageOwn)
	);
	const offersReceipt =
		Boolean(capabilities) && !NO_RECEIPT.has(readOnlyReason ?? '');
	const hasHeaderDetails = participants.length > 0 || offersReceipt;

	return (
		<ActiveSessionContext.Provider value={sessionContextValue as any}>
			<div className="conversationPreview" ref={previewRef}>
				{(hasHeaderDetails || openedThreadRootId) && (
					<div className="conversationPreview__header">
						{openedThreadRootId && (
							<button
								type="button"
								className="conversationPreview__button"
								onClick={() => {
									onShownThreadChange?.(null);
								}}
							>
								{translate(
									'notifications.center.preview.backToConversation'
								)}
							</button>
						)}
						{hasHeaderDetails && (
							<div className="conversationPreview__headerDetails">
								{participants.length > 0 && (
									<>
										<ParticipantAvatarStack
											{...HEADER_STACK_PROPS}
											participants={participants}
											maxVisible={density.stackMaxVisible}
										/>
										<span className="conversationPreview__participantLabel">
											{translate(
												'notifications.center.preview.authors'
											)}
										</span>
									</>
								)}
								{offersReceipt && (
									<span className="conversationPreview__headerActions">
										{markedRead ? (
											<span
												role="status"
												className="conversationPreview__iconButton conversationPreview__iconButton--done"
												title={translate(
													'notifications.center.preview.markedRead'
												)}
											>
												<DoneAllIcon aria-hidden="true" />
												<span className="sr-only">
													{translate(
														'notifications.center.preview.markedRead'
													)}
												</span>
											</span>
										) : (
											<button
												type="button"
												className="conversationPreview__iconButton"
												title={translate(
													'notifications.center.preview.markRead'
												)}
												aria-label={translate(
													'notifications.center.preview.markRead'
												)}
												onClick={() =>
													void markConversationRead(
														roomId,
														scope,
														true
													)
												}
											>
												<DoneAllIcon aria-hidden="true" />
											</button>
										)}
									</span>
								)}
							</div>
						)}
					</div>
				)}
				<div
					className="conversationPreview__messages"
					ref={listRef}
					data-testid="conversation-preview"
					onScroll={rememberPosition}
				>
					{historyControl}
					<MessageTimeline
						messages={visibleMessages}
						renderMode={shownThreadRootId ? 'thread' : 'main'}
						threadRootId={shownThreadRootId}
						forceShow={Boolean(shownThreadRootId)}
						keyPrefix="preview-"
						sideRoom={
							access?.roomKind === 'supervision' ||
							access?.roomKind === 'team'
								? access.roomKind
								: undefined
						}
						clientName={
							getContact(activeSession)?.username ||
							translate('sessionList.user.consultantUnknown')
						}
						askerMatrixUserIdFor={() =>
							activeSession.item?.askerMatrixUserId
						}
						isMyMessage={isMyMessage}
						handleDecryptionErrors={ignore}
						handleDecryptionSuccess={ignore}
						e2eeParams={PREVIEW_E2EE_PARAMS}
						threadsEnabled
						threadSummaryFor={(id) => threadSummaries.get(id)}
						resolveReplyQuote={resolveReplyQuote}
						reactionsFor={reactionsFor}
						previewMode={canAct ? 'interactive' : 'read'}
						onOpenThread={
							capabilities?.threadReply && !shownThreadRootId
								? openThread
								: undefined
						}
						onReplyDirect={
							canCompose && !shownThreadRootId
								? conversationActions.handleReplyDirect
								: undefined
						}
						onEditDirect={
							canActOnShownThread && capabilities?.manageOwn
								? conversationActions.handleEditDirect
								: undefined
						}
						onDeleteDirect={
							canActOnShownThread && capabilities?.manageOwn
								? conversationActions.handleDeleteDirect
								: undefined
						}
						onReact={
							canActOnShownThread && capabilities?.react
								? conversationActions.handleReact
								: undefined
						}
						onUnreact={
							canActOnShownThread && capabilities?.react
								? conversationActions.handleUnreact
								: undefined
						}
					/>
				</div>
				{failure && (
					<p role="alert" className="conversationPreview__error">
						{translate(
							failure === 'send'
								? 'notifications.center.preview.sendFailed'
								: 'notifications.center.preview.actionFailed'
						)}
					</p>
				)}
				{canCompose ? (
					// The composer's styles live under `.session` (the chat's
					// card); the host borrows that scope without the card.
					<div className="session conversationPreview__composerHost">
						<SessionTypeProvider
							type={SESSION_LIST_TYPES.MY_SESSION}
						>
							<MessageSubmitInterfaceComponent
								key={`${roomId}|${shownThreadRootId ?? 'main'}`}
								className="conversationPreview__composer"
								placeholder={translate(
									shownThreadRootId
										? 'message.thread.placeholder'
										: 'notifications.center.preview.composerPlaceholder'
								)}
								isTyping={typing}
								// Bound to this render's room: the composer is keyed by
								// room, so a send finishing after a switch reads its own.
								handleMessageSendSuccess={() => {
									if (shownScopeRef.current === scope) {
										setFailure(null);
									}
									void markConversationRead(roomId, scope);
								}}
								onSendError={() => {
									if (shownScopeRef.current === scope) {
										setFailure('send');
									}
								}}
								onMobileNavigateBottom={scrollToNewest}
								threadRootId={shownThreadRootId}
								replyTo={conversationActions.replyTo}
								onCancelReply={
									conversationActions.handleCancelReply
								}
								editingMessage={
									conversationActions.editingMessage
								}
								onCancelEdit={
									conversationActions.handleCancelEdit
								}
								messages={
									capabilities.manageOwn
										? visibleMessages
										: undefined
								}
								isOwnMessage={isMyMessage}
								hideSupervisorAudience
								autoFocusEditor={false}
								compactHeight
								inFlowTimelineRef={listRef}
								draftActionPath={conversationPath}
								allowDearchive={false}
								{...access?.composerTarget}
							/>
						</SessionTypeProvider>
					</div>
				) : (
					capabilities && (
						<div className="conversationPreview__notice conversationPreview__notice--footer">
							{readOnlyReason === 'coAccess' ? (
								<CaseHandoverReadOnlyNotice
									expiresAt={
										access?.caseHandoverStatus?.expiresAt
									}
								/>
							) : (
								readOnlyReason &&
								READ_ONLY_TEXT[readOnlyReason] && (
									<p>
										{translate(
											READ_ONLY_TEXT[readOnlyReason]!
										)}
									</p>
								)
							)}
							{openButton}
						</div>
					)
				)}
			</div>
		</ActiveSessionContext.Provider>
	);
};
