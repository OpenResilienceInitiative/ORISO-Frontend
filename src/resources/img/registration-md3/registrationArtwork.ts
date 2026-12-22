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
	/**
	 * The rows of the picture that hold words or symbols, as shares of its
	 * height (0 = top edge, 1 = bottom edge). A card may crop the picture, but
	 * never through these rows (#2781: in a short window only "Seit wann?" was
	 * left of "Was? Wo? Seit wann?").
	 */
	keep?: ArtworkRows;
}

/** A band of rows of a picture, as shares of its height. */
export interface ArtworkRows {
	top: number;
	bottom: number;
}

const delivered = (
	src: string,
	keep?: ArtworkRows
): RegistrationArtworkEntry => {
	const entry: RegistrationArtworkEntry = { src, pending: false };
	if (keep) entry.keep = keep;
	return entry;
};

/**
 * The thought bubble's words ("Was? Wo? Seit wann?", rows 122–221 of 648)
 * and, in the neutral version, its three symbols (rows 139–211), measured in
 * the files, with a little air around them: rows 117–233.
 */
const WRITE_BUBBLE_ROWS: ArtworkRows = { top: 0.18, bottom: 0.36 };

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
	writeGerman: delivered(processWriteGerman, WRITE_BUBBLE_ROWS),
	writeNeutral: delivered(processWriteNeutral, WRITE_BUBBLE_ROWS),
	counsellor: delivered(processCounsellor),
	reply: delivered(processReply)
} as const;

/**
 * A stand-in icon has to sit inside its frame; a delivered motif fills it.
 * Kept so a future placeholder cannot silently get cropped into nonsense.
 */
export const artworkFit = ({ pending }: RegistrationArtworkEntry) =>
	pending ? ('contain' as const) : ('cover' as const);

/**
 * Where a cropped motif is anchored (`object-position`). A picture without
 * words stays centred. One with words is anchored so that its `keep` rows stay
 * in view for as long as the box is high enough to hold them at all: with the
 * vertical position `top / (1 - (bottom - top))` the visible rows are exactly
 * the `keep` rows when the box shows no more than their height, and reach
 * beyond them on both sides in every higher box. A box that crops the sides
 * instead (a phone's tall card) shows the full height either way.
 */
export const artworkPosition = ({ keep }: RegistrationArtworkEntry) => {
	if (!keep) return undefined;
	const y = (keep.top / (1 - (keep.bottom - keep.top))) * 100;
	return `50% ${+y.toFixed(2)}%`;
};

/**
 * The rows of a picture a box shows under `object-fit: cover`, as shares of
 * the picture's height — the browser's own arithmetic, for the tests and the
 * stories that prove no word is cropped. `positionY` is the vertical
 * `object-position` in percent.
 */
export const visibleArtworkRows = ({
	boxWidth,
	boxHeight,
	naturalWidth,
	naturalHeight,
	positionY
}: {
	boxWidth: number;
	boxHeight: number;
	naturalWidth: number;
	naturalHeight: number;
	positionY: number;
}): ArtworkRows => {
	const scale = Math.max(boxWidth / naturalWidth, boxHeight / naturalHeight);
	const shown = Math.min(1, boxHeight / (naturalHeight * scale));
	const top = (positionY / 100) * (1 - shown);
	return { top, bottom: top + shown };
};

export const hasPendingArtwork = [
	...Object.values(whyLocalArtwork),
	...Object.values(processArtwork)
].some(({ pending }) => pending);
