import clsx from 'clsx';
import * as React from 'react';
import { useEffect, useReducer, useRef } from 'react';
import { THEME_APPLIED_EVENT } from '../../utils/theme/themeEvents';
import './orbitalTrails.styles.scss';

const CANVAS_SIZE = 480;
const TWO_PI = Math.PI * 2;
const RADII = [36, 72, 108] as const;
const CENTERS = [
	[120, 120],
	[360, 120],
	[360, 360],
	[120, 360]
] as const;
/* The single loader: one system in the middle, its orbits doubled so it
   fills the same canvas the grid of four does. */
const SINGLE_CENTER = [240, 240] as const;
const SINGLE_RADII = RADII.map((radius) => radius * 2);
const MAX_FRAMES = 1200;
/* Layout jitter below this does not rebuild the canvases. */
const RESIZE_THRESHOLD = 4;

/* The width the backing store is drawn for: the shown width, capped at the
   canvas size; a box without a size yet keeps the full canvas. */
const drawnWidth = (shownWidth: number) =>
	shownWidth > 0 ? Math.min(shownWidth, CANVAS_SIZE) : CANVAS_SIZE;

export type OrbitalPalette = 'brand' | 'mixed' | 'neutral';
/** `grid`: four systems, the original sketch. `single`: one, centred. */
export type OrbitalVariant = 'grid' | 'single';

export interface OrbitalSystem {
	center: readonly [number, number];
	radii: readonly number[];
	angles: [number, number, number];
	increments: [number, number, number];
}

export interface OrbitalTrailsProps {
	label: string;
	palette?: OrbitalPalette;
	variant?: OrbitalVariant;
	seed?: number;
	/** Pre-renders the animation so snapshot stories can show a developed state. */
	warmupFrames?: number;
	/** Leaves the canvas at its pre-rendered state instead of animating it. */
	paused?: boolean;
	className?: string;
}

const seededRandom = (seed: number) => {
	let state = seed >>> 0;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 4294967296;
	};
};

export const createOrbitalSystems = (
	seed: number,
	variant: OrbitalVariant = 'grid'
): OrbitalSystem[] => {
	const random = seededRandom(seed);
	const layout: {
		center: readonly [number, number];
		radii: readonly number[];
	}[] =
		variant === 'single'
			? [{ center: SINGLE_CENTER, radii: SINGLE_RADII }]
			: CENTERS.map((center) => ({ center, radii: RADII }));

	return layout.map(({ center, radii }) => ({
		center,
		radii,
		angles: [random() * TWO_PI, random() * TWO_PI, random() * TWO_PI] as [
			number,
			number,
			number
		],
		increments: [0, 1, 2].map(() => {
			const magnitude = 0.012 + random() * 0.053;
			return random() < 0.5 ? -magnitude : magnitude;
		}) as [number, number, number]
	}));
};

const cssVariable = (
	styles: CSSStyleDeclaration,
	name: string,
	fallback: string
) => styles.getPropertyValue(name).trim() || fallback;

const cssOpacity = (
	styles: CSSStyleDeclaration,
	name: string,
	fallback: number
) => {
	const value = Number(cssVariable(styles, name, String(fallback)));
	return Number.isFinite(value) && value >= 0 && value <= 1
		? value
		: fallback;
};

interface OrbitalOpacity {
	trail: number;
	orbit: number;
	dot: number;
}

