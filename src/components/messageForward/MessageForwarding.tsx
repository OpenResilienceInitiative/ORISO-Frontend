import * as React from 'react';
import { useCallback, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationsContext } from '../../globalState';
import {
	NOTIFICATION_TYPE_ERROR,
	NOTIFICATION_TYPE_INFO,
	NOTIFICATION_TYPE_SUCCESS
} from '../../globalState/provider/NotificationsProvider';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { apiGetConsultantSessionList } from '../../api/apiGetConsultantSessionList';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';
import { ForwardSelectionBar } from './ForwardSelectionBar';
import { ForwardTargetDialog } from './ForwardTargetDialog';
import { forwardTargetsFrom, type ForwardTarget } from './forwardRules';
import type { ForwardSelection } from './useForwardSelection';

/** How many conversations are read to find the internal group chats. */
const TARGET_LIST_COUNT = 100;

export interface MessageForwardingProps {
	selection: ForwardSelection;
	sourceRoomId: string;
	/** Seam for stories and tests; defaults to the counsellor's list. */
	loadConversations?: () => Promise<ListItemInterface[]>;
}

const loadMyConversations = async (): Promise<ListItemInterface[]> => {
	try {
		const response = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.MY_SESSION,
			count: TARGET_LIST_COUNT
		});
		return response?.sessions ?? [];
	} catch {
		// An empty list answers 204, which the API rejects; no chats then.
		return [];
	}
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
	const [busy, setBusy] = useState(false);
	// A fresh dialog (empty choice) for every forward.
	const [dialogKey, setDialogKey] = useState(0);

	const openDialog = useCallback(() => {
		setDialogKey((key) => key + 1);
		setDialogOpen(true);
		setTargets(null);
		loadConversations().then((items) =>
			setTargets(forwardTargetsFrom(items, sourceRoomId))
		);
	}, [loadConversations, sourceRoomId]);

	const submit = useCallback(
		async (roomIds: string[]) => {
			if (!matrixClientService || roomIds.length === 0) {
				return;
			}
			// Only rooms this dialog offered — never an id from elsewhere.
			const allowed = new Set((targets ?? []).map((t) => t.roomId));
			const targetRoomIds = roomIds.filter((id) => allowed.has(id));
			if (targetRoomIds.length === 0) {
				return;
			}
			setBusy(true);
			try {
				const result = await matrixClientService.forwardMessages(
					sourceRoomId,
					selection.selectedIds,
					targetRoomIds
				);
				if (result.sent > 0) {
					addNotification?.({
						notificationType: NOTIFICATION_TYPE_SUCCESS,
						title: translate('message.forwarded.successTitle'),
						text: translate('message.forwarded.successText', {
							count: result.sent
						})
					});
				}
				if (result.skipped.length > 0) {
					addNotification?.({
						notificationType: NOTIFICATION_TYPE_INFO,
						title: translate('message.forwarded.failedTitle'),
						text: translate('message.forwarded.skippedText', {
							count: result.skipped.length
						})
					});
				}
				setDialogOpen(false);
				selection.clear();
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
			selection,
			addNotification,
			translate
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
				onCancel={selection.clear}
			/>
			<ForwardTargetDialog
				key={dialogKey}
				open={dialogOpen}
				targets={targets}
				busy={busy}
				onClose={() => !busy && setDialogOpen(false)}
				onSubmit={submit}
			/>
		</>
	);
};
