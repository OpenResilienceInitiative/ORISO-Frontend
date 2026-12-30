// The red thread: while sign-in is pending, the button closes to a fine line,
// and that line goes on along the form's own outlines. Pure geometry and
// timing, no DOM and no canvas, so the worker and the unit tests share it.
// Units are CSS pixels and milliseconds since the press.

/** `signIn`: the pending sign-in; `code`: the one-time code field appears. */
export type ThreadPicture = 'signIn' | 'code';

export interface ThreadRect {
	x: number;
	y: number;
	w: number;
	h: number;
	/** Corner radius. */
	r: number;
}

/** One visible character, where it stands on the page. */
export interface ThreadGlyph {
	x: number;
	y: number;
	w: number;
	h: number;
	size: number;
	weight: string;
	color: string;
	/** What lies behind it (the digit covers the character with it). */
	back: string;
	/** Typed by the person; never leaves the login page. */
	typed?: true;
}

export interface ThreadScene {
	width: number;
	height: number;
	button: ThreadRect;
	/** Outlined fields above the button, the nearest first. */
	fields: ThreadRect[];
	/** Labels and texts the thread passes behind: it is not drawn there. */
	notches: ThreadRect[];
	/** Where the one-time code will stand, while its field is revealed. */
	code: { x: number; y: number; size: number } | null;
	/** Where typed values begin: signs stand there once they are sealed. */
	seals: { x: number; y: number; size: number; color: string }[];
	heading: ThreadRect | null;
	/** Pills the thread goes round on a long wait. */
	pill: ThreadRect | null;
	/** Words on the red stage the thread runs under on a long wait. */
	claim: ThreadRect | null;
	lock: ThreadRect | null;
	/** The red areas: the line is light there. */
	stage: ThreadRect[];
	glyphs: ThreadGlyph[];
	/** The button's own colour, and the light one for the stage. */
	ink: string;
	stageInk: string;
}

/** The button has closed to a line (loginThread.scss). */
export const LINE_AT_MS = 520;
/** Half the length of that line, as a share of the button's width. */
export const LINE_HALF = 0.18;

const SAMPLE = 2;

export interface ThreadPath {
	x: Float32Array;
	y: Float32Array;
	/** When the thread's head passes each point. */
	at: Float32Array;
	count: number;
}

/** Lays a path as points `SAMPLE` px apart. */
class Pen {
	readonly xs: number[] = [];
	readonly ys: number[] = [];
	private cx = 0;
	private cy = 0;
	private rest = 0;

	constructor(
		x: number,
		y: number,
		private readonly width: number
	) {
		this.cx = x;
		this.cy = y;
		this.xs.push(x);
		this.ys.push(y);
	}

	get length() {
		return (this.xs.length - 1) * SAMPLE;
	}

	line(x: number, y: number) {
		const dx = x - this.cx;
		const dy = y - this.cy;
		const len = Math.hypot(dx, dy);
		let d = SAMPLE - this.rest;
		while (d <= len) {
			this.xs.push(this.cx + (dx * d) / len);
			this.ys.push(this.cy + (dy * d) / len);
			d += SAMPLE;
		}
		this.rest = len - (d - SAMPLE);
		this.cx = x;
		this.cy = y;
		return this;
	}

