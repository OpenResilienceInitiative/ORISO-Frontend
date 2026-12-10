import whyLocalHelp from './why/vor-ort.webp';
import whyStateLaw from './why/gesetze.webp';
import whyAnonymous from './why/anonym.webp';
import whyInPerson from './why/persoenlich.webp';

import processWriteGerman from './process/step1-schreiben.webp';
import processWriteNeutral from './process/step1-writing-neutral.webp';
import processCounsellor from './process/step2-beraterin.webp';
import processReply from './process/step3-antwort.webp';
import liveWait from './process/live-wait.webp';
import liveConsent from './process/live-consent.webp';
import liveAnonymous from './process/live-anonymous.webp';
import groupFormat from './selfhelp/group-format.webp';
import groupAlias from './selfhelp/group-alias.webp';
import groupDates from './selfhelp/group-dates.webp';

/**
 * Compressed WebP artwork for registration and waiting rooms.
 *
 * The round "Why local?" motifs are 96 × 96 px for 48 px slots. The two
 * follow-up cards after registration use 528 × 528 px squares. The first
 * card's two 1152 × 648 px versions allow the carousel to crop the edges
 * while keeping the main subject and thought bubble in view.
 */
export interface RegistrationArtworkEntry {
	src: string;
	/** `true` while a slot still shows a stand-in. All finals now, so all false. */
	pending: boolean;
}

const delivered = (src: string): RegistrationArtworkEntry => ({
	src,
	pending: false
});

/**
 * Hero of the postcode step, from the ORISO icon master.
 *
 * Exported as a React component, not a URL: an SVG loaded through `<img>` is an
 * isolated document, so `fill="currentColor"` resolves to black there and the
 * icon cannot take the brand colour. Inlined, it inherits `color` normally.
 */
export { ReactComponent as AgencyCounsellingIcon } from './agency-counselling.svg';

/** The four reasons behind "Warum lokal beraten?", in display order. */
export const whyLocalArtwork = {
	localHelp: delivered(whyLocalHelp),
	stateLaw: delivered(whyStateLaw),
	anonymous: delivered(whyAnonymous),
	inPerson: delivered(whyInPerson)
} as const;

/**
 * The three cards of the live chat's waiting room (Frank, 2026-09-06):
 * waiting while the counsellors are with others, consenting once we know
 * who, and anonymity — two laptops, a lock, and a clock that clears.
 */
export const liveChatArtwork = {
	wait: delivered(liveWait),
	consent: delivered(liveConsent),
	anonymous: delivered(liveAnonymous)
} as const;

/**
 * The three cards of the self-help explainer behind "Mehr erfahren" (Frank
 * delivered them on 2026-09-07): how the group meets, why only an alias, and
 * where the next dates and links appear.
 */
export const selfHelpArtwork = {
	format: delivered(groupFormat),
	alias: delivered(groupAlias),
	dates: delivered(groupDates)
} as const;

/** The three cards of the post-registration handover screen. */
export const processArtwork = {
	writeGerman: delivered(processWriteGerman),
	writeNeutral: delivered(processWriteNeutral),
	counsellor: delivered(processCounsellor),
	reply: delivered(processReply)
} as const;

/**
 * A stand-in icon has to sit inside its frame; a delivered motif fills it.
 * Kept so a future placeholder cannot silently get cropped into nonsense.
 */
export const artworkFit = ({ pending }: RegistrationArtworkEntry) =>
	pending ? ('contain' as const) : ('cover' as const);

export const hasPendingArtwork = [
	...Object.values(whyLocalArtwork),
	...Object.values(processArtwork)
].some(({ pending }) => pending);
