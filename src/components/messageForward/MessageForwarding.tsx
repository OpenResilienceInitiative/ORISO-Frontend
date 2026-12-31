import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationsContext, useTenant } from '../../globalState';
import { NOTIFICATION_TYPE_SUCCESS } from '../../globalState/provider/NotificationsProvider';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { apiGetConsultantSessionList } from '../../api/apiGetConsultantSessionList';
import { FETCH_ERRORS } from '../../api/fetchData';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { ForwardSelectionBar } from './ForwardSelectionBar';
import { ForwardTargetDialog } from './ForwardTargetDialog';
import { forwardTargetsFrom, type ForwardTarget } from './forwardRules';
import type { ForwardSelection } from './useForwardSelection';
import { targetsWithAiImageCheck } from './targetsWithAiImageCheck';
import { useAiImageConsentRequest } from '../aiImageConsent/useAiImageConsentRequest';

/** Conversations per page, and how many pages are read at most. */
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export interface MessageForwardingProps {
	selection: ForwardSelection;
	sourceRoomId: string;
	/** Whether a picture may be among these messages; unset: assume so. */
	mayHoldPicture?: (eventIds: string[]) => boolean;
	/** Seam for stories and tests; defaults to the counsellor's list. */
	loadConversations?: (
		signal?: AbortSignal
	) => Promise<ListItemInterface[] | LoadedConversations>;
}

/** The counsellor's conversations, and whether the page cap cut the list. */
export interface LoadedConversations {
	items: ListItemInterface[];
	/** More conversations exist than were read: the target list may lack some. */
	truncated: boolean;
}

/**
 * Every conversation of the counsellor, page by page. Throws on failure.
 * Pages by what arrived (the backend may serve fewer than asked for) and
 * stops at its `total`, like the case-handover search.
 */
export const loadMyConversations = async (
	signal?: AbortSignal
): Promise<LoadedConversations> => {
	const items: ListItemInterface[] = [];
	for (let page = 0; page < MAX_PAGES; page++) {
		let response;
		try {
			response = await apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.MY_SESSION,
				offset: items.length,
				count: PAGE_SIZE,
				signal
			});
		} catch (error) {
			// An empty page answers 204, which the API rejects as EMPTY.
			if (
				error instanceof Error &&
				error.message === FETCH_ERRORS.EMPTY
			) {
				return { items, truncated: false };
			}
			throw error;
		}
		const sessions = response?.sessions ?? [];
		items.push(...sessions);
		const total = response?.total ?? 0;
		const done =
			Number.isFinite(total) && total > 0
				? items.length >= total
				: sessions.length < PAGE_SIZE;
		if (!sessions.length || done) {
			return { items, truncated: false };
		}
	}
	// The page cap ended the loop with more to read: say so instead of
	// presenting a partial list as complete.
	return { items, truncated: true };
};

/**
 * The forward flow under the timeline of an internal group chat (P1 v2.0.21,
 * FE#2926): the selection bar, the "Weiterleiten an" dialog, the send and
 * its message. The caller renders it only where `canForwardFromConversation`
 * allows it.
 */