	curve(
		ax: number,
		ay: number,
		bx: number,
		by: number,
		x: number,
		y: number,
		steps = 60
	) {
		const sx = this.cx;
		const sy = this.cy;
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			const m = 1 - t;
			this.line(
				m * m * m * sx +
					3 * m * m * t * ax +
					3 * m * t * t * bx +
					t * t * t * x,
				m * m * m * sy +
					3 * m * m * t * ay +
					3 * m * t * t * by +
					t * t * t * y
			);
		}
		return this;
	}

	/** A rounded corner over (x, y) to (tx, ty). */
	corner(x: number, y: number, tx: number, ty: number) {
		const k = 0.5523;
		return this.curve(
			this.cx + (x - this.cx) * k,
			this.cy + (y - this.cy) * k,
			tx + (x - tx) * k,
			ty + (y - ty) * k,
			tx,
			ty,
			12
		);
	}

	/** Upwards to (x, y), leaving and arriving upright. */
	lean(x: number, y: number) {
		const mid = (this.cy + y) / 2;
		return this.curve(this.cx, mid, x, mid, x, y, 24);
	}

	/** A calm swoop to (x, y), leaving and arriving along the given directions. */
	swoop(from: [number, number], x: number, y: number, to: [number, number]) {
		const reach = Math.hypot(x - this.cx, y - this.cy) * 0.42;
		// Inside the window: a curve never leaves the hull of its handles.
		const keep = (at: number) =>
			Math.min(this.width - 14, Math.max(14, at));
		return this.curve(
			keep(this.cx + from[0] * reach),
			this.cy + from[1] * reach,
			keep(x - to[0] * reach),
			y - to[1] * reach,
			x,
			y,
			90
		);
	}

	/** Counter-clockwise round a pill, from its bottom centre and back to it. */
	round(rect: ThreadRect) {
		const { x, y, w, h } = rect;
		const r = Math.min(rect.r, w / 2, h / 2);
		const cx = x + w / 2;
		return this.line(x + w - r, y + h)
			.corner(x + w, y + h, x + w, y + h - r)
			.line(x + w, y + r)
			.corner(x + w, y, x + w - r, y)
			.line(x + r, y)
			.corner(x, y, x, y + r)
			.line(x, y + h - r)
			.corner(x, y + h, x + r, y + h)
			.line(cx, y + h);
	}
}

export interface SignInThread {
	/** Left and right, mirrored through the form, then each its own way. */
	sides: ThreadPath[];
	/** When the two ends meet on top of each field. */
	meets: number[];
	/** When the lock is reached. */
	lockAt: number;
	/** After this the thread starts again from the button's place. */
	period: number;
}

const smooth = (t: number) => {
	const c = Math.min(1, Math.max(0, t));
	return c * c * (3 - 2 * c);
};
export { smooth };

/**
 * How far the thread keeps to the outside of texts that stand flush with the
 * field, between it and the button (the "send new code" link). 0: none there.
 */
function roomBeside(scene: ThreadScene, from: number, to: number) {
	const field = scene.fields[0];
	const ends = [field.x, field.x + field.w];
	const inTheWay = scene.notches.some(
		(n) =>
			n.y + n.h > from + 4 &&
			n.y < to &&
			ends.some((x) => x >= n.x - 2 && x <= n.x + n.w + 2)
	);
	if (!inTheWay) return 0;
	return Math.max(0, Math.min(12, ends[0] - 7, scene.width - ends[1] - 7));
}

/** Pace inside the form, px per ms: a few seconds from button to headline. */
const FORM_PACE = 0.4;
/** With the code field there is more to go round: a little quicker. */
const FORM_PACE_MAX = 0.52;
const FORM_MS = 2700;
/** From the headline to the lock on a long wait, ms. */
const TOUR_MS = 9500;

/**
 * The thread: out of both ends of the button's line, up the sides of each
 * field, together on top of it, on to the next, and out under the headline.
 * On a long wait one end goes round the button in the header, the other runs
 * under the words on the stage, and both meet again at the lock.
 */