const drawFrame = (
	context: CanvasRenderingContext2D,
	trailsContext: CanvasRenderingContext2D,
	trailsCanvas: HTMLCanvasElement,
	systems: OrbitalSystem[],
	colors: string[],
	opacity: OrbitalOpacity
) => {
	systems.forEach((system, systemIndex) => {
		const color = colors[systemIndex % colors.length];
		const points = system.radii.map((radius, orbitIndex) => ({
			x: system.center[0] + radius * Math.cos(system.angles[orbitIndex]),
			y: system.center[1] + radius * Math.sin(system.angles[orbitIndex])
		}));

		trailsContext.strokeStyle = color;
		trailsContext.lineWidth = 0.65;
		trailsContext.globalAlpha = opacity.trail;
		trailsContext.beginPath();
		points.forEach((point, pointIndex) => {
			if (pointIndex === 0) trailsContext.moveTo(point.x, point.y);
			else trailsContext.lineTo(point.x, point.y);
		});
		trailsContext.closePath();
		trailsContext.stroke();
	});

	// Replace the visible frame while retaining accumulated trails separately.
	// Both canvases stay transparent so any surface can show through.
	context.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
	context.globalAlpha = 1;
	context.drawImage(trailsCanvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE);

	systems.forEach((system, systemIndex) => {
		const color = colors[systemIndex % colors.length];
		const points = system.radii.map((radius, orbitIndex) => ({
			x: system.center[0] + radius * Math.cos(system.angles[orbitIndex]),
			y: system.center[1] + radius * Math.sin(system.angles[orbitIndex])
		}));
		context.strokeStyle = color;
		context.lineWidth = 0.75;

		system.radii.forEach((radius, orbitIndex) => {
			context.globalAlpha = opacity.orbit;
			context.beginPath();
			context.arc(system.center[0], system.center[1], radius, 0, TWO_PI);
			context.stroke();

			context.fillStyle = color;
			context.globalAlpha = opacity.dot;
			context.beginPath();
			context.arc(
				points[orbitIndex].x,
				points[orbitIndex].y,
				1.8,
				0,
				TWO_PI
			);
			context.fill();

			system.angles[orbitIndex] += system.increments[orbitIndex];
		});
	});

	context.globalAlpha = 1;
	trailsContext.globalAlpha = 1;
};

