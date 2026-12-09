import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { textIn, type JourneyHandover } from '../../journey/journeyModel';
import {
	liveChatArtwork,
	processArtwork,
	selfHelpArtwork,
	whyLocalArtwork,
	type RegistrationArtworkEntry
} from '../../../resources/img/registration-md3/registrationArtwork';
import { endpoints } from '../../../resources/scripts/endpoints';
import type { HandoverStep } from './HandoverCarousel';
import type { RegistrationHandoverProps } from './RegistrationHandover';

const catalogue = (
	prefix: string,
	entries: Record<string, RegistrationArtworkEntry>
) =>
	Object.entries(entries).map(
		([name, entry]) => [`${prefix}.${name}`, entry] as const
	);

const { writeGerman, writeNeutral, ...processMotifs } = processArtwork;

/** The motifs a journey's card may name (ADR-040 H2), besides `process.write`. */
export const HANDOVER_ARTWORK: Readonly<
	Record<string, RegistrationArtworkEntry>
> = Object.fromEntries([
	...catalogue('process', processMotifs),
	...catalogue('liveChat', liveChatArtwork),
	...catalogue('selfHelp', selfHelpArtwork),
	...catalogue('whyLocal', whyLocalArtwork)
]);

/** Like the platform's own first card, the writing motif shows German lettering only in German. */
const handoverArtwork = (motif: string, language: string) => {
	if (motif !== 'process.write') return HANDOVER_ARTWORK[motif];
	return /^de(?:[-_@]|$)/i.test(language) ? writeGerman : writeNeutral;
};

type HandoverCopy = NonNullable<RegistrationHandoverProps['copy']>;

/**
 * The words and cards of the screen after registering as a journey sets them, in the reader's
 * language. A field the journey leaves out (or leaves empty) is not set, so the platform's stays.
 */
export const journeyHandoverCopy = (
	handover: JourneyHandover | null | undefined,
	language: string
): HandoverCopy | undefined => {
	if (!handover) return undefined;
	const copy: HandoverCopy = {};
	const headline = textIn(handover.headline, language);
	const subline = textIn(handover.subline, language);
	const cta = textIn(handover.cta, language);
	if (headline) copy.headline = headline;
	if (subline) copy.subline = subline;
	if (cta) copy.cta = cta;
	if (Array.isArray(handover.cards) && handover.cards.length > 0) {
		copy.steps = handover.cards.map(
			(card): HandoverStep => ({
				key: card.id,
				title: textIn(card.title, language),
				text: textIn(card.text, language),
				artwork:
					card.artwork && !card.image
						? handoverArtwork(card.artwork, language)
						: undefined,
				image: card.image
					? endpoints.journeyImage(card.image)
					: undefined
			})
		);
	}
	return Object.keys(copy).length > 0 ? copy : undefined;
};

/** The journey's copy in the selected UI language. */
export const useJourneyHandoverCopy = (
	handover: JourneyHandover | null | undefined
) => {
	const { i18n } = useTranslation();
	const language = i18n?.language || 'de';
	return useMemo(
		() => journeyHandoverCopy(handover, language),
		[handover, language]
	);
};

const KEY = 'handover-journey';

/**
 * Carried across the document load after "Registrieren" like the department, so the screen shows
 * the same words on both sides. Best-effort: without Web Storage the platform's words show.
 */
export const rememberJourneyHandover = (
	handover: JourneyHandover | null | undefined
) => {
	try {
		if (handover) sessionStorage.setItem(KEY, JSON.stringify(handover));
		else sessionStorage.removeItem(KEY);
	} catch {
		/* the platform's words show */
	}
};

export const readJourneyHandover = (): JourneyHandover | null => {
	try {
		const parsed: unknown = JSON.parse(
			sessionStorage.getItem(KEY) ?? 'null'
		);
		if (!(parsed instanceof Object) || Array.isArray(parsed)) return null;
		// SAFETY: only rememberJourneyHandover writes this key, with a serialised JourneyHandover.
		return parsed as JourneyHandover;
	} catch {
		return null;
	}
};

export const forgetJourneyHandover = () => rememberJourneyHandover(null);