export const MessageForwarding = ({
	selection,
	sourceRoomId,
	mayHoldPicture,
	loadConversations = loadMyConversations
}: MessageForwardingProps) => {
	const { t: translate } = useTranslation();
	const { matrixClientService } = useMatrixClient();
	const addNotification = useContext(NotificationsContext)?.addNotification;
	const [dialogOpen, setDialogOpen] = useState(false);
	const [targets, setTargets] = useState<ForwardTarget[] | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [truncated, setTruncated] = useState(false);
	// The running target load; a close, reopen or unmount aborts it.
	const loadAbort = useRef<AbortController | null>(null);
	const [busy, setBusy] = useState(false);
	// A fresh dialog (empty choice) for every forward.
	const [dialogKey, setDialogKey] = useState(0);
	// What already reached which chat, so a retry after a partial failure
	// sends nothing twice. Reset when the selection ends.
	const delivered = useRef<Set<string>>(new Set());
	// Each opening of the dialog loads its own list; an older answer that
	// arrives late must not overwrite it.
	const loadGeneration = useRef(0);
	// A send that finishes after the person left this chat must not end a
	// selection they have since started somewhere else.
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			loadGeneration.current += 1;
			loadAbort.current?.abort();
		};
	}, []);

	const openDialog = useCallback(() => {
		setDialogKey((key) => key + 1);
		setDialogOpen(true);
		setTargets(null);
		setLoadFailed(false);
		setTruncated(false);
		loadGeneration.current += 1;
		const generation = loadGeneration.current;
		const isCurrent = () => generation === loadGeneration.current;
		loadAbort.current?.abort();
		const controller = new AbortController();
		loadAbort.current = controller;
		loadConversations(controller.signal).then(
			(loaded) => {
				if (isCurrent()) {
					const { items, truncated: cut } = Array.isArray(loaded)
						? { items: loaded, truncated: false }
						: loaded;
					setTargets(forwardTargetsFrom(items, sourceRoomId));
					setTruncated(cut);
				}
			},
			() => {
				if (isCurrent()) {
					setLoadFailed(true);
					setTargets([]);
				}
			}
		);
	}, [loadConversations, sourceRoomId]);

	// #2976: a forwarded picture is checked by the AI in the chat it goes to,
	// so it needs the same consent as one sent there.
	const tenantSettings = useTenant()?.settings;
	const {
		request: requestConsent,
		cancel: cancelConsent,
		dialog: consentDialog
	} = useAiImageConsentRequest(sourceRoomId);
	/** Moves on when the person closes: what still waits is not sent. */
	const forwardAttempt = useRef(0);

	const closeDialog = useCallback(() => {
		forwardAttempt.current += 1;
		cancelConsent();
		loadGeneration.current += 1;
		loadAbort.current?.abort();
		setDialogOpen(false);
	}, [cancelConsent]);

	const { clear } = selection;
	const endSelection = useCallback(() => {
		delivered.current = new Set();
		closeDialog();
		clear();
	}, [clear, closeDialog]);

	const send = useCallback(
		async (offered: ForwardTarget[]) => {
			if (!matrixClientService) {
				return;
			}
			const targetRoomIds = offered.map((target) => target.roomId);
			setBusy(true);
			try {
				const result = await matrixClientService.forwardMessages(
					sourceRoomId,
					selection.selectedIds,
					targetRoomIds,
					delivered.current
				);
				if (!mounted.current) {
					return;
				}
				delivered.current = new Set(result.delivered);
				// A failure is one error pop-up on the app stack (Design
				// principles/Error messages): it stays until dismissed.
				if (result.skipped.length > 0) {
					appSnackbarStack.enqueue(
						errorSnackbarEntry({
							id: 'forward-skipped',
							title: translate('message.forwarded.failedTitle'),
							text: translate('message.forwarded.skippedText', {
								count: result.skipped.length
							}),
							t: translate
						})
					);
				}
				if (result.failedRoomIds.length > 0) {
					// The dialog stays open; "Weiterleiten" again sends only
					// what is still missing.
					const names = offered
						.flatMap((target) =>
							result.failedRoomIds.includes(target.roomId)
								? target.name
								: []
						)
						.join(', ');
					appSnackbarStack.enqueue(
						errorSnackbarEntry({
							id: 'forward-failed',
							title: translate('message.forwarded.failedTitle'),
							text: translate('message.forwarded.partialText', {
								names
							}),
							t: translate
						})
					);
					return;
				}
				if (result.messages > 0) {
					addNotification?.({
						notificationType: NOTIFICATION_TYPE_SUCCESS,
						title: translate('message.forwarded.successTitle'),
						text: translate('message.forwarded.successText', {
							count: result.messages
						})
					});
				}
				endSelection();
			} catch {
				if (!mounted.current) {
					return;
				}
				appSnackbarStack.enqueue(
					errorSnackbarEntry({
						id: 'forward-failed',
						title: translate('message.forwarded.failedTitle'),
						text: translate('message.forwarded.failedText'),
						t: translate
					})
				);
			} finally {
				if (mounted.current) {
					setBusy(false);
				}
			}
		},
		[
			matrixClientService,
			sourceRoomId,
			selection.selectedIds,
			addNotification,
			translate,
			endSelection
		]
	);

	const { selectedIds } = selection;
	const submit = useCallback(
		async (roomIds: string[]) => {
			// Only rooms this dialog offered — never an id from elsewhere.
			const chosen = (targets ?? []).filter(({ roomId }) =>
				roomIds.includes(roomId)
			);
			if (chosen.length === 0) {
				return;
			}
			if (mayHoldPicture?.(selectedIds) !== false) {
				forwardAttempt.current += 1;
				const attempt = forwardAttempt.current;
				setBusy(true);
				const checked = await targetsWithAiImageCheck(
					chosen,
					tenantSettings
				);
				if (!mounted.current) {
					return;
				}
				setBusy(false);
				if (attempt !== forwardAttempt.current) {
					return;
				}
				if (requestConsent(checked, () => void send(chosen))) {
					return;
				}
			}
			await send(chosen);
		},
		[
			mayHoldPicture,
			requestConsent,
			selectedIds,
			send,
			targets,
			tenantSettings
		]
	);

	if (!selection.active) {
		return null;
	}
	return (
		<>
			<ForwardSelectionBar
				count={selection.selectedIds.length}
				onForward={openDialog}
				onCancel={endSelection}
			/>
			<ForwardTargetDialog
				key={dialogKey}
				open={dialogOpen && !consentDialog}
				targets={targets}
				loadFailed={loadFailed}
				truncated={truncated}
				busy={busy}
				onClose={() => !busy && closeDialog()}
				onSubmit={submit}
			/>
			{consentDialog}
		</>
	);
};
