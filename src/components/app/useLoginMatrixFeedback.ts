import {
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore
} from 'react';
import './loginMatrixFeedback.scss';
import { LOGIN_MATRIX_BUILD_AFTER_MS } from './loginMatrixTiming';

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
		// Nothing of the scene shows before `values`; build it only shortly
		// before that, so a quick answer never pays for it (#2688).
		const timer = window.setTimeout(() => {
			void load()
				.then(({ startLoginMatrix }) => {
					if (stopped || host.dataset.matrixPhase !== 'loading')
						return;
					scene.current = startLoginMatrix(host, pressed);
					setRunning(true);
				})
				.catch(() => undefined);
		}, LOGIN_MATRIX_BUILD_AFTER_MS);
		return () => {
			stopped = true;
			window.clearTimeout(timer);
			// The signs fade back into the page; a new attempt or the form
			// leaving finishes that at once (see `startLoginMatrix`).
			scene.current?.leave();
			scene.current = null;
			setRunning(false);
		};
	}, [active, ref]);
	return active && running;
}
