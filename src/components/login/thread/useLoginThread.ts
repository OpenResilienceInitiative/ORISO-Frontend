import {
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore
} from 'react';
import type { LoginThread } from './loginThread';
import { loginThreadSupport, watchThreadSupport } from './threadSupport';
import './loginThread.scss';

const load = () => import('./loginThread');
/** The code field shows itself when the drawing has not loaded by then. */
const REVEAL_LOADS_WITHIN_MS = 800;

/**
 * What answers a pending sign-in: the red thread, or, where the thread cannot
 * run, the button naming the step (`progress` with a line, `still` without
 * any motion).
 */
export type LoginFeedback = 'thread' | 'progress' | 'still';

/**
 * Draws the red thread over the page of `ref` while `pending`, and reveals the
 * one-time code field once `codeShown`. It never gates authentication: it
 * starts two frames after the press, when the request is already out.
 */
export function useLoginThread(
	ref: RefObject<HTMLElement | null>,
	pending: boolean,
	codeShown: boolean
) {
	const support = useSyncExternalStore(
		watchThreadSupport,
		loginThreadSupport,
		() => 'weak' as const
	);
	const [failed, setFailed] = useState(false);
	const feedback: LoginFeedback =
		support === 'reduced'
			? 'still'
			: support === 'weak' || failed
				? 'progress'
				: 'thread';
	const draws = feedback === 'thread';
	const thread = useRef<LoginThread | null>(null);

	useLayoutEffect(() => {
		const form = ref.current;
		if (!pending || !draws || !form) return;
		const pressed = performance.now();
		let stopped = false;
		let second = 0;
		const first = window.requestAnimationFrame(() => {
			second = window.requestAnimationFrame(() => {
				const fail = () => setFailed(true);
				void load()
					.then(({ startLoginThread }) => {
						if (stopped) return;
						thread.current = startLoginThread(form, pressed, fail);
						if (!thread.current) fail();
					})
					.catch(fail);
			});
		});
		return () => {
			stopped = true;
			window.cancelAnimationFrame(first);
			window.cancelAnimationFrame(second);
			thread.current?.stop(true);
			thread.current = null;
		};
	}, [ref, pending, draws]);

	// Before the first paint, so the field's outline never flashes up.
	const reveals = codeShown && draws;
	useLayoutEffect(() => {
		const form = ref.current;
		const row = form?.querySelector<HTMLElement>('.loginForm__otp');
		if (!reveals || !form || !row) return;
		row.dataset.reveal = '';
		let end: (() => void) | undefined;
		let over = false;
		const stop = () => {
			over = true;
			window.clearTimeout(deadline);
			row.removeEventListener('input', stop);
			end?.();
			delete row.dataset.reveal;
		};
		// The code may still be loading: typing ends the reveal before it has
		// begun, and a slow network never leaves the field without its outline.
		row.addEventListener('input', stop);
		const deadline = window.setTimeout(stop, REVEAL_LOADS_WITHIN_MS);
		void load()
			.then(({ revealLoginCode }) => {
				if (over) return;
				window.clearTimeout(deadline);
				end = revealLoginCode(form);
			})
			.catch(stop);
		return stop;
	}, [ref, reveals]);

	useEffect(() => () => thread.current?.stop(false), []);

	return {
		feedback,
		warm: useCallback(() => {
			if (draws)
				void load()
					.then(({ warmLoginThread }) => warmLoginThread())
					.catch(() => undefined);
		}, [draws]),
		seal: useCallback(() => thread.current?.seal(), []),
		mark: useCallback(() => thread.current?.mark(), [])
	};
}
