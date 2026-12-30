// Draws the sign-in thread off the main thread: the page itself stays as it
// is, this is one transparent layer above it. The same worker carries the
// thread on in the next document (app.html), at the same point in time.
import {
	LINE_AT_MS,
	type ThreadPath,
	type ThreadPicture,
	type ThreadScene,
	cipherAlong,
	cipherShare,
	SEAL_SIGNS,
	sealSign,
	REVEAL_END_MS,
	layReveal,
	layThread,
	revealSign,
	smooth,
	threadGlow
} from './threadScene';

export type ThreadToWorker =
	| {
			type: 'start';
			canvas: OffscreenCanvas;
			scale: number;
			scene: ThreadScene;
			picture: ThreadPicture;
			/** Typed values are sealed already (the next document). */
			sealed?: boolean;
			pressedAt: number;
			/** The main thread's `performance.timeOrigin`, to share one clock. */
			timeOrigin: number;
	  }
	/** Accepted: signs take the place of the typed values. */
	| { type: 'seal' }
	| { type: 'stop' };

export type ThreadFromWorker =
	/** `url` and `module`: how the next document starts this worker again. */
	| { type: 'ready'; url: string; module: boolean }
	| { type: 'perf'; frameMs: number; intervalMs: number }
	/** The code field's reveal has ended. */
	| { type: 'done' };

type Scope = {
	postMessage(message: ThreadFromWorker): void;
	onmessage: ((event: MessageEvent<ThreadToWorker>) => void) | null;
	requestAnimationFrame?(callback: (time: number) => void): number;
	readonly location: { href: string };
	importScripts?(...urls: string[]): void;
};
/** The worker's own global, which the DOM types describe as a window. */
declare const self: Scope;
const scope = self;
const nextFrame = (callback: () => void) =>
	scope.requestAnimationFrame
		? scope.requestAnimationFrame(callback)
		: setTimeout(callback, 16);

/** `importScripts()` without a script does nothing, but a module refuses it. */
const isModule = () => {
	try {
		scope.importScripts?.();
		return false;
	} catch {
		return true;
	}
};

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const SHADES = 14;
let running = false;
/** When the values were sealed, on this worker's clock; 0: not yet. */
let sealedAt = 0;
const SEAL_MS = 420;

type Start = Extract<ThreadToWorker, { type: 'start' }>;

/** The thread, its bright ends, and the characters it turns over. */
function threadPainter(
	ctx: OffscreenCanvasRenderingContext2D,
	scene: ThreadScene
) {
	const thread = layThread(scene);
	const ciphers = cipherAlong(scene.glyphs, thread.sides);
	const inside = (
		x: number,
		y: number,
		r: { x: number; y: number; w: number; h: number }
	) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
	const marks = thread.sides.map((side) =>
		Uint8Array.from({ length: side.count }, (_, i) =>
			scene.notches.some((n) => inside(side.x[i], side.y[i], n))
				? 2
				: scene.stage.some((s) => inside(side.x[i], side.y[i], s))
					? 1
					: 0
		)
	);
	const inks = [scene.ink, scene.stageInk];

	const line = (side: ThreadPath, mark: Uint8Array, t: number) => {
		const shades: (Path2D | undefined)[] = [];
		for (let i = 1; i < side.count; i++) {
			const age = t - side.at[i];
			if (age < 0) break;
			if (age > 2600 || mark[i] === 2) continue;
			const shade = Math.round(threadGlow(age) * SHADES);
			if (!shade) continue;
			const key = shade * 2 + mark[i];
			const path = (shades[key] ??= new Path2D());
			path.moveTo(side.x[i - 1], side.y[i - 1]);
			path.lineTo(side.x[i], side.y[i]);
		}
		ctx.lineWidth = 1.75;
		shades.forEach((path, key) => {
			if (!path) return;
			ctx.globalAlpha = (key >> 1) / SHADES;
			ctx.strokeStyle = inks[key & 1];
			ctx.stroke(path);
		});
	};

	const head = (side: ThreadPath, mark: Uint8Array, t: number) => {
		if (t < LINE_AT_MS || t > side.at[side.count - 1]) return;
		let lo = 0;
		let hi = side.count - 1;
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1;
			if (side.at[mid] <= t) lo = mid;
			else hi = mid - 1;
		}
		if (mark[lo] === 2) return;
		const x = side.x[lo];
		const y = side.y[lo];
		const come = smooth((t - LINE_AT_MS) / 260);
		ctx.fillStyle = inks[mark[lo]];
		ctx.globalAlpha = 0.1 * come;
		ctx.beginPath();
		ctx.arc(x, y, 7, 0, Math.PI * 2);
		ctx.fill();
		ctx.globalAlpha = come;
		ctx.beginPath();
		ctx.arc(x, y, 2.1, 0, Math.PI * 2);
		ctx.fill();
	};

	const cycle = (t: number) => {
		thread.sides.forEach((side, i) => line(side, marks[i], t));
		thread.sides.forEach((side, i) => head(side, marks[i], t));
		const sealing = sealedAt ? (performance.now() - sealedAt) / SEAL_MS : 0;
		for (const cipher of ciphers) {
			if (sealing > 0 && scene.glyphs[cipher.glyph].typed) continue;
			const age = t - cipher.from;
			const share = cipherShare(age, cipher.ms);
			if (share <= 0) continue;
			const glyph = scene.glyphs[cipher.glyph];
			ctx.globalAlpha = share;
			ctx.fillStyle = glyph.back;
			ctx.fillRect(glyph.x - 0.5, glyph.y, glyph.w + 1, glyph.h);
			ctx.fillStyle = scene.ink;
			ctx.font = `${glyph.weight} ${(glyph.size * 0.86).toFixed(1)}px ${MONO}`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(
				String(cipher.digits[age < cipher.ms * 0.5 ? 0 : 1]),
				glyph.x + glyph.w / 2,
				glyph.y + glyph.h / 2 + glyph.size * 0.04
			);
		}
		// Where the two ends meet, the field answers once, softly.
		scene.fields.forEach((field, i) => {
			const age = t - thread.meets[i];
			if (age < 0 || age > 1100) return;
			ctx.globalAlpha =
				0.05 * smooth(age / 180) * (1 - smooth(age / 1100));
			ctx.fillStyle = scene.ink;
			ctx.beginPath();
			ctx.roundRect(field.x, field.y, field.w, field.h, field.r);
			ctx.fill();
		});
	};

	const seals = (t: number) => {
		if (!sealedAt) return;
		const come = smooth((performance.now() - sealedAt) / SEAL_MS - 0.3);
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		scene.seals.forEach(({ x, y, size, color }, field) => {
			ctx.font = `500 ${(size * 0.86).toFixed(1)}px ${MONO}`;
			ctx.fillStyle = color;
			ctx.globalAlpha = 0.62 * come;
			for (let i = 0; i < SEAL_SIGNS; i++)
				ctx.fillText(
					String(sealSign(field, i, t)),
					x + i * size * 0.7,
					y + size * 0.04
				);
		});
	};

	return (t: number) => {
		seals(t);
		const since = t - LINE_AT_MS;
		const round = Math.max(0, Math.floor(since / thread.period));
		if (round > 0) cycle(t - (round - 1) * thread.period);
		cycle(t - round * thread.period);
	};
}

