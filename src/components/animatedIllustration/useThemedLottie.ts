import { useMemo, useSyncExternalStore } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import {
	readCssColor,
	recolorLottieAccent
} from '../emptyState/lottieColorUtils';
import { THEME_APPLIED_EVENT } from '../../utils/theme/themeEvents';

const subscribeToPalette = (refresh: () => void) => {
	window.addEventListener(THEME_APPLIED_EVENT, refresh);
	return () => window.removeEventListener(THEME_APPLIED_EVENT, refresh);
};

export interface ThemedLottieOptions<T extends Record<string, any>> {
	/** Source Lottie JSON with the #33cccc accent and #000000 base roles. */
	animationData: T;
	/** CSS custom property the accent role is recoloured to. */
	accentColorVar: string;
	/** CSS custom property the base (secondary) role is recoloured to. */
	baseColorVar: string;
	/** Used when the token does not resolve to a #rrggbb value. */
	fallbackAccentColor: string;
	fallbackBaseColor: string;
}

export interface ThemedLottie<T extends Record<string, any>> {
	/** The source recoloured to the current palette; stable until it changes. */
	animationData: T;
	accentColor: string;
	baseColor: string;
	/** The user asked for reduced motion: show a still, never play. */
	reduceMotion: boolean;
}

/**
 * Shared theming for every Lottie player: reads the palette tokens, follows
 * theme and colour-scheme changes (`THEME_APPLIED_EVENT`), recolours the
 * animation's source roles and reports prefers-reduced-motion. Playback
 * (speed, looping, the still frame) stays with the player that renders it.
 */
export const useThemedLottie = <T extends Record<string, any>>({
	accentColorVar,
	animationData,
	baseColorVar,
	fallbackAccentColor,
	fallbackBaseColor
}: ThemedLottieOptions<T>): ThemedLottie<T> => {
	const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
	// One string snapshot so useSyncExternalStore compares by value;
	// readCssColor only ever returns #rrggbb, so the space is a safe separator.
	const [accentColor, baseColor] = useSyncExternalStore(
		subscribeToPalette,
		() =>
			`${readCssColor(accentColorVar, fallbackAccentColor)} ${readCssColor(baseColorVar, fallbackBaseColor)}`,
		() => `${fallbackAccentColor} ${fallbackBaseColor}`
	).split(' ');
	const themedAnimationData = useMemo(
		() => recolorLottieAccent(animationData, accentColor, baseColor),
		[accentColor, animationData, baseColor]
	);

	return {
		accentColor,
		animationData: themedAnimationData,
		baseColor,
		reduceMotion
	};
};
