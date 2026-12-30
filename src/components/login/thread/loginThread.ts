// The red thread over the login page while sign-in is pending. The page stays
// as it is; one transparent layer above it is drawn in a worker, so signing in
// never waits for it. It starts after the press, ends with it, and gives way
// to the calm button where a device turns out too slow.
import type { LoginThreadMark } from '../../app/loginHandoverCurtain';
import type { ThreadFromWorker, ThreadToWorker } from './loginThread.worker';
import { tenth } from './measure';
import { collectThreadScene } from './threadCollect';
import {
	LINE_AT_MS,
	type ThreadPicture,
	type ThreadScene,
	layReveal
} from './threadScene';
import { loginThreadSupport } from './threadSupport';

/** loginThread.scss: the line opens into the button again. */
const BUTTON_OPENS_MS = 440;
/** loginForm__otp unfolds in 260 ms (login.styles.scss). */
const ROW_UNFOLDS_MS = 290;
/** Slower than this over the first frames: the calm button takes over. */
const MAX_FRAME_MS = 12;
const MAX_INTERVAL_MS = 34;
/** No first frame by then: the closed button must not stand there still. */
const READY_WITHIN_MS = 1500;

const createWorker = () =>
	new Worker(new URL('./loginThread.worker.ts', import.meta.url), {
		type: 'module'
	});

let warm: Worker | null = null;

/** Loads the worker while the person types, so the press never waits. */
export function warmLoginThread() {
	if (warm || loginThreadSupport() !== 'thread') return;
	try {
		const worker = createWorker();
		// A worker that fails to load before the press must not be used.
		worker.onerror = () => {
			if (warm === worker) warm = null;
		};
		warm = worker;
	} catch {
		warm = null;
	}
}

/** Opens a layer over the page and lets a worker draw `picture` on it. */
function paint(
	scene: ThreadScene,
	picture: ThreadPicture,
	pressedAt: number,
	onMessage: (message: ThreadFromWorker) => void,
	onError: () => void
) {
	const scale = Math.min(window.devicePixelRatio || 1, 2);
	const layer = document.createElement('canvas');
	layer.className = 'loginThreadLayer';
	layer.setAttribute('aria-hidden', 'true');
	layer.style.width = `${scene.width}px`;
	layer.style.height = `${scene.height}px`;
	layer.width = Math.round(scene.width * scale);
	layer.height = Math.round(scene.height * scale);
	document.body.append(layer);
	let worker: Worker | undefined;
	try {
		const canvas = layer.transferControlToOffscreen();
		worker = warm ?? createWorker();
		warm = null;
		worker.onmessage = ({ data }: MessageEvent<ThreadFromWorker>) =>
			onMessage(data);
		worker.onerror = onError;
		worker.postMessage(
			{
				type: 'start',
				canvas,
				scale,
				scene,
				picture,
				pressedAt,
				timeOrigin: performance.timeOrigin
			} satisfies ThreadToWorker,
			[canvas]
		);
	} catch (error) {
		worker?.terminate();
		layer.remove();
		throw error;
	}
	const drawing = worker;
	return {
		post: (message: ThreadToWorker) => drawing.postMessage(message),
		/** Keeps the drawing on the form when the page moves under it. */
		move: ({ x, y }: { x: number; y: number }) => {
			layer.style.transform = `translate(${x}px, ${y}px)`;
		},
		/** Ends the drawing; the layer fades or goes at once. */
		close: (fade: boolean) => {
			drawing.terminate();
			if (!fade) {
				layer.remove();
				return;
			}
			layer.style.opacity = '0';
			window.setTimeout(() => layer.remove(), 220);
		}
	};
}

export interface LoginThread {
	/** Accepted: signs take the place of what the person typed. */
	seal(): void;
	/** What the next document needs to carry the thread on. */
	mark(): LoginThreadMark | undefined;
	/** `restore`: the real form comes back (refused, or a code is needed). */
	stop(restore: boolean): void;
}

