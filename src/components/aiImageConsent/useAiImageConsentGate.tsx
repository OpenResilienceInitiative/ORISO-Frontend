import * as React from 'react';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AiImageConsentDialog } from './AiImageConsentDialog';
import {
	getCachedMediaAiConsent,
	giveMediaAiConsent,
	loadMediaAiConsent
} from './mediaAiConsentStore';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';

/**
 * #2976: the consent gate in front of a picture upload. `gate(file, proceed)`
 * returns `true` when it took over: `proceed` then runs once the person
 * confirmed the notice (and the consent is stored), or not at all when they
 * cancel or the consent cannot be stored. Only pictures, only rooms with the
 * AI image check on; everything else returns `false` at once.
 */
export const useAiImageConsentGate = (
	roomId: string | undefined,
	active: boolean
) => {
	const { t: translate } = useTranslation();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const pending = useRef<(() => void) | null>(null);

	const gate = useCallback(
		(file: File | null | undefined, proceed: () => void) => {
			if (!active || !roomId || !file?.type?.startsWith('image/')) {
				return false;
			}
			const cached = getCachedMediaAiConsent(roomId);
			if (cached?.consented) return false;
			pending.current = proceed;
			if (cached) {
				setOpen(true);
				return true;
			}
			loadMediaAiConsent(roomId)
				.then((consent) => {
					if (pending.current !== proceed) return;
					if (consent.consented) {
						pending.current = null;
						proceed();
					} else {
						setOpen(true);
					}
				})
				// Unknown is not "given": ask. Confirming stores it anyway.
				.catch(() => {
					if (pending.current === proceed) setOpen(true);
				});
			return true;
		},
		[active, roomId]
	);

	const confirm = useCallback(() => {
		const proceed = pending.current;
		if (!roomId || !proceed) return;
		setBusy(true);
		giveMediaAiConsent(roomId)
			.then(() => {
				pending.current = null;
				setOpen(false);
				proceed();
			})
			.catch(() => {
				pending.current = null;
				setOpen(false);
				appSnackbarStack.enqueue(
					errorSnackbarEntry({
						id: 'ai-image-consent-failed',
						title: translate('aiImageConsent.error.title'),
						text: translate('aiImageConsent.error.text'),
						t: translate
					})
				);
			})
			.finally(() => setBusy(false));
	}, [roomId, translate]);

	const cancel = useCallback(() => {
		pending.current = null;
		setOpen(false);
	}, []);

	const dialog = open ? (
		<AiImageConsentDialog
			open
			busy={busy}
			onConfirm={confirm}
			onCancel={cancel}
		/>
	) : null;

	return { gate, dialog };
};