export function layThread(scene: ThreadScene): SignInThread {
	const { button, fields, heading, lock } = scene;
	const cx = button.x + button.w / 2;
	const cy = button.y + button.h / 2;
	const meetsAt: number[] = [];
	let formLength = 0;
	const pens = [-1, 1].map((dir) => {
		const pen = new Pen(cx, cy, scene.width);
		const meet = 12;
		fields.forEach((field, i) => {
			const half = field.w / 2;
			const mid = field.x + half;
			const side = mid + dir * (half - 0.5);
			const top = field.y + 0.5;
			const bottom = field.y + field.h - 0.5;
			const r = field.r;
			if (i === 0) {
				// From the line straight out, then up the field's side.
				const turn = Math.min(22, cy - bottom);
				const out = side + dir * roomBeside(scene, bottom, cy);
				pen.line(out - dir * turn, cy).corner(out, cy, out, cy - turn);
				if (out !== side)
					pen.line(out, bottom + 16).lean(side, bottom - 16);
			} else {
				pen.line(cx, bottom + meet)
					.corner(cx, bottom, cx + dir * meet, bottom)
					.line(side - dir * r, bottom)
					.corner(side, bottom, side, bottom - r);
			}
			pen.line(side, top + r)
				.corner(side, top, side - dir * r, top)
				.line(cx + dir * meet, top);
			if (dir === 1) meetsAt.push(pen.length);
			pen.corner(cx, top, cx, top - meet);
		});
		let level = cy;
		if (heading) {
			level = heading.y + heading.h + 5;
			pen.line(cx, level + meet)
				.corner(cx, level, cx + dir * meet, level)
				.line(cx + dir * (heading.w / 2 + 4), level);
		}
		if (dir === 1) formLength = pen.length;
		return pen;
	});

	const [left, right] = pens;
	const { pill, claim } = scene;
	if (pill) {
		const bottom = pill.y + pill.h;
		const mid = pill.x + pill.w / 2;
		right
			.swoop([1, 0], mid, bottom, [1, 0])
			.round(pill)
			.line(pill.x + pill.w * 0.75, bottom);
	}
	if (claim) {
		const under = claim.y + claim.h + 8;
		left.swoop([-1, 0], claim.x + claim.w, under, [-1, 0]).line(
			claim.x,
			under
		);
	}
	const lockR = 15;
	if (lock) {
		const lx = lock.x + lock.w / 2;
		const ly = lock.y + lock.h / 2;
		const k = 0.5523 * lockR;
		const half = (pen: Pen, up: 1 | -1) =>
			// From the top over the left to the bottom (up = 1), or the other
			// half from the bottom over the right to the top.
			pen
				.curve(
					lx - up * k,
					ly - up * lockR,
					lx - up * lockR,
					ly - up * k,
					lx - up * lockR,
					ly,
					14
				)
				.curve(
					lx - up * lockR,
					ly + up * k,
					lx - up * k,
					ly + up * lockR,
					lx,
					ly + up * lockR,
					14
				);
		half(right.swoop([1, 0], lx, ly - lockR, [-1, 0]), 1);
		half(left.swoop([-1, 0], lx, ly + lockR, [1, 0]), -1);
	}

	const half = button.w * LINE_HALF;
	const formPace = Math.min(
		FORM_PACE_MAX,
		Math.max(FORM_PACE, (formLength - half) / FORM_MS)
	);
	const formMs = (formLength - half) / formPace + 260;
	const lockAt = LINE_AT_MS + formMs + TOUR_MS;
	const sides = pens.map((pen) => {
		const count = pen.xs.length;
		const at = new Float32Array(count);
		const tour = pen.length - formLength;
		// Starts gently out of the line, keeps its pace through the form and
		// slows into the long way round.
		const pace = tour / (TOUR_MS - 300);
		let s = half;
		let t = 0;
		const first = Math.min(count, Math.ceil(half / SAMPLE) + 1);
		at.fill(LINE_AT_MS, 0, first);
		for (let i = first; i < count; ) {
			const inForm = smooth((formLength + 60 - s) / 160);
			const start = 0.3 + 0.7 * smooth(t / 360);
			const end = 0.25 + 0.75 * smooth((pen.length - s) / 140);
			s += 4 * start * end * (pace + (formPace - pace) * inForm);
			t += 4;
			while (i < count && i * SAMPLE <= s) at[i++] = LINE_AT_MS + t;
			if (t > 120000) {
				at.fill(LINE_AT_MS + t, i);
				break;
			}
		}
		return {
			x: Float32Array.from(pen.xs),
			y: Float32Array.from(pen.ys),
			at,
			count
		};
	});
	const reached = Math.max(...sides.map((side) => side.at[side.count - 1]));
	return {
		sides,
		meets: meetsAt.map(
			(s) => sides[1].at[Math.min(sides[1].count - 1, s / SAMPLE)]
		),
		lockAt: lock ? reached : lockAt,
		period: reached + 1500 - LINE_AT_MS
	};
}

const REVEAL_MS = 600;
/** The reveal is over: line faded into the field's own ring, signs gone. */
export const REVEAL_END_MS = 1000;

export interface ThreadReveal {
	/** Both sides, then the two halves of the bottom line. */
	sides: ThreadPath[];
	/** When the outline is closed and the field's own ring takes over. */
	meetAt: number;
}

/**
 * The code field: the thread leaves the button at both ends, goes up beside
 * the texts and round the field, and meets on top of it.
 */
