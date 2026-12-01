/**
 * Counsellor avatar colours: the Träger's configured brand, taken raw.
 *
 * Avatars are decorative identity, not interface. A counsellor's circle is the
 * configured primary colour as the brand cascade hands it over (platform
 * default, overridden by the Träger for its own Träger), and from there it is
 * final: dark mode, medium and high contrast, the derived dark colours
 * (#2586) and the brand-ink adjustments (#2618) never alter it.
 *
 *   "… und dann in egal welchem Modus und Kontrast nicht mehr abgeändert."
 *   (Frank, 2026-12-01)
 *
 * `--m3-primary` is therefore the wrong source: it is re-derived per scheme
 * and contrast. `applyTenantPalette` writes the two custom properties below
 * from the raw seed, with the same value in every scheme and contrast, and
 * every avatar surface reads them. The call reads the same properties as
 * hex, so Element Call paints the same colours.
 *
 * Mapping: fill = configured primary. Ink (letters, motif) = white or near
 * black, whichever contrasts more with that primary, chosen once from the raw
 * colour and never per mode. The accent is not needed for a one-colour
 * circle and is not used.
 */
import { pickIconColor } from './anonName/engine';

export interface CounsellorAvatarColours {
	bg: string;
	ink: string;
}

/** ORISO's compiled default primary, for a Träger without a usable brand. */
export const DEFAULT_COUNSELLOR_AVATAR_COLOURS: CounsellorAvatarColours =
	Object.freeze({ bg: '#a5000a', ink: '#ffffff' });

/** The custom properties `applyTenantPalette` writes, mode-independent. */
export const COUNSELLOR_AVATAR_VARS = Object.freeze({
	bg: '--oriso-avatar-counsellor',
	ink: '--oriso-avatar-counsellor-ink'
});

/** CSS values for surfaces: the raw brand, else the compiled default. */
export const COUNSELLOR_AVATAR_FILL = `var(${COUNSELLOR_AVATAR_VARS.bg}, ${DEFAULT_COUNSELLOR_AVATAR_COLOURS.bg})`;
export const COUNSELLOR_AVATAR_INK = `var(${COUNSELLOR_AVATAR_VARS.ink}, ${DEFAULT_COUNSELLOR_AVATAR_COLOURS.ink})`;

const HEX6 = /^#[0-9a-f]{6}$/i;

/** The pair for a resolved primary seed (`#rrggbb`), or the default. */
export const counsellorAvatarColoursOf = (
	primary?: string | null
): CounsellorAvatarColours => {
	const bg = primary?.trim().toLowerCase();
	if (!bg || !HEX6.test(bg)) return DEFAULT_COUNSELLOR_AVATAR_COLOURS;
	return { bg, ink: pickIconColor(bg) };
};

/** The tokens `applyTenantPalette` adds, identical for every scheme and contrast. */
export const counsellorAvatarTokens = (
	primary?: string | null
): Record<string, string> => {
	const { bg, ink } = counsellorAvatarColoursOf(primary);
	return {
		[COUNSELLOR_AVATAR_VARS.bg]: bg,
		[COUNSELLOR_AVATAR_VARS.ink]: ink
	};
};

/**
 * The pair as the document has it, for the call, which needs hex literals.
 * The properties are never derived per mode, so reading them is reading the
 * raw brand; anything unset or malformed falls back to the default.
 */
export const counsellorAvatarColoursFrom = (
	element: Element | null
): CounsellorAvatarColours => {
	if (element === null || typeof getComputedStyle !== 'function')
		return DEFAULT_COUNSELLOR_AVATAR_COLOURS;
	const style = getComputedStyle(element);
	const bg = style.getPropertyValue(COUNSELLOR_AVATAR_VARS.bg).trim();
	const ink = style.getPropertyValue(COUNSELLOR_AVATAR_VARS.ink).trim();
	return HEX6.test(bg) && HEX6.test(ink)
		? { bg: bg.toLowerCase(), ink: ink.toLowerCase() }
		: DEFAULT_COUNSELLOR_AVATAR_COLOURS;
};
