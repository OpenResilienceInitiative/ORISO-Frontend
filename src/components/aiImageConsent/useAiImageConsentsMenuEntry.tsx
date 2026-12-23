import * as React from 'react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AiImageConsentsDialog } from './AiImageConsentsDialog';
import {
	giveMediaAiConsent,
	revokeMediaAiConsent,
	useMediaAiConsent
} from './mediaAiConsentStore';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';

/**
 * #2976: the "Einwilligungen" entry of a session's More menu. `available`
 * only where the AI image check is on for this room; the dialog shows the
 * consent and lets the person give or revoke it.
 */
export const useAiImageConsentsMenuEntry = (
	roomId: string | undefined,
	active: boolean
) => {
	const { t: translate } = useTranslation();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const { consent, status } = useMediaAiConsent(roomId, active && open);

	const change = useCallback(
		(consented: boolean) => {
			if (!roomId) return;
			setBusy(true);
			(consented ? giveMediaAiConsent : revokeMediaAiConsent)(roomId)
				.catch(() =>
					appSnackbarStack.enqueue(
						errorSnackbarEntry({
							id: 'ai-image-consent-failed',
							title: translate('aiImageConsent.error.title'),
							text: translate('aiImageConsent.error.text'),
							t: translate
						})
					)
				)
				.finally(() => setBusy(false));
		},
		[roomId, translate]
	);

	const dialog =
		active && open ? (
			<AiImageConsentsDialog
				open
				consent={consent}
				status={status}
				busy={busy}
				onChange={change}
				onClose={() => setOpen(false)}
			/>
		) : null;

	return {
		available: active && Boolean(roomId),
		openDialog: () => setOpen(true),
		dialog
	};
};
