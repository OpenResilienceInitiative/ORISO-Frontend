import { AVATAR_SIZES } from './avatarSizes';
import React, { useEffect, useState } from 'react';
import { type Avatar, renderAvatarSvg } from '../../utils/pseudonymGenerator';
import { liftFor } from './avatarLift';

/*
 * Re-exported from here as well: the call's arrangements import the avatar
 * and its lift together, and a second import path for one value invites a
 * second value.
 */
export { AVATAR_LIFT, liftFor } from './avatarLift';

interface AnimalAvatarProps {
	avatar: Avatar;
	/** Outer circle size in px (Figma default = 108) */
	size?: number;
	/**
	 * The 2 px outline. `false` where the avatar sits flush with text, as the
	 * outline would read as a 2 px gap. The circle keeps its size.
	 */
	outline?: boolean;
	/**
	 * The soft shadow that lifts the avatar off what is behind it.
	 *
	 * Split out of `outline`, which used to carry both. The call's
	 * arrangements must not have the ring — the Hain packs shapes until they
	 * abut and a ring there reads as a seam — but they do want the lift, and
	 * one flag could not say so. Defaults to `outline`, so every caller that
	 * asked for both still gets both.
	 *
	 * A string instead of `true` replaces the lift outright. The Hain needs
	 * that: the handoff gives it two explicit shadow stacks, one quiet and
	 * one for the speaker's halo in their own colour, and the halo has to
	 * follow the blob's radius and its tilt — which only this element has.
	 */
	shadow?: boolean | string;
	/**
	 * A CSS `border-radius` from a call arrangement, e.g. the eight-value blob
	 * `ownShape` derives from a participant's name. Omitted everywhere else, so
	 * the avatar stays the circle it is throughout the rest of the app.
	 *
	 * A prop rather than a second component: the artwork, the colours and the
	 * per-icon padding above are the same in a call as anywhere, and the
	 * padding was judged by eye at 104px. Nobody is going to judge it twice.
	 */
	radius?: string;
	/** Degrees the form leans by. The artwork is counter-rotated upright. */
	tilt?: number;
	/**
	 * Whether the avatar paints its own coloured plate behind the artwork.
	 *
	 * Everywhere in ORISO that plate IS the avatar, so it defaults on. The
	 * Einzelgespräch is the exception: the circle's half already carries
	 * that exact colour, making the plate an invisible duplicate — and it
	 * only stays invisible while both are fully opaque. Dim the quiet side
	 * and the duplicate composites darker than its surroundings, leaving a
	 * grey ring behind the animal.
	 */
	filled?: boolean;
}

/**
 * Padding around the artwork, as a share of the avatar's diameter per side.
 * The SVGs are cropped to their artwork, so this alone sets how large an
 * animal reads. 16% suits most of the set; flat or delicate motifs look too
 * small at 16% and get less padding (owner, 2026-09-24, judged at 104px).
 * Keys are SVG file names without extension, lower-case.
 */
export const DEFAULT_ICON_PADDING = 0.16;
export const ICON_PADDING: Readonly<Record<string, number>> = {
	alpaca: 0.14,
	dolphin: 0.12,
	giraffe: 0.12,
	nightingale: 0.12,
	turtle: 0.12
};

/** Padding for one SVG file; unknown or missing names get the default. */
export const iconPaddingFor = (file?: string | null): number =>
	(file && ICON_PADDING[file.replace(/\.svg$/i, '').toLowerCase()]) ||
	DEFAULT_ICON_PADDING;

/**
 * Share of the diameter the artwork fills for a given padding. The padding
 * values above were judged on a 104px avatar with a 2px border (~4% of the
 * diameter); expressing them as a fraction keeps that look at every size,
 * including the 24px avatar inside UserAvatar's ring, where a plain
 * percentage of the size would leave the animal at ~50%.
 */
const BORDER_SHARE_AT_REFERENCE = 0.04;
const artworkFraction = (padding: number) =>
	1 - 2 * padding - BORDER_SHARE_AT_REFERENCE;

/**
 * Circular generated avatar. The SVG itself is loaded on demand and recolored
 * by the shared anonymous-name engine so light and dark backgrounds stay legible.
 */
export const AnimalAvatar: React.FC<AnimalAvatarProps> = ({
	avatar,
	size = AVATAR_SIZES.illustration,
	outline = true,
	shadow,
	radius,
	tilt,
	filled = true
}) => {
	const [avatarHtml, setAvatarHtml] = useState<string | null>(null);
	const borderWidth = outline ? 2 : 0;
	const lifted = shadow ?? outline;
	const boxShadow =
		typeof lifted === 'string' ? lifted : lifted ? liftFor(size) : 'none';
	// A small floor only. The old 8px floor above 60px dates from SVGs with
	// built-in margins; now it would clamp the per-icon overrides at 64px
	// (LiveChatAccess, mobile AskerInfo) to the same padding as the default.
	const minPadding = 2;
	// The border is subtracted first, or small ringed avatars (24px in
	// UserAvatar) shrink to ~50%.
	const fraction = artworkFraction(iconPaddingFor(avatar.file));
	const padding = Math.max(
		minPadding,
		Math.round((size * (1 - fraction) - borderWidth * 2) / 2)
	);
	const innerSize = Math.max(0, size - padding * 2 - borderWidth * 2);

	useEffect(() => {
		let canceled = false;
		setAvatarHtml(null);
		renderAvatarSvg(avatar)
			.then((html) => {
				if (!canceled) {
					setAvatarHtml(html);
				}
			})
			.catch(() => {
				if (!canceled) {
					setAvatarHtml(null);
				}
			});

		return () => {
			canceled = true;
		};
	}, [avatar]);

	return (
		<div
			// Which animal is drawn, as the counsellor avatar names its pick.
			data-avatar-id={avatar.file?.replace(/\.svg$/i, '').toLowerCase()}
			style={{
				display: 'flex',
				padding,
				justifyContent: 'center',
				alignItems: 'center',
				borderRadius: radius ?? size / 2,
				transform:
					tilt === undefined ? undefined : `rotate(${tilt}deg)`,
				background: filled ? avatar.bg : 'transparent',
				width: size,
				height: size,
				boxSizing: 'border-box',
				border: outline ? `${borderWidth}px solid #c4c7c8` : 0,
				// Scaled by the avatar's own size unless a caller hands over
				// an exact stack: at 104px and below the scaled value is
				// byte-for-byte the judged one, so nothing in the app moves.
				boxShadow,
				overflow: 'hidden',
				flexShrink: 0
			}}
		>
			<div
				style={{
					width: innerSize,
					height: innerSize,
					position: 'relative',
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					overflow: 'visible',
					// A leaning form is the design; a leaning animal is not.
					transform:
						tilt === undefined ? undefined : `rotate(${-tilt}deg)`
				}}
				aria-hidden="true"
				dangerouslySetInnerHTML={
					avatarHtml ? { __html: avatarHtml } : undefined
				}
			/>
		</div>
	);
};
