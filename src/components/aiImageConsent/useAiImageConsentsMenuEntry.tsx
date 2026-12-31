import * as React from 'react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	AiImageConsentRow,
	AiImageConsentsDialog
} from './AiImageConsentsDialog';
import {
	giveMediaAiConsent,
	revokeMediaAiConsent,
	useMediaAiConsent
} from './mediaAiConsentStore';
import { showAiImageConsentError } from './showAiImageConsentError';

/** A room of the open conversation the person may post pictures in. */
export interface AiImageConsentsRoom {
	roomId: string | undefined;
	active: boolean;
	/** Names the room; needed as soon as it is not the only one. */
	label: string;
	isMain?: boolean;
}

const RoomConsentRow = ({
	roomId,
	label
}: {
	roomId: string;
	label?: string;
}) => {
	const { t: translate } = useTranslation();
	const [busy, setBusy] = useState(false);
	const { consent, status, withdrawalFailed, retry } = useMediaAiConsent(
		roomId,
		true
	);

	const change = useCallback(
		(consented: boolean) => {
			setBusy(true);
			(consented ? giveMediaAiConsent : revokeMediaAiConsent)(roomId)
				.catch(() => showAiImageConsentError(translate))
				.finally(() => setBusy(false));
		},
		[roomId, translate]
	);

	return (
		<AiImageConsentRow
			label={label}
			consent={consent}
			status={status}
			busy={busy}
			withdrawalFailed={withdrawalFailed && !busy}
			onRetry={withdrawalFailed ? () => change(false) : retry}
			onChange={change}
		/>
	);
};

/**
 * #2976: the "Einwilligungen" entry of a session's More menu. `available`
 * only where the AI image check is on for one of the conversation's rooms.
 * The consent is per room, so the supervision and team rooms have their own
 * row next to the chat with the client.
 */
export const useAiImageConsentsMenuEntry = (rooms: AiImageConsentsRoom[]) => {
	// Opened for one conversation: it does not go on to the next one.
	const conversation = rooms.find(({ isMain }) => isMain)?.roomId ?? '';
	const [openFor, setOpenFor] = useState<string | null>(null);
	const shown = rooms.filter(({ active, roomId }) => active && roomId);
	const available = shown.length > 0;

	return {
		available,
		openDialog: () => setOpenFor(conversation),
		dialog:
			available && openFor === conversation ? (
				<AiImageConsentsDialog open onClose={() => setOpenFor(null)}>
					{shown.map(({ roomId, label, isMain }) => (
						<RoomConsentRow
							key={roomId}
							roomId={roomId!}
							label={
								shown.length > 1 || !isMain ? label : undefined
							}
						/>
					))}
				</AiImageConsentsDialog>
			) : null
	};
};
