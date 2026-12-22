import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	apiGetPlatformLegalNote,
	PlatformLegalNote
} from '../../api/apiGetPlatformLegalNote';
import type { LegalLinkKind } from './useLegalLinkContent';

/**
 * The note the operator maintains in the Admin panel, in the reader's language.
 * `text` is null when nothing is maintained or the request failed; the caller
 * then shows the shipped default from the translation catalogue. Asked anew on
 * every opening, so an edit shows without a reload of the app.
 */
export const usePlatformLegalNote = (
	kind: LegalLinkKind,
	enabled: boolean
) => {
	const { i18n } = useTranslation();
	const [note, setNote] = useState<PlatformLegalNote | null>();

	useEffect(() => {
		if (!enabled) return;
		let active = true;
		apiGetPlatformLegalNote()
			.then((answer) => active && setNote(answer ?? null))
			.catch(() => active && setNote(null));
		return () => {
			active = false;
		};
	}, [enabled]);

	const texts = kind === 'privacy' ? note?.dataProtection : note?.imprint;
	const language = i18n.language || 'de';
	/* Informal German falls back to the formal German text; any other language
	   without its own text keeps the shipped note in that language. */
	const text =
		texts?.[language]?.trim() ||
		texts?.[language.split(/[@-]/)[0]]?.trim() ||
		null;

	return { loading: enabled && note === undefined, text };
};
