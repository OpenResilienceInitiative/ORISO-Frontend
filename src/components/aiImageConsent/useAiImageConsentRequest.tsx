import * as React from 'react';
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { useTranslation } from 'react-i18next';
import { AiImageConsentDialog } from './AiImageConsentDialog';
import { showAiImageConsentError } from './showAiImageConsentError';
import {
	giveMediaAiConsent,
	isMediaAiConsentGiven,
	loadMediaAiConsent,
	revokeMediaAiConsent
} from './mediaAiConsentStore';

/** A room a picture is about to reach; its name is shown when forwarding. */
export interface AiImageConsentRoom {
	roomId: string;
	name?: string;
}

interface ConsentRequest {
	proceed: () => void;
	/** The rooms still to be agreed to, once the notice is open. */
	missing: AiImageConsentRoom[];
	/** Confirmed; the consents are being stored. */
	storing?: boolean;
}

/**
 * #2976: asks for the consent to the AI image check for one or several rooms
 * before a picture goes there. `request` returns `false` when nothing has to
 * be asked. Otherwise `proceed` runs once every consent is stored — or never,
 * when the person cancels, storing fails, or `scope` (the open room) or the
 * `file` changes meanwhile: a late answer must not send what now waits there.
 */
export const useAiImageConsentRequest = (scope: string, file?: File | null) => {
	const { t: translate } = useTranslation();
	const [missing, setMissing] = useState<AiImageConsentRoom[]>([]);
	const [busy, setBusy] = useState(false);
	const pending = useRef<ConsentRequest | null>(null);

	const reset = useCallback(() => {
		pending.current = null;
		setMissing([]);
		setBusy(false);
	}, []);
	/**
	 * Drops what waits. Consents already on their way are taken back in every
	 * room: nothing was sent, so nothing may rest on them.
	 */
	const cancel = useCallback(() => {
		const current = pending.current;
		if (!current) return;
		reset();
		if (!current.storing) return;
		current.missing.forEach(({ roomId }) => {
			revokeMediaAiConsent(roomId).catch(() =>
				showAiImageConsentError(translate)
			);
		});
	}, [reset, translate]);
	const cancelRef = useRef(cancel);
	useEffect(() => {
		cancelRef.current = cancel;
	}, [cancel]);
	// Layout, not passive: no answer may slip in between the new composer and
	// this, and send what is there now.
	useLayoutEffect(() => () => cancelRef.current(), [scope, file]);

	const request = useCallback(
		(rooms: AiImageConsentRoom[], proceed: () => void) => {
			const open = rooms.filter(
				({ roomId }) => !isMediaAiConsentGiven(roomId)
			);
			if (open.length === 0) return false;
			const current: ConsentRequest = { proceed, missing: [] };
			pending.current = current;
			void Promise.all(
				open.map(({ roomId }) =>
					loadMediaAiConsent(roomId).then(
						() => isMediaAiConsentGiven(roomId),
						// Unknown is not "given": ask. Confirming stores it.
						() => false
					)
				)
			).then((given) => {
				if (pending.current !== current) return;
				current.missing = open.filter((_, index) => !given[index]);
				if (current.missing.length > 0) {
					setMissing(current.missing);
					return;
				}
				reset();
				proceed();
			});
			return true;
		},
		[reset]
	);

	const confirm = useCallback(() => {
		const current = pending.current;
		if (!current) return;
		current.storing = true;
		setBusy(true);
		Promise.all(
			current.missing.map(({ roomId }) => giveMediaAiConsent(roomId))
		).then(
			() => {
				if (pending.current !== current) return;
				reset();
				current.proceed();
			},
			() => {
				if (pending.current !== current) return;
				reset();
				showAiImageConsentError(translate);
			}
		);
	}, [reset, translate]);

	const names = missing
		.map(({ name }) => name)
		.filter(Boolean)
		.join(', ');
	const dialog =
		missing.length > 0 ? (
			<AiImageConsentDialog
				open
				busy={busy}
				forwardTo={names || undefined}
				onConfirm={confirm}
				onCancel={cancel}
			/>
		) : null;

	return { request, cancel, dialog };
};
