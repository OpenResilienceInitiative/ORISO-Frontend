import * as React from 'react';
import { useMemo, useRef, useSyncExternalStore } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import Lottie, { LottieRefCurrentProps } from 'lottie-react';
import {
	readCssColor,
	recolorLottieAccent
} from '../emptyState/lottieColorUtils';
import { THEME_APPLIED_EVENT } from '../../utils/theme/themeEvents';
import scanAnimation from '../../resources/animations/aiImageCheck/scan.json';
import './aiImageScanAnimation.styles.scss';

const ACCENT_VAR = '--m3-primary';
const BASE_VAR = '--m3-on-surface';
const DEFAULT_ACCENT = '#a5000a';
const DEFAULT_BASE = '#1a1c1e';
/** Mid-sweep: the beam crosses the middle, the still frame still reads as "looking". */
const STILL_FRAME = 22;

const subscribeToPalette = (refresh: () => void) => {
	window.addEventListener(THEME_APPLIED_EVENT, refresh);
	return () => window.removeEventListener(THEME_APPLIED_EVENT, refresh);
};

/**
 * The AI image check looking a picture over: viewfinder corners on the whole
 * frame, a beam sweeping across it and focus boxes lighting up where it looks.
 *
 * The one animation that loops (product owner, 10 Dec 2026): it lasts exactly
 * as long as the check, which has no known duration, and stops with the
 * verdict because the gate replaces it. Reduced motion shows a still frame.
 * Source: `resources/animations/aiImageCheck/scan.json`; #33cccc is the accent
 * the theme recolours, so the file can be redrawn in any Lottie editor.
 */
export const AiImageScanAnimation = () => {
	const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
	const lottieRef = useRef<LottieRefCurrentProps | null>(null);
	const [accent, base] = useSyncExternalStore(
		subscribeToPalette,
		() =>
			`${readCssColor(ACCENT_VAR, DEFAULT_ACCENT)} ${readCssColor(BASE_VAR, DEFAULT_BASE)}`,
		() => `${DEFAULT_ACCENT} ${DEFAULT_BASE}`
	).split(' ');
	const animationData = useMemo(
		() => recolorLottieAccent(scanAnimation, accent, base),
		[accent, base]
	);

	return (
		<div
			className="aiImageScan"
			aria-hidden="true"
			data-loop={reduceMotion ? 'false' : 'true'}
		>
			<Lottie
				key={reduceMotion ? 'still' : 'animated'}
				animationData={animationData}
				autoplay={!reduceMotion}
				loop={!reduceMotion}
				lottieRef={lottieRef}
				onDOMLoaded={() => {
					if (reduceMotion) {
						lottieRef.current?.goToAndStop(STILL_FRAME, true);
					}
				}}
				rendererSettings={{ preserveAspectRatio: 'xMidYMid slice' }}
			/>
		</div>
	);
};
