import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationsContext } from '../../globalState';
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

/** Conversations per page, and how many pages are read at most. */
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export interface MessageForwardingProps {
	selection: ForwardSelection;
	sourceRoomId: string;
	/** Seam for stories and tests; defaults to the counsellor's list. */
	loadConversations?: () => Promise<ListItemInterface[]>;
}

/**
 * Every conversation of the counsellor, page by page. Throws on failure.
 * Pages by what arrived (the backend may serve fewer than asked for) and
 * stops at its `total`, like the case-handover search.
 */
export const loadMyConversations = async (): Promise<ListItemInterface[]> => {
	const items: ListItemInterface[] = [];
	for (let page = 0; page < MAX_PAGES; page++) {
		let response;
		try {
			response = await apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.MY_SESSION,
				offset: items.length,
				count: PAGE_SIZE
			});
		} catch (error) {
			// An empty page answers 204, which the API rejects as EMPTY.
			if (
				error instanceof Error &&
				error.message === FETCH_ERRORS.EMPTY
			) {
				break;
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
			break;
		}
	}
	return items;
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
	loadConversations = loadMyConversations
}: MessageForwardingProps) => {
	const { t: translate } = useTranslation();
	const { matrixClientService } = useMatrixClient();
	const addNotification = useContext(NotificationsContext)?.addNotification;
	const [dialogOpen, setDialogOpen] = useState(false);
	const [targets, setTargets] = useState<ForwardTarget[] | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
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
		};
	}, []);

	const openDialog = useCallback(() => {
		setDialogKey((key) => key + 1);
		setDialogOpen(true);
		setTargets(null);
		setLoadFailed(false);
		loadGeneration.current += 1;
		const generation = loadGeneration.current;
		const isCurrent = () => generation === loadGeneration.current;
		loadConversations().then(
			(items) => {
				if (isCurrent()) {
					setTargets(forwardTargetsFrom(items, sourceRoomId));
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

	const closeDialog = useCallback(() => {
		loadGeneration.current += 1;
		setDialogOpen(false);
	}, []);

	const { clear } = selection;
	const endSelection = useCallback(() => {
		delivered.current = new Set();
		loadGeneration.current += 1;
		setDialogOpen(false);
		clear();
	}, [clear]);

	const submit = useCallback(
		async (roomIds: string[]) => {
			if (!matrixClientService || roomIds.length === 0) {
				return;
			}
			// Only rooms this dialog offered — never an id from elsewhere.
			const offered = targets ?? [];
			const allowed = new Set(offered.map((target) => target.roomId));
			const targetRoomIds = roomIds.filter((id) => allowed.has(id));
			if (targetRoomIds.length === 0) {
				return;
			}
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
						.filter((target) =>
							result.failedRoomIds.includes(target.roomId)
						)
						.map((target) => target.name)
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
			targets,
			sourceRoomId,
			selection.selectedIds,
			addNotification,
			translate,
			endSelection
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
				open={dialogOpen}
				targets={targets}
				loadFailed={loadFailed}
				busy={busy}
				onClose={() => !busy && closeDialog()}
				onSubmit={submit}
			/>
		</>
	);
};