export function startLoginThread(
	form: HTMLElement,
	pressedAt: number,
	onFail: () => void
): LoginThread | null {
	const page = form.closest<HTMLElement>('.stageLayout') ?? form;
	const scene = collectThreadScene(page);
	if (!scene) return null;
	let stopped = false;
	let lineTimer = 0;
	const start = form.getBoundingClientRect();
	const shift = { x: 0, y: 0 };
	let source: { url: string; module: boolean } | undefined;
	const thread: LoginThread = {
		seal() {
			// Posted before the first frame, it waits in the worker's queue.
			if (stopped) return;
			form.dataset.sealed = '';
			layer.post({ type: 'seal' });
		},
		mark() {
			if (stopped || !source) return;
			return {
				worker: source.url,
				module: source.module,
				startedAt: Math.round(performance.timeOrigin + pressedAt),
				shift: { ...shift },
				// Not what was typed, and not how long it was.
				scene: JSON.parse(
					JSON.stringify(
						{
							...scene,
							glyphs: scene.glyphs.filter(({ typed }) => !typed)
						},
						(_, value) =>
							Number.isFinite(value) ? tenth(value) : value
					)
				)
			};
		},
		stop(restore) {
			if (stopped) return;
			stopped = true;
			window.clearTimeout(lineTimer);
			window.clearTimeout(readyTimer);
			window.removeEventListener('resize', follow);
			window.removeEventListener('scroll', follow, true);
			layer.close(restore);
			delete form.dataset.thread;
			delete form.dataset.sealed;
			if (!restore) return;
			// The line opens into the button again.
			form.dataset.thread = 'opening';
			window.setTimeout(() => {
				if (form.dataset.thread === 'opening')
					delete form.dataset.thread;
			}, BUTTON_OPENS_MS);
		}
	};
	const fail = () => {
		thread.stop(true);
		onFail();
	};
	const layer = paint(
		scene,
		'signIn',
		pressedAt,
		(message) => {
			if (stopped) return;
			if (message.type === 'ready') {
				source = message;
				window.clearTimeout(readyTimer);
				// The button has closed to the line; the layer draws it on.
				lineTimer = window.setTimeout(
					() => {
						form.dataset.thread = 'on';
					},
					Math.max(0, pressedAt + LINE_AT_MS + 40 - performance.now())
				);
			} else if (
				message.type === 'perf' &&
				(message.frameMs > MAX_FRAME_MS ||
					message.intervalMs > MAX_INTERVAL_MS)
			)
				fail();
		},
		fail
	);
	const readyTimer = window.setTimeout(fail, READY_WITHIN_MS);
	// Turned to another width, the fields stand elsewhere: the calm button
	// takes over. Otherwise the page only moved, e.g. as the keyboard closed.
	const follow = () => {
		if (window.innerWidth !== scene.width) {
			fail();
			return;
		}
		const now = form.getBoundingClientRect();
		shift.x = tenth(now.x - start.x);
		shift.y = tenth(now.y - start.y);
		layer.move(shift);
	};
	window.addEventListener('resize', follow);
	window.addEventListener('scroll', follow, true);
	return thread;
}

/**
 * Reveals the one-time code field in the thread's own hand: once the row has
 * unfolded, the thread draws the field's outline and hands it over to the
 * field's focus ring. The field works from the first moment; typing ends the
 * reveal at once. Returns a function that ends it.
 */
export function revealLoginCode(form: HTMLElement): () => void {
	const row = form.querySelector<HTMLElement>('.loginForm__otp--active');
	if (!row) return () => undefined;
	const timers: number[] = [];
	const later = (run: () => void, ms: number) =>
		timers.push(window.setTimeout(run, ms));
	let layer: ReturnType<typeof paint> | null = null;
	const show = () => delete row.dataset.reveal;
	const end = () => {
		timers.forEach((timer) => window.clearTimeout(timer));
		show();
		row.removeEventListener('input', end);
		layer?.close(true);
		layer = null;
	};
	row.addEventListener('input', end);
	warmLoginThread();
	// Whatever happens to the worker, the field shows itself.
	later(end, ROW_UNFOLDS_MS + 1900);
	later(() => {
		const scene = collectThreadScene(form, 'code');
		if (!scene?.fields.length) {
			end();
			return;
		}
		try {
			layer = paint(
				scene,
				'code',
				performance.now(),
				({ type }) => {
					if (type === 'ready') later(show, layReveal(scene).meetAt);
					else if (type === 'done') end();
				},
				end
			);
		} catch {
			end();
		}
	}, ROW_UNFOLDS_MS);
	return end;
}
