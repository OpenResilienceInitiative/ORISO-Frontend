import { describe, expect, it } from 'vite-plus/test';
import {
	LINE_AT_MS,
	LINE_HALF,
	REVEAL_END_MS,
	type ThreadGlyph,
	type ThreadScene,
	cipherAlong,
	cipherShare,
	layReveal,
	layThread,
	revealSign,
	threadGlow
} from './threadScene';

const word = (y: number, size = 16): ThreadGlyph[] =>
	Array.from({ length: 24 }, (_, i) => ({
		x: 770 + i * 9,
		y,
		w: 9,
		h: size * 1.24,
		size,
		weight: '400',
		color: '#000',
		back: '#fff'
	}));

const scene = (over: Partial<ThreadScene> = {}): ThreadScene => ({
	width: 1280,
	height: 800,
	button: { x: 722, y: 450, w: 348, h: 48, r: 24 },
	fields: [
		{ x: 722, y: 349, w: 348, h: 56, r: 4 },
		{ x: 722, y: 253, w: 348, h: 56, r: 4 }
	],
	notches: [],
	seals: [],
	code: null,
	heading: { x: 818, y: 175, w: 156, h: 38, r: 0 },
	pill: { x: 984, y: 12, w: 264, h: 48, r: 999 },
	claim: { x: 145, y: 304, w: 225, h: 24, r: 0 },
	lock: { x: 889, y: 605, w: 15, h: 15, r: 0 },
	stage: [{ x: 0, y: 0, w: 512, h: 800, r: 0 }],
	glyphs: [...word(367), ...word(271)],
	ink: 'rgb(165, 0, 10)',
	stageInk: '#fff',
	...over
});

describe('layThread', () => {
	it('starts at both ends of the line the button closed to', () => {
		for (const side of layThread(scene()).sides) {
			let i = 0;
			while (side.at[i + 1] <= LINE_AT_MS) i++;
			const reach = Math.abs(side.x[i] - 896);
			expect(Math.abs(reach - 348 * LINE_HALF)).toBeLessThan(5);
			expect(side.y[i]).toBeCloseTo(474, 0);
		}
	});

	it('moves on without a gap or a pause, and stays in the window', () => {
		for (const width of [1280, 1300]) {
			for (const side of layThread(scene({ width })).sides) {
				for (let i = 1; i < side.count; i++) {
					const gap = Math.hypot(
						side.x[i] - side.x[i - 1],
						side.y[i] - side.y[i - 1]
					);
					expect(gap).toBeLessThan(2.6);
					expect(side.at[i]).toBeGreaterThanOrEqual(side.at[i - 1]);
					expect(side.at[i] - side.at[i - 1]).toBeLessThan(120);
					expect(side.x[i]).toBeGreaterThanOrEqual(0);
					expect(side.x[i]).toBeLessThanOrEqual(width);
				}
			}
		}
	});

	it('closes the password field first, the name next, the lock last', () => {
		const { meets, lockAt, period } = layThread(scene());
		expect(meets).toHaveLength(2);
		expect(meets[0]).toBeLessThan(1900);
		expect(meets[0]).toBeLessThan(meets[1]);
		expect(meets[1]).toBeLessThan(3000);
		expect(lockAt).toBeGreaterThan(9000);
		expect(period).toBeGreaterThan(lockAt - LINE_AT_MS);
	});

	it('runs without the parts a small or bare page does not have', () => {
		const bare = scene({
			fields: [],
			heading: null,
			pill: null,
			claim: null,
			lock: null,
			glyphs: []
		});
		const { sides, period } = layThread(bare);
		expect(sides).toHaveLength(2);
		expect(Number.isFinite(period) && period > 0).toBe(true);
	});
});

describe('the hint of decryption', () => {
	it('turns over fewer than half of the characters, briefly', () => {
		const page = scene();
		const ciphers = cipherAlong(page.glyphs, layThread(page).sides);
		expect(ciphers.length).toBeGreaterThan(4);
		expect(ciphers.length).toBeLessThan(page.glyphs.length / 2);
		for (const { ms } of ciphers) expect(ms).toBeLessThan(1200);
	});

	it('gives every character back', () => {
		expect(cipherShare(-1, 800)).toBe(0);
		expect(cipherShare(400, 800)).toBe(1);
		expect(cipherShare(800, 800)).toBe(0);
	});

	it('leaves characters alone that the thread does not come near', () => {
		const page = scene({ glyphs: word(700) });
		expect(cipherAlong(page.glyphs, layThread(page).sides)).toEqual([]);
	});
});

describe('the glow', () => {
	it('lets the thread fade out behind its head', () => {
		expect(threadGlow(-1)).toBe(0);
		expect(threadGlow(0)).toBeCloseTo(1);
		expect(threadGlow(600)).toBeLessThan(threadGlow(200));
		expect(threadGlow(4000)).toBeLessThan(0.01);
	});
});

/** The code field with the "send new code" texts between it and the button. */
const codeStep = (over: Partial<ThreadScene> = {}) =>
	scene({
		button: { x: 722, y: 640, w: 348, h: 48, r: 24 },
		fields: [
			{ x: 722, y: 470, w: 348, h: 56, r: 4 },
			{ x: 722, y: 349, w: 348, h: 56, r: 4 },
			{ x: 722, y: 253, w: 348, h: 56, r: 4 }
		],
		notches: [0, 1, 2].map((line) => ({
			x: 717,
			y: 535 + line * 26,
			w: 200,
			h: 24,
			r: 0
		})),
		...over
	});

describe('the one-time code', () => {
	it('is gone round first, then the other two fields', () => {
		const { meets } = layThread(codeStep());
		expect(meets).toHaveLength(3);
		expect(meets[0]).toBeLessThan(meets[1]);
		expect(meets[1]).toBeLessThan(meets[2]);
	});

	it('keeps the thread beside the texts under the field', () => {
		for (const width of [1280, 1085]) {
			const step = codeStep({ width });
			const thread = layThread(step);
			// The long way round comes later and passes behind texts.
			const crosses = [...thread.sides, ...layReveal(step).sides].some(
				(side) =>
					Array.from(side.x).some(
						(x, i) =>
							side.at[i] <= thread.meets[0] &&
							step.notches.some(
								(n) =>
									x > n.x + 5 &&
									x < n.x + n.w &&
									side.y[i] > n.y &&
									side.y[i] < n.y + n.h
							)
					)
			);
			expect(crosses).toBe(false);
		}
	});

	it('is outlined whole when the field takes over', () => {
		const { sides, meetAt } = layReveal(codeStep());
		expect(sides).toHaveLength(4);
		for (const side of sides) {
			expect(side.x[side.count - 1]).toBeCloseTo(896, -1);
			expect(side.at[side.count - 1]).toBeLessThanOrEqual(meetAt + 1);
			for (let i = 1; i < side.count; i++)
				expect(side.at[i]).toBeGreaterThanOrEqual(side.at[i - 1]);
		}
	});

	it('leaves no sign standing in the field', () => {
		for (let i = 0; i < 6; i++)
			expect(revealSign(i, REVEAL_END_MS).share).toBe(0);
	});
});