/** The code field: the outline draws itself, six signs flicker and go. */
function codePainter(
	ctx: OffscreenCanvasRenderingContext2D,
	scene: ThreadScene
) {
	const { sides, meetAt } = layReveal(scene);
	const hidden = (x: number, y: number) =>
		scene.notches.some(
			(n) => x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h
		);
	const shown = sides.map((side) =>
		Array.from(side.x, (x, i) => !hidden(x, side.y[i]))
	);
	return (t: number) => {
		const field = scene.fields[0];
		const leave = 1 - smooth((t - meetAt - 140) / 260);
		ctx.strokeStyle = scene.ink;
		ctx.fillStyle = scene.ink;
		sides.forEach((side, s) => {
			const path = new Path2D();
			let last = 0;
			for (let i = 1; i < side.count && side.at[i] <= t; i++) {
				last = i;
				if (!shown[s][i]) continue;
				path.moveTo(side.x[i - 1], side.y[i - 1]);
				path.lineTo(side.x[i], side.y[i]);
			}
			ctx.globalAlpha = leave;
			ctx.lineWidth = 2;
			ctx.stroke(path);
			if (t < meetAt && last && shown[s][last]) {
				ctx.globalAlpha = 0.1;
				ctx.beginPath();
				ctx.arc(side.x[last], side.y[last], 7, 0, Math.PI * 2);
				ctx.fill();
				ctx.globalAlpha = 1;
				ctx.beginPath();
				ctx.arc(side.x[last], side.y[last], 2.1, 0, Math.PI * 2);
				ctx.fill();
			}
		});
		const age = t - meetAt;
		if (age > 0) {
			ctx.globalAlpha =
				0.05 * smooth(age / 140) * (1 - smooth(age / 540));
			ctx.beginPath();
			ctx.roundRect(field.x, field.y, field.w, field.h, field.r);
			ctx.fill();
		}
		if (scene.code) {
			const { x, y, size } = scene.code;
			ctx.font = `500 ${size}px ${MONO}`;
			ctx.textAlign = 'left';
			ctx.textBaseline = 'middle';
			for (let i = 0; i < 6; i++) {
				const { share, digit } = revealSign(i, t);
				if (share <= 0) continue;
				ctx.globalAlpha = 0.6 * share;
				ctx.fillText(String(digit), x + i * (size * 0.62 + 4), y);
			}
		}
	};
}

function start({
	canvas,
	scale,
	scene,
	picture,
	sealed,
	pressedAt,
	timeOrigin
}: Start) {
	const ctx = canvas.getContext('2d')!;
	const zero = pressedAt + timeOrigin - performance.timeOrigin;
	const paint = (picture === 'code' ? codePainter : threadPainter)(
		ctx,
		scene
	);
	if (sealed) sealedAt = performance.now() - SEAL_MS * 2;
	let frames = 0;
	let first = 0;
	let busy = 0;
	running = true;
	const frame = () => {
		if (!running) return;
		const now = performance.now();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		paint(now - zero);
		if (picture === 'code' && now - zero > REVEAL_END_MS) {
			running = false;
			scope.postMessage({ type: 'done' });
			return;
		}
		frames++;
		if (frames === 1) {
			first = now;
			scope.postMessage({
				type: 'ready',
				url: scope.location.href,
				module: isModule()
			});
		}
		busy += performance.now() - now;
		if (frames === 40)
			scope.postMessage({
				type: 'perf',
				frameMs: busy / frames,
				intervalMs: (now - first) / (frames - 1)
			});
		nextFrame(frame);
	};
	frame();
}

scope.onmessage = ({ data }) => {
	if (data.type === 'start') start(data);
	else if (data.type === 'seal') sealedAt ||= performance.now();
	else running = false;
};
