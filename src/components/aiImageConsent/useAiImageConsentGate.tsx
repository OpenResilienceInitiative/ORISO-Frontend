import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { showAiImageConsentError } from './showAiImageConsentError';
import { useAiImageConsentRequest } from './useAiImageConsentRequest';

/**
 * #2976: the consent gate in front of a picture upload. `gate(file, proceed)`
 * returns `true` when it took over: `proceed` then runs once the person
 * confirmed the notice (and the consent is stored), or not at all when they
 * cancel or the consent cannot be stored. Only pictures, only rooms where the
 * AI image check is or may be on; everything else returns `false` at once.
 */
export const useAiImageConsentGate = (
	roomId: string | undefined,
	active: boolean,
	/** What the composer holds: another chat, thread or file ends the wait. */
	{
		destination = '',
		file
	}: { destination?: string; file?: File | null } = {}
) => {
	const { t: translate } = useTranslation();
	const { request, dialog } = useAiImageConsentRequest(
		`${roomId ?? ''}|${active}|${destination}`,
		file
	);

	const gate = useCallback(
		(sent: File | null | undefined, proceed: () => void) => {
			if (!active || !sent?.type?.startsWith('image/')) return false;
			if (!roomId) {
				// No room, no consent to look up: the picture stays here.
				showAiImageConsentError(translate);
				return true;
			}
			return request([{ roomId }], proceed);
		},
		[active, request, roomId, translate]
	);

	return { gate, dialog };
};
