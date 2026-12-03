import {
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore
} from 'react';
import './loginMatrixFeedback.scss';

type Scene = ReturnType<
	typeof import('./loginMatrixDissolve').startLoginMatrix
>;

const preference = () =>
	window.matchMedia?.('(prefers-reduced-motion: reduce)');
const reduced = () => preference()?.matches ?? false;
const subscribe = (notify: () => void) => {
	const query = preference();
	query?.addEventListener?.('change', notify);
	return () => query?.removeEventListener?.('change', notify);
};
const load = () => import('./loginMatrixDissolve');

export function warmLoginMatrix() {
	if (!reduced())
		void load()
			.then(({ warmSigns }) => warmSigns())
			.catch(() => undefined);
}

/** Feedback never gates authentication. An error, a new attempt, or unmount restores the original translated nodes (after a short fade). */
export function useLoginMatrixFeedback(
	ref: RefObject<HTMLElement | null>,
	pending: boolean
) {
	const reduce = useSyncExternalStore(subscribe, reduced, () => true);
	const scene = useRef<Scene | null>(null);
	const [running, setRunning] = useState(false);
	const active = pending && !reduce;
	useLayoutEffect(() => {
		const host = ref.current;
		if (!host) return;
		host.dataset.matrixPhase = pending ? 'loading' : 'idle';
		return () => {
			delete host.dataset.matrixPhase;
		};
	}, [ref, pending]);

	useLayoutEffect(() => {
		const host = ref.current;
		if (!active || !host) return;
		let stopped = false;
		const pressed = performance.now();
		// The signs answer the press and stay as long as loading takes
		// (#2774). The scene builds one piece per frame from the next frame
		// on, so the press frame itself stays short.
		const frame = window.requestAnimationFrame(() => {
			void load()
				.then(({ startLoginMatrix }) => {
					if (stopped || host.dataset.matrixPhase !== 'loading')
						return;
					scene.current = startLoginMatrix(host, pressed);
					setRunning(true);
				})
				.catch(() => undefined);
		});
		return () => {
			stopped = true;
			window.cancelAnimationFrame(frame);
			// The signs fade back into the page; a new attempt or the form
			// leaving finishes that at once (see `startLoginMatrix`).
			scene.current?.leave();
			scene.current = null;
			setRunning(false);
		};
	}, [active, ref]);
	return active && running;
}