export const OrbitalTrails = ({
	label,
	palette = 'brand',
	variant = 'grid',
	seed = 17,
	warmupFrames = 0,
	paused = false,
	className
}: OrbitalTrailsProps) => {
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [themeVersion, refreshTheme] = useReducer(
		(version: number) => version + 1,
		0
	);
	const sizedWidthRef = useRef(0);
	const [sizeVersion, refreshSize] = useReducer(
		(version: number) => version + 1,
		0
	);

	useEffect(() => {
		window.addEventListener(THEME_APPLIED_EVENT, refreshTheme);
		return () =>
			window.removeEventListener(THEME_APPLIED_EVENT, refreshTheme);
	}, []);

	/* The canvases are sized once per drawing; when the box later grows or
	   shrinks (phone turned, window widened) they would be stretched and
	   blurry, so re-size and restart them once the width really changes. */
	useEffect(() => {
		const root = rootRef.current;
		if (!root || typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(() => {
			const width = drawnWidth(root.getBoundingClientRect().width);
			if (Math.abs(width - sizedWidthRef.current) > RESIZE_THRESHOLD) {
				refreshSize();
			}
		});
		observer.observe(root);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		const root = rootRef.current;
		const canvas = canvasRef.current;
		const context = canvas?.getContext('2d');
		if (!root || !canvas || !context) return;
		const trailsCanvas = document.createElement('canvas');
		const trailsContext = trailsCanvas.getContext('2d');
		if (!trailsContext) return;

		const styles = window.getComputedStyle(root);
		const colors = [
			cssVariable(styles, '--orbital-trails-color-1', '#b3261e'),
			cssVariable(styles, '--orbital-trails-color-2', '#77565a'),
			cssVariable(styles, '--orbital-trails-color-3', '#755a2f'),
			cssVariable(styles, '--orbital-trails-color-4', '#49454f')
		];
		const opacity: OrbitalOpacity = {
			trail: cssOpacity(styles, '--oriso-loader-trail-opacity', 0.045),
			orbit: cssOpacity(styles, '--oriso-loader-orbit-opacity', 0.48),
			dot: cssOpacity(styles, '--oriso-loader-dot-opacity', 0.9)
		};
		const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
		/* Only the pixels it is shown at (#2977): the call's "Verbindet …"
		   loader is about 208 px wide, and 480 × pixel ratio drew five times
		   as many pixels as a phone shows, on the main thread, while the call
		   itself starts up. A box without a size yet keeps the full 480. */
		const sizedWidth = drawnWidth(root.getBoundingClientRect().width);
		sizedWidthRef.current = sizedWidth;
		const backing = Math.round(sizedWidth * pixelRatio);
		const scale = backing / CANVAS_SIZE;
		[canvas, trailsCanvas].forEach((target) => {
			target.width = backing;
			target.height = backing;
		});
		context.setTransform(scale, 0, 0, scale, 0, 0);
		trailsContext.setTransform(scale, 0, 0, scale, 0, 0);

		const systems = createOrbitalSystems(seed, variant);
		const initialFrames = Math.min(Math.max(warmupFrames, 0), MAX_FRAMES);
		for (let frame = 0; frame < initialFrames; frame += 1) {
			drawFrame(
				context,
				trailsContext,
				trailsCanvas,
				systems,
				colors,
				opacity
			);
		}

		const reducedMotion = window.matchMedia?.(
			'(prefers-reduced-motion: reduce)'
		).matches;
		if (paused || reducedMotion) {
			if (initialFrames === 0) {
				for (let frame = 0; frame < 180; frame += 1) {
					drawFrame(
						context,
						trailsContext,
						trailsCanvas,
						systems,
						colors,
						opacity
					);
				}
			}
			return;
		}

		let animationFrame = 0;
		let lastFrameTime = 0;
		let drawnFrames = initialFrames;
		let isVisible = true;

		const animate = (time: number) => {
			/* The budget is drawn: the canvas is complete and stays as it is. A
			   loader that waits indefinitely ("Ich warte") must not keep waking
			   the main thread at the refresh rate for nothing. */
			if (drawnFrames >= MAX_FRAMES) return;
			/* Off screen nothing is drawn, so the budget is never reached either:
			   stop here and let the observer restart the loop on the way back. */
			if (!isVisible) {
				animationFrame = 0;
				return;
			}
			if (
				isVisible &&
				document.visibilityState !== 'hidden' &&
				drawnFrames < MAX_FRAMES &&
				time - lastFrameTime >= 30
			) {
				drawFrame(
					context,
					trailsContext,
					trailsCanvas,
					systems,
					colors,
					opacity
				);
				drawnFrames += 1;
				lastFrameTime = time;
			}
			animationFrame = window.requestAnimationFrame(animate);
		};

		/* Pausing off-screen is an optimisation, not a requirement: where the
		   API is missing the loader simply keeps drawing. */
		const observer =
			typeof IntersectionObserver === 'function'
				? new IntersectionObserver(([entry]) => {
						isVisible = entry.isIntersecting;
						if (
							isVisible &&
							animationFrame === 0 &&
							drawnFrames < MAX_FRAMES
						) {
							animationFrame =
								window.requestAnimationFrame(animate);
						}
					})
				: null;
		observer?.observe(root);
		animationFrame = window.requestAnimationFrame(animate);

		return () => {
			observer?.disconnect();
			window.cancelAnimationFrame(animationFrame);
		};
		// Rebuild both canvases on a theme update: accumulated old-colour trails
		// must not remain behind the new tenant colour, even when motion is off,
		// and on a real size change, so the trails are redrawn sharp.
	}, [
		palette,
		paused,
		seed,
		variant,
		warmupFrames,
		themeVersion,
		sizeVersion
	]);

	return (
		<div
			ref={rootRef}
			className={clsx(
				'orbitalTrails',
				`orbitalTrails--${palette}`,
				className
			)}
			role="status"
			aria-label={label}
		>
			<canvas
				ref={canvasRef}
				className="orbitalTrails__canvas"
				width={CANVAS_SIZE}
				height={CANVAS_SIZE}
				aria-hidden="true"
			/>
		</div>
	);
};
