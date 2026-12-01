/**
 * The one place avatar colours are fixed that are not derived per person.
 *
 * Avatars are decorative identity, not interface. Their colours do not follow
 * the theme (light, dark), the contrast mode or the tenant's brand, even where
 * that makes one less legible:
 *
 *   "Diese Farben sollten sich in keinem Thema ändern, auch wenn es mal nicht
 *    so gut lesbar ist. Ist ja auch kein essentielles Interface-Element. Das
 *    muss überall gelten." (Frank, 2026-12-01)
 *
 * Advice seekers already carry fixed hex colours from the anonymous-name
 * engine (`generateAvatarForUser`). Counsellors used to be painted with
 * `--m3-primary` / `--m3-on-primary`, which change with every theme and
 * brand, and the call published whatever the document had at that moment.
 * This pair replaces both: the app, the profile picker and the call identity
 * sent to Element Call all read it from here. Literal hex only, never a
 * `var(--…)`, so no token can reach an avatar.
 */
export const COUNSELLOR_AVATAR_COLOURS = Object.freeze({
	/** The circle: ORISO's default primary in the light theme. */
	bg: '#a5000a',
	/** Letters and motif artwork on that circle. */
	ink: '#ffffff'
});
