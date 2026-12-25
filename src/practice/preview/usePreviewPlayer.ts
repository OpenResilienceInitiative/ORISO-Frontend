import { useCallback, useEffect, useRef, useState } from 'react';

/** One picture of the scene and how long it stays at 1×. */
export interface PreviewStep<Id extends string = string> {
	id: Id;
	durationMs: number;
}

export type PreviewSpeed = 1 | 2;

export interface PreviewPlayer<Id extends string = string> {
	index: number;
	step: PreviewStep<Id>;
	steps: readonly PreviewStep<Id>[];
	playing: boolean;
	speed: PreviewSpeed;
	isLast: boolean;
	play: () => void;
	pause: () => void;
	restart: () => void;
	setSpeed: (speed: PreviewSpeed) => void;
	goTo: (id: Id) => void;
}

/**
 * Plays a preview scene step by step (P0 Übungen). Slow on purpose: a step
 * stays long enough to read it; 2× is for a second look. The last step holds
 * and the player stops there. Pure local state: no timer outlives the
 * component, nothing leaves the browser.
 */
export const usePreviewPlayer = <Id extends string>(
	steps: readonly PreviewStep<Id>[],
	{ autoplay = true }: { autoplay?: boolean } = {}
): PreviewPlayer<Id> => {
	const [index, setIndex] = useState(0);
	const [playing, setPlaying] = useState(autoplay);
	const [speed, setSpeed] = useState<PreviewSpeed>(1);
	const isLast = index >= steps.length - 1;
	// How long the current step has shown so far, at 1×: a pause or a
	// speed change resumes with the rest of the step, not all of it.
	const elapsed = useRef(0);
	const shownIndex = useRef(index);

	useEffect(() => {
		if (shownIndex.current !== index) {
			shownIndex.current = index;
			elapsed.current = 0;
		}
		if (!playing || isLast) return undefined;
		const remaining = Math.max(
			0,
			steps[index].durationMs - elapsed.current
		);
		const started = Date.now();
		const timer = window.setTimeout(() => {
			const next = Math.min(index + 1, steps.length - 1);
			setIndex(next);
			// The last step holds: the player stops there.
			if (next >= steps.length - 1) setPlaying(false);
		}, remaining / speed);
		return () => {
			window.clearTimeout(timer);
			elapsed.current += (Date.now() - started) * speed;
		};
	}, [playing, isLast, index, speed, steps]);

	const restart = useCallback(() => {
		elapsed.current = 0;
		setIndex(0);
		setPlaying(true);
	}, []);

	const goTo = useCallback(
		(id: Id) => {
			const next = steps.findIndex((step) => step.id === id);
			if (next < 0) return;
			elapsed.current = 0;
			setIndex(next);
		},
		[steps]
	);

	return {
		index,
		step: steps[index],
		steps,
		// A jump to the last step stops the player too.
		playing: playing && !isLast,
		speed,
		isLast,
		play: () => (isLast ? restart() : setPlaying(true)),
		pause: () => setPlaying(false),
		restart,
		setSpeed,
		goTo
	};
};