export function layReveal(scene: ThreadScene): ThreadReveal {
	const { button, fields, width } = scene;
	const field = fields[0];
	const mid = field.x + field.w / 2;
	const top = field.y + 0.5;
	const bottom = field.y + field.h - 0.5;
	const cy = button.y + button.h / 2;
	const room = roomBeside(scene, bottom, cy);
	const path = (pen: Pen, from: number, to: number): ThreadPath => ({
		x: Float32Array.from(pen.xs),
		y: Float32Array.from(pen.ys),
		// Sets off and arrives gently.
		at: Float32Array.from(
			pen.xs,
			(_, i) =>
				from +
				((to - from) *
					Math.acos(1 - (2 * i) / Math.max(1, pen.xs.length - 1))) /
					Math.PI
		),
		count: pen.xs.length
	});
	const sides: ThreadPath[] = [];
	const bottoms: ThreadPath[] = [];
	for (const dir of [-1, 1]) {
		const side = mid + dir * (field.w / 2 - 0.5);
		const out = side + dir * room;
		const pen = new Pen(side, cy, width);
		if (room)
			pen.lean(out, cy - 24)
				.line(out, bottom + 16)
				.lean(side, bottom - 16);
		else pen.line(side, bottom - field.r);
		const corner = pen.xs.length;
		pen.line(side, top + field.r)
			.corner(side, top, side - dir * field.r, top)
			.line(mid, top);
		const whole = path(pen, 0, REVEAL_MS);
		sides.push(whole);
		const base = new Pen(side, bottom - field.r, width);
		base.corner(side, bottom, side - dir * field.r, bottom).line(
			mid,
			bottom
		);
		bottoms.push(
			path(base, whole.at[Math.min(corner, whole.count - 1)], REVEAL_MS)
		);
	}
	return { sides: [...sides, ...bottoms], meetAt: REVEAL_MS };
}

/** The six signs that stand in for the code: how strong and which, at `t`. */
export function revealSign(index: number, t: number) {
	const age = t - 200 - index * 45;
	const share = cipherShare(age, 430);
	return {
		share,
		digit:
			hash(index * 31 + Math.floor(Math.max(0, age) / 110)) < 0.5 ? 0 : 1
	};
}

/** How bright the thread is `age` ms after its head has passed. */
export function threadGlow(age: number) {
	if (age < 0) return 0;
	return 0.72 * Math.exp(-age / 380) + 0.28 * smooth(1 - age / 2600);
}

export interface ThreadCipher {
	glyph: number;
	from: number;
	ms: number;
	digits: [number, number];
}

/** Repeatable random numbers, 0..1. */
export const hash = (n: number) => {
	let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Which characters turn into a 0 or a 1 for a moment, and when: fewer than
 * half of those the thread passes closely, each on its own, never a whole line.
 */
export function cipherAlong(
	glyphs: ThreadGlyph[],
	sides: ThreadPath[],
	near = 44
): ThreadCipher[] {
	const out: ThreadCipher[] = [];
	glyphs.forEach((glyph, index) => {
		// Small print turns over less, it would only flicker.
		if (hash(index * 7 + 1) > (glyph.size < 15 ? 0.24 : 0.44)) return;
		const gx = glyph.x + glyph.w / 2;
		const gy = glyph.y + glyph.h / 2;
		let best = near;
		let at = -1;
		for (const side of sides)
			for (let i = 0; i < side.count; i += 4) {
				const d = Math.hypot(side.x[i] - gx, side.y[i] - gy);
				if (d < best) {
					best = d;
					at = side.at[i];
				}
			}
		if (at < 0) return;
		out.push({
			glyph: index,
			from: at + 40 + hash(index * 13 + 5) * 220,
			ms: 620 + hash(index * 17 + 3) * 480,
			digits: [
				hash(index * 19 + 2) < 0.5 ? 0 : 1,
				hash(index * 23 + 9) < 0.5 ? 0 : 1
			]
		});
	});
	return out;
}

/** How far a character is a digit right now, 0..1. */
export const cipherShare = (age: number, ms: number) =>
	age <= 0 || age >= ms ? 0 : smooth(age / 160) * smooth((ms - age) / 260);

/** Signs that stand in for a typed value. Always as many, whatever was typed. */
export const SEAL_SIGNS = 8;

/** One sign of a sealed value: it turns over now and then, each on its own. */
export function sealSign(field: number, index: number, t: number) {
	const seed = field * 41 + index * 17;
	const every = 2600 + hash(seed) * 3200;
	const turn = Math.floor((t + hash(seed + 5) * every) / every);
	return hash(seed * 7 + turn * 29) < 0.5 ? 0 : 1;
}
