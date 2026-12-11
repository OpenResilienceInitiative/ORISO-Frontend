import * as React from 'react';
import { useCallback, useContext, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationsContext } from '../../globalState';
import {
	NOTIFICATION_TYPE_ERROR,
	NOTIFICATION_TYPE_INFO,
	NOTIFICATION_TYPE_SUCCESS
} from '../../globalState/provider/NotificationsProvider';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { apiGetConsultantSessionList } from '../../api/apiGetConsultantSessionList';
import { FETCH_ERRORS } from '../../api/fetchData';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';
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

/** Every conversation of the counsellor, page by page. Throws on failure. */
const loadMyConversations = async (): Promise<ListItemInterface[]> => {
	const items: ListItemInterface[] = [];
	for (let page = 0; page < MAX_PAGES; page++) {
		try {
			const response = await apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.MY_SESSION,
				offset: page * PAGE_SIZE,
				count: PAGE_SIZE
			});
			const sessions = response?.sessions ?? [];
			items.push(...sessions);
			if (sessions.length < PAGE_SIZE) {
				break;
			}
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

	const openDialog = useCallback(() => {
		setDialogKey((key) => key + 1);
		setDialogOpen(true);
		setTargets(null);
		setLoadFailed(false);
		loadConversations().then(
			(items) => setTargets(forwardTargetsFrom(items, sourceRoomId)),
			() => {
				setLoadFailed(true);
				setTargets([]);
			}
		);
	}, [loadConversations, sourceRoomId]);

	const { clear } = selection;
	const endSelection = useCallback(() => {
		delivered.current = new Set();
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
				delivered.current = new Set(result.delivered);
				if (result.skipped.length > 0) {
					addNotification?.({
						notificationType: NOTIFICATION_TYPE_INFO,
						title: translate('message.forwarded.failedTitle'),
						text: translate('message.forwarded.skippedText', {
							count: result.skipped.length
						})
					});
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
					addNotification?.({
						notificationType: NOTIFICATION_TYPE_ERROR,
						title: translate('message.forwarded.failedTitle'),
						text: translate('message.forwarded.partialText', {
							names
						})
					});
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
				addNotification?.({
					notificationType: NOTIFICATION_TYPE_ERROR,
					title: translate('message.forwarded.failedTitle'),
					text: translate('message.forwarded.failedText')
				});
			} finally {
				setBusy(false);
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
				onClose={() => !busy && setDialogOpen(false)}
				onSubmit={submit}
			/>
		</>
	);
};
